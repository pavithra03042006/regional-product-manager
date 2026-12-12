import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { once } from "node:events";

async function binaries() {
  // Use PostgreSQL's own pg_ctl for a clean, synchronous shutdown on Windows.
  const os = process.platform === "win32" ? "windows" : process.platform;
  const platform = os + "-" + process.arch;
  const require = createRequire(import.meta.resolve("embedded-postgres"));
  try {
    const file = require.resolve("@embedded-postgres/" + platform);
    return await import(pathToFileURL(file));
  } catch {
    throw new Error(
      "Local PostgreSQL is missing for " +
        platform +
        ". Run npm ci --include=optional or set DATABASE_URL to your own PostgreSQL database.",
    );
  }
}

async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  await once(server, "close");
  return port;
}

export async function startDatabase(directory) {
  const { initdb, pg_ctl: pgCtl } = await binaries();
  const data = join(directory, "data");
  const password = join(directory, "password");
  const log = join(directory, "postgres.log");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const run = (program, args) =>
    execFileSync(program, args, {
      // On Windows a server launched by pg_ctl inherits any open pipes.
      windowsHide: true,
      encoding: "utf8",
      stdio: program === pgCtl ? "ignore" : "pipe",
    });
  if (!existsSync(join(data, "PG_VERSION"))) {
    if (!existsSync(password))
      writeFileSync(password, randomBytes(32).toString("hex") + "\n", {
        flag: "wx",
        mode: 0o600,
      });
    run(initdb, [
      "-D",
      data,
      "--username=rpm",
      "--auth=scram-sha-256",
      "--pwfile=" + password,
      "--encoding=UTF8",
      "--locale=C",
    ]);
  }
  const secret = readFileSync(password, "utf8").trim();
  const port = await freePort();
  const control = (...args) =>
    run(pgCtl, ["-D", data, "-w", "-t", "30", ...args]);
  const flags =
    "-h 127.0.0.1 -p " +
    port +
    (process.platform === "win32" ? "" : " -c unix_socket_directories=");
  try {
    control("start", "-l", log, "-o", flags);
  } catch {
    throw new Error(
      "Local PostgreSQL could not start. Close any other copy of the app and check " +
        log,
    );
  }
  function stop() {
    process.off("exit", stop);
    control("stop", "-m", "fast");
  }
  process.once("exit", stop);
  return {
    url: "postgresql://rpm:" + secret + "@127.0.0.1:" + port + "/postgres",
    stop,
  };
}

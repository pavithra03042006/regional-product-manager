import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { join, relative } from "node:path";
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

// The PostgreSQL lock file belongs to the server. Never remove it by hand.
function serverInfo(data) {
  const file = join(data, "postmaster.pid");
  if (!existsSync(file)) return null;
  const [pid, folder, started, port, , address] = readFileSync(
    file,
    "utf8",
  ).split(/\r?\n/);
  return { pid, folder, started, port: Number(port), address };
}

async function reconnect(data, info, urlFor, log) {
  // The launcher can load before npm ci, so load pg only after tool setup.
  const { default: pg } = await import("pg");
  if (
    !info?.folder ||
    relative(data, info.folder) !== "" ||
    info.address !== "127.0.0.1" ||
    !Number.isInteger(info.port) ||
    info.port < 1 ||
    info.port > 65535
  ) {
    throw new Error(
      "Could not verify the local server details. Wait for startup to finish and retry. See " +
        log,
    );
  }
  const url = urlFor(info.port);
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
  });
  try {
    await client.connect();
    const { rows } = await client.query("SHOW data_directory");
    if (relative(data, rows[0].data_directory) !== "") {
      throw new Error("Unexpected database directory");
    }
  } catch {
    throw new Error(
      "Could not verify this store's running PostgreSQL server. Quit any other launcher, wait a moment and retry. See " +
        log,
    );
  } finally {
    await client.end().catch(() => {});
  }
  console.log("Reconnected to this store's running PostgreSQL server.");
  // Only the launcher that started a server may shut it down.
  return { url, stop() {} };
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
  const urlFor = (port) =>
    "postgresql://rpm:" + secret + "@127.0.0.1:" + port + "/postgres";
  const existing = () => {
    const info = serverInfo(data);
    if (!info) return null;
    try {
      run(pgCtl, ["status", "-D", data]);
    } catch (error) {
      // Exit 3 means no live server. PostgreSQL handles any stale lock and recovery.
      if (error.status === 3) return null;
      throw new Error(
        "Could not verify the local PostgreSQL status. See " + log,
      );
    }
    return info;
  };
  const active = existing();
  if (active) return reconnect(data, active, urlFor, log);
  const port = await freePort();
  const control = (...args) =>
    run(pgCtl, ["-D", data, "-w", "-t", "60", ...args]);
  const flags =
    "-h 127.0.0.1 -p " +
    port +
    (process.platform === "win32" ? "" : " -c unix_socket_directories=");
  try {
    control("start", "-l", log, "-o", flags);
  } catch {
    // Another launcher may have started it between our check and pg_ctl start.
    const running = existing();
    if (running) return reconnect(data, running, urlFor, log);
    throw new Error(
      "Local PostgreSQL could not start. Keep your data folder and check the last lines of " +
        log,
    );
  }
  const owner = serverInfo(data);
  if (owner?.port !== port) return reconnect(data, owner, urlFor, log);
  function stop() {
    process.off("exit", stop);
    const current = serverInfo(data);
    if (
      current?.pid !== owner.pid ||
      current.started !== owner.started ||
      current.port !== port
    )
      return;
    control("stop", "-m", "fast");
  }
  process.once("exit", stop);
  return { url: urlFor(port), stop };
}

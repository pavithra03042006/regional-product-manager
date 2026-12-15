import { execSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { configureStores, needsLocalDatabase } from "./local-settings.js";
import { startDatabase } from "./local-db.js";

// This entry point also runs directly from the Windows launchers, before npm ci.
function ensureTools() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 15) || major === 23)
    throw new Error(
      "Please install Node.js 24 LTS from https://nodejs.org/ and reopen the launcher.",
    );
  const lock = "node_modules/.package-lock.json";
  if (
    !existsSync(lock) ||
    statSync(lock).mtimeMs < statSync("package-lock.json").mtimeMs ||
    !existsSync("node_modules/@shopify/cli/bin/run.js") ||
    !existsSync("node_modules/embedded-postgres")
  ) {
    console.log(
      "Installing project tools. The first download can take a few minutes.",
    );
    execSync(
      "npm ci --include=dev --include=optional --no-audit --no-fund --loglevel=error",
      {
        stdio: "inherit",
      },
    );
  }
}

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error("Command stopped. See the message above.");
}

async function stores() {
  const rl =
    process.stdin.isTTY &&
    createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await configureStores(
      process.env,
      "stores.local.json",
      rl ? (question) => rl.question(question) : undefined,
    );
  } finally {
    if (rl) rl.close();
  }
}

async function main() {
  ensureTools();
  const args = process.argv.slice(2);
  const cli = "node_modules/@shopify/cli/bin/run.js";
  const checkLocal = args[0] === "--check-local";
  if (args.includes("--help")) return run(cli, ["app", "dev", "--help"]);
  if (!checkLocal) {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    await import("../app/env.server.js");
    Object.assign(process.env, await stores());
    if (
      process.env.SCOPES &&
      !process.env.SCOPES.split(",").includes("write_products")
    )
      throw new Error("SCOPES must include write_products.");
    console.log("Master store:", process.env.MASTER_SHOP_DOMAIN);
  }
  let db;
  const temporary = checkLocal
    ? mkdtempSync(join(tmpdir(), "rpm-check-"))
    : null;
  try {
    if (checkLocal || needsLocalDatabase(process.env.DATABASE_URL)) {
      console.log("Starting local PostgreSQL...");
      db = await startDatabase(
        temporary ??
          join(
            homedir(),
            ".regional-product-manager",
            process.env.MASTER_SHOP_DOMAIN,
          ),
      );
      process.env.DATABASE_URL = db.url;
    } else {
      console.log("Using your configured DATABASE_URL.");
    }
    const { checkDatabase } = await import("./check-env.js");
    await checkDatabase();
    if (checkLocal) {
      process.env.TEST_DATABASE_URL = db.url;
      process.env.PRISMA_HIDE_UPDATE_MESSAGE = "1";
      process.env.PRISMA_HIDE_PREVIEW_FLAG_WARNINGS = "1";
      process.env.PRISMA_HIDE_TIPS = "1";
      console.log("Checking Shopify CLI and testing a temporary database...");
      run(cli, ["--version"]);
      // Exercise a second launch without touching a real store. The original
      // database must still be available to the integration tests afterwards.
      const second = await startDatabase(temporary);
      second.stop();
      run("node_modules/prisma/build/index.js", ["generate"]);
      run("tests/integration/sync.test.js", []);
      console.log(
        "Local setup passed on a temporary database. Open Start.cmd or run npm run dev to start your store.",
      );
      return;
    }
    if (args[0] === "--check-env")
      return console.log("Environment looks good.");

    // shopify.web.toml generates Prisma Client and runs the migrations.
    console.log(
      "Sign in to Shopify if prompted. Keep this window open. Press q in Shopify CLI to quit.",
    );
    run(cli, [
      "app",
      "dev",
      "--store",
      process.env.MASTER_SHOP_DOMAIN,
      "--skip-dependencies-installation",
      ...args,
    ]);
  } finally {
    db?.stop();
    if (temporary)
      rmSync(temporary, { recursive: true, force: true, maxRetries: 3 });
  }
}

try {
  await main();
} catch (err) {
  console.error("\nSetup stopped.", err.message);
  process.exitCode = 1;
}

// Usage: npm run check:env
// Verifies .env before you start the app, so configuration mistakes show up
// here instead of as "Master store is not configured" in the Shopify admin.
import "../app/env.server.js";
import { existsSync } from "node:fs";
import process from "node:process";
import pg from "pg";
import { normalizeShop, REGIONS } from "../app/utils/stores.server.js";

const SHOP = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/;
const problems = [];
const ok = (msg) => console.log(`  ok    ${msg}`);
const bad = (msg) => {
  problems.push(msg);
  console.log(`  FAIL  ${msg}`);
};

console.log("Checking environment\n");
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 15) || major === 23)
  bad(
    `Node.js ${process.versions.node} is too old. Install Node.js 22.15+ or 24 LTS`,
  );
else ok(`Node.js ${process.versions.node}`);
if (!existsSync(".env"))
  bad(
    ".env not found in the project root. Pull the latest main (it includes .env) or create it from the README",
  );
else ok(".env found");

const master = normalizeShop(process.env.MASTER_SHOP_DOMAIN);
if (SHOP.test(master)) ok(`MASTER_SHOP_DOMAIN = ${master}`);
else
  bad(
    `MASTER_SHOP_DOMAIN must be your master store's *.myshopify.com domain (got "${process.env.MASTER_SHOP_DOMAIN ?? ""}")`,
  );

for (const code of REGIONS) {
  const name = `${code.toUpperCase()}_SHOP_DOMAIN`;
  const value = process.env[name];
  if (!value) {
    console.log(`  skip  ${name} not set (region disabled)`);
    continue;
  }
  const shop = normalizeShop(value);
  if (!SHOP.test(shop))
    bad(`${name} is not a *.myshopify.com domain ("${value}")`);
  else if (shop === master) bad(`${name} must differ from MASTER_SHOP_DOMAIN`);
  else ok(`${name} = ${shop}`);
}

if (
  process.env.SCOPES &&
  !process.env.SCOPES.split(",").includes("write_products")
)
  bad('SCOPES must include "write_products" (or remove the line)');
else ok(`SCOPES = ${process.env.SCOPES || "from shopify.app.toml"}`);

if (!process.env.DATABASE_URL) bad("DATABASE_URL is not set");
else {
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    await client.query("select 1");
    ok("DATABASE_URL connects");
    const { rows } = await client.query(
      "select to_regclass('public.sync_jobs') is not null as ready",
    );
    if (!rows[0].ready)
      console.log(
        "  info  tables not created yet (npm run setup / npm run dev does it)",
      );
  } catch (error) {
    bad(
      `DATABASE_URL cannot connect: ${error.message}. Is PostgreSQL running? (Docker: docker start rpm-postgres)`,
    );
  } finally {
    await client.end().catch(() => {});
  }
}

if (problems.length) {
  console.log(`\n${problems.length} problem(s). Fix .env and run again.`);
  process.exit(1);
}
console.log("\nEnvironment looks good.");

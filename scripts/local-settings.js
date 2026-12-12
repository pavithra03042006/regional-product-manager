import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { normalizeShop, REGIONS, SHOP } from "../app/utils/stores.server.js";

// Older downloads contained this exact example in the tracked .env file.
export function needsLocalDatabase(url) {
  return (
    !url ||
    url === "postgresql://USER:PASSWORD@localhost:5432/regional_product_manager"
  );
}

function domain(input) {
  const value = String(input ?? "").trim();
  const admin = value.match(
    /^https:\/\/admin\.shopify\.com\/store\/([a-z0-9-]+)(?:[/?#]|$)/i,
  );
  return normalizeShop(admin ? admin[1] + ".myshopify.com" : value);
}

export async function configureStores(env, file, ask) {
  // A configured master always uses its own destinations, never a previous
  // launcher's cached regional domains from a different master.
  const saved = !env.MASTER_SHOP_DOMAIN && existsSync(file);
  const values = saved ? JSON.parse(readFileSync(file, "utf8")) : env;
  const firstRun = !values.MASTER_SHOP_DOMAIN && ask;
  const stores = {};
  if (firstRun)
    console.log(
      "Enter the .myshopify.com address from Settings > Domains. Press Enter to skip a region.",
    );
  for (const code of ["MASTER", ...REGIONS.map((r) => r.toUpperCase())]) {
    const key = code + "_SHOP_DOMAIN";
    const label =
      code === "MASTER"
        ? "Master store (required)"
        : code + " store (optional)";
    let shop = domain(values[key]);
    let prompt = firstRun && !shop;
    while (true) {
      if (prompt) shop = domain(await ask(label + ": "));
      if (!shop && code !== "MASTER") break;
      if (SHOP.test(shop) && !Object.values(stores).includes(shop)) break;
      const message =
        key +
        " needs a different, valid store such as blue-shop.myshopify.com.";
      if (!firstRun) throw new Error(message);
      console.log(message);
      prompt = true;
    }
    stores[key] = shop;
  }
  if (firstRun) {
    writeFileSync(file, JSON.stringify(stores, null, 2) + "\n", {
      mode: 0o600,
    });
    console.log("Saved store addresses in " + file + ".");
  }
  return stores;
}

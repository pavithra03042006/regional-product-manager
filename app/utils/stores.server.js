import { REGIONS } from "./regions.js";

export { REGIONS };
export const SHOP = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/;

// Accept the forms people actually paste: surrounding spaces or quotes,
// upper case, an https:// prefix, or a trailing slash or admin path.
export function normalizeShop(value) {
  return String(value ?? "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
}

export function masterShop(env = process.env) {
  const shop = normalizeShop(env.MASTER_SHOP_DOMAIN);
  if (!SHOP.test(shop)) {
    const detail = env.MASTER_SHOP_DOMAIN
      ? `MASTER_SHOP_DOMAIN="${env.MASTER_SHOP_DOMAIN}" is not a valid your-store.myshopify.com domain`
      : "MASTER_SHOP_DOMAIN is not set (run the local launcher or set it on your server)";
    console.error(`[regional-product-manager] ${detail}`);
    throw new Response(`Master store is not configured: ${detail}`, {
      status: 503,
    });
  }
  return shop;
}

export function verifyMaster(shop, env = process.env) {
  if (shop !== masterShop(env))
    throw new Response("Master store access required", { status: 403 });
}

export function isDestination(code, domain, env = process.env) {
  return (
    REGIONS.includes(code) &&
    SHOP.test(domain || "") &&
    domain !== masterShop(env) &&
    normalizeShop(env[`${code.toUpperCase()}_SHOP_DOMAIN`]) === domain
  );
}

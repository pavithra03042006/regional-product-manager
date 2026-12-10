export const REGIONS = ["uk", "eu", "au"];
const SHOP = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/;

export function masterShop(env = process.env) {
  const shop = env.MASTER_SHOP_DOMAIN;
  if (!SHOP.test(shop || ""))
    throw new Response("Master store is not configured", { status: 503 });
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
    env[`${code.toUpperCase()}_SHOP_DOMAIN`] === domain
  );
}

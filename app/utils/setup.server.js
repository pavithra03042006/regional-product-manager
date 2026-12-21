import { normalizeShop, SHOP } from "./stores.server.js";
import { REGIONS, REGION_NAMES } from "./regions.js";

// Regions configured in .env, normalized. Invalid or duplicate values are
// reported, not used.
export function configuredRegions(env = process.env) {
  const master = normalizeShop(env.MASTER_SHOP_DOMAIN);
  return REGIONS.map((code) => {
    const raw = env[`${code.toUpperCase()}_SHOP_DOMAIN`];
    const shop = normalizeShop(raw);
    let problem = null;
    if (!raw) problem = "not set";
    else if (!SHOP.test(shop))
      problem = `"${raw}" is not a *.myshopify.com domain`;
    else if (shop === master) problem = "must differ from MASTER_SHOP_DOMAIN";
    return { code, shop: problem ? null : shop, problem };
  });
}

// Keep the regions table in step with .env so nobody has to register regions
// by hand. Safe to call repeatedly.
export async function ensureRegions(db, env = process.env) {
  for (const { code, shop } of configuredRegions(env)) {
    if (!shop) continue;
    await db.region.upsert({
      where: { code },
      update: { shopDomain: shop },
      create: { code, name: REGION_NAMES[code], shopDomain: shop },
    });
  }
}

const hasOfflineSession = async (db, shop) =>
  Boolean(
    await db.session.findFirst({
      where: { shop, isOnline: false },
      select: { id: true },
    }),
  );

// What the dashboard shows under "Setup status".
export async function setupStatus(db, env = process.env) {
  const master = normalizeShop(env.MASTER_SHOP_DOMAIN);
  const saved = await db.region.findMany({
    select: { code: true, shopDomain: true, status: true },
  });
  const regions = [];
  for (const region of configuredRegions(env)) {
    const row = saved.find((item) => item.code === region.code);
    regions.push({
      ...region,
      name: REGION_NAMES[region.code],
      active: Boolean(
        region.shop &&
        row?.shopDomain === region.shop &&
        row.status === "active",
      ),
      installed: region.shop ? await hasOfflineSession(db, region.shop) : false,
    });
  }
  const heartbeat = globalThis.__rpmWorkerHeartbeat ?? null;
  return {
    master,
    masterInstalled: await hasOfflineSession(db, master),
    regions,
    workerInWeb: process.env.SYNC_WORKER_IN_WEB !== "false",
    workerSeenAt: heartbeat ? new Date(heartbeat).toISOString() : null,
  };
}

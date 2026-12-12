import "../app/env.server.js";
import { setTimeout as sleep } from "node:timers/promises";
import process from "node:process";
import db from "../app/db.server.js";
import { unauthenticated } from "../app/shopify.server.js";
import { REGIONS, masterShop } from "../app/utils/stores.server.js";
import { processNext } from "../app/utils/sync.server.js";
import { ensureRegions } from "../app/utils/setup.server.js";

masterShop(); // Fail at startup on a missing or invalid deployment setting.
await ensureRegions(db); // Register UK/EU/AU stores from .env.
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    stopping = true;
  });
const adminFor = async (shop) => (await unauthenticated.admin(shop)).admin;
try {
  do {
    const results = await Promise.all(
      REGIONS.map((region) => processNext(db, region, adminFor)),
    );
    if (!results.some(Boolean)) {
      if (process.argv.includes("--once")) break;
      if (!stopping) await sleep(2000);
    }
  } while (!stopping);
} finally {
  await db.$disconnect();
}

import { setTimeout as sleep } from "node:timers/promises";
import db from "./db.server.js";
import { unauthenticated } from "./shopify.server.js";
import { REGIONS } from "./utils/stores.server.js";
import { processNext } from "./utils/sync.server.js";
import { ensureRegions } from "./utils/setup.server.js";

const adminFor = async (shop) => (await unauthenticated.admin(shop)).admin;

// Both the web app and the standalone worker process one job per region per pass.
export async function processRegions() {
  const results = await Promise.all(
    REGIONS.map((region) => processNext(db, region, adminFor)),
  );
  return results.some(Boolean);
}

// Runs the sync loop inside the web server so publishes sync even when nobody
// started `npm run worker`. A separate worker can still run alongside it: jobs
// are claimed under PostgreSQL locks, so they never run twice at once.
// Set SYNC_WORKER_IN_WEB=false to turn it off.
export function startBackgroundWorker() {
  if (process.env.SYNC_WORKER_IN_WEB === "false" || globalThis.__rpmWorker)
    return;
  globalThis.__rpmWorker = true;
  (async () => {
    let lastError = "";
    let regionsReady = false;
    for (;;) {
      try {
        if (!regionsReady) {
          await ensureRegions(db);
          regionsReady = true;
        }
        const worked = await processRegions();
        globalThis.__rpmWorkerHeartbeat = Date.now();
        lastError = "";
        if (!worked) await sleep(2000, undefined, { ref: false });
      } catch (error) {
        const message = error?.message ?? String(error);
        if (message !== lastError)
          console.error(`[sync worker] ${message} (retrying every 10s)`);
        lastError = message;
        await sleep(10000, undefined, { ref: false });
      }
    }
  })();
}

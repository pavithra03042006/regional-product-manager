import {
  masterShop,
  isDestination,
  normalizeShop,
  REGIONS,
} from "./stores.server.js";
import {
  PRODUCT_UPDATE,
  productInput,
  clearPublishedDraft,
  enqueue,
} from "./regional.server.js";
import {
  validateForPublish,
  isValidProductId,
} from "./validateProduct.server.js";

const CURRENT = `#graphql
  query SyncContent($id: ID!, $region: String!) {
    product(id: $id) { metafield(namespace: "regional", key: $region) { value } }
  }`;
const HANDLE = `#graphql
  query MasterHandle($id: ID!) { product(id: $id) { handle } }`;
const FIND_BY_HANDLE = `#graphql
  query TargetByHandle($handle: String!) {
    productByIdentifier(identifier: { handle: $handle }) { id }
  }`;
const MAX_ATTEMPTS = 3;

// Errors whose message is written for the merchant and safe to show.
class SyncError extends Error {}

async function requestShopify(admin, query, variables) {
  const response = await admin.graphql(query, {
    variables,
    signal: AbortSignal.timeout(8000),
  });
  return response.json();
}

async function storeAdmin(adminFor, shop, role) {
  try {
    return await adminFor(shop);
  } catch {
    throw new SyncError(
      `The ${role} store ${shop} has not installed the app. Open the app once in that store's admin.`,
    );
  }
}

// No mapping yet: match the regional product by the master product's handle,
// so most products need no manual mapping at all.
async function autoMap(tx, source, target, job, shopDomain) {
  const { masterProductId, regionCode } = job;
  const json = await requestShopify(source, HANDLE, { id: masterProductId });
  const handle = json.data?.product?.handle;
  if (!handle) return null;
  const found = await requestShopify(target, FIND_BY_HANDLE, { handle });
  const targetProductId = found.data?.productByIdentifier?.id;
  if (!isValidProductId(targetProductId))
    throw new SyncError(
      `No product with handle "${handle}" in ${shopDomain}. Create it there with the same handle, or add a product mapping.`,
    );
  return tx.productMapping.create({
    data: { masterProductId, regionCode, targetProductId },
  });
}

async function sync(job, tx, adminFor, env) {
  const { masterProductId, regionCode, version } = job;
  const source = await storeAdmin(adminFor, masterShop(env), "master");
  const sourceJson = await requestShopify(source, CURRENT, {
    id: masterProductId,
    region: regionCode,
  });
  const raw = sourceJson.data?.product?.metafield?.value;
  if (sourceJson.errors?.length || !raw)
    throw new Error("Published regional content unavailable");
  const meta = JSON.parse(raw);
  if (!Number.isSafeInteger(meta?.version) || meta.version < version)
    throw new Error("Published version unavailable");
  if (meta.version > version) {
    await enqueue(tx, masterProductId, regionCode, meta.version);
    return { status: "SUPERSEDED" };
  }
  const validated = validateForPublish({
    title: meta.title,
    description: meta.description,
    seoTitle: meta.seoTitle,
    seoDescription: meta.seoDescription,
  });
  if (!validated.valid)
    throw new Error("Published content did not pass validation");

  const region = await tx.region.findUnique({ where: { code: regionCode } });
  if (
    !region ||
    region.status !== "active" ||
    !isDestination(regionCode, region.shopDomain, env)
  )
    throw new SyncError(
      `The ${regionCode.toUpperCase()} store is not configured. Set ${regionCode.toUpperCase()}_SHOP_DOMAIN in stores.local.json or your server environment and restart.`,
    );
  const { shopDomain } = region;
  const target = await storeAdmin(
    adminFor,
    shopDomain,
    regionCode.toUpperCase(),
  );
  let mapping = await tx.productMapping.findUnique({
    where: { masterProductId_regionCode: { masterProductId, regionCode } },
  });
  if (!mapping) mapping = await autoMap(tx, source, target, job, shopDomain);
  if (!mapping || !isValidProductId(mapping.targetProductId))
    throw new Error("Product mapping missing or invalid");
  const json = await requestShopify(target, PRODUCT_UPDATE, {
    product: productInput(mapping.targetProductId, validated.data),
  });
  const update = json.data?.productUpdate;
  if (
    json.errors?.length ||
    update?.userErrors?.length ||
    update?.product?.id !== mapping.targetProductId
  )
    throw new Error("Destination rejected the product update");
  await clearPublishedDraft(tx, masterProductId, regionCode, meta.draftRef);
  return {
    status: "SUCCESS",
    targetShop: shopDomain,
    targetProductId: mapping.targetProductId,
  };
}

// One transaction lock per region. A crash rolls back the claim and releases
// the lock. Replaying a confirmed write sets the same product fields again.
export async function processNext(db, region, adminFor, env = process.env) {
  const index = REGIONS.indexOf(region);
  if (index < 0) throw new Error("Unknown region");
  return db.$transaction(
    async (tx) => {
      const [lock] =
        await tx.$queryRaw`SELECT pg_try_advisory_xact_lock(1380994381, ${index}::int) AS acquired`;
      if (!lock.acquired) return false;
      // Eligibility uses the database clock, just like next_attempt_at's default.
      const [job] = await tx.$queryRaw`
        SELECT id, master_product_id AS "masterProductId", region_code AS "regionCode",
               version, retry_count AS "retryCount", clock_timestamp() AS "attemptAt"
        FROM sync_jobs
        WHERE region_code = ${region} AND status IN ('PENDING','RETRYING')
          AND next_attempt_at <= clock_timestamp()
        ORDER BY next_attempt_at, id LIMIT 1`;
      if (!job) return false;
      const where = { id: job.id };
      // Older launchers could have scheduled a fourth attempt.
      if (job.retryCount >= MAX_ATTEMPTS) {
        await tx.syncJob.update({
          where,
          data: { status: "FAILED", completedAt: new Date() },
        });
        return true;
      }
      const domain = normalizeShop(env[region.toUpperCase() + "_SHOP_DOMAIN"]);
      const targetShop = isDestination(region, domain, env) ? domain : null;
      await tx.syncJob.update({
        where,
        data: { status: "PROCESSING", targetShop },
      });
      let result;
      try {
        result = {
          ...(await sync(job, tx, adminFor, env)),
          completedAt: new Date(),
          errorMessage: null,
        };
      } catch (error) {
        const retryCount = job.retryCount + 1;
        const retry = retryCount < MAX_ATTEMPTS;
        // Keep tokens, upstream response bodies and connection strings out of the UI.
        const safe = [
          "Published regional content unavailable",
          "Published version unavailable",
          "Published content did not pass validation",
          "Product mapping missing or invalid",
          "Regional store inactive or unconfigured",
          "Destination rejected the product update",
        ];
        result = {
          status: retry ? "RETRYING" : "FAILED",
          retryCount,
          errorMessage:
            error instanceof SyncError || safe.includes(error.message)
              ? error.message
              : "Sync request failed. Check store access and connectivity.",
          nextAttemptAt: new Date(
            job.attemptAt.getTime() + 30000 * 2 ** job.retryCount,
          ),
          completedAt: retry ? null : new Date(),
        };
      }
      await tx.syncJob.update({ where, data: result });
      return true;
    },
    { timeout: 30000 },
  );
}

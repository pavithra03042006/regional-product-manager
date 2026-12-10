import { masterShop, isDestination, REGIONS } from "./stores.server.js";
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
const MAX_RETRIES = 3;
async function sync(job, tx, adminFor, env) {
  const { masterProductId, regionCode, version } = job;
  const source = await adminFor(masterShop(env));
  const opts = {
    variables: { id: masterProductId, region: regionCode },
    signal: AbortSignal.timeout(8000),
  };
  const sourceJson = await (await source.graphql(CURRENT, opts)).json();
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

  const mapping = await tx.productMapping.findUnique({
    where: { masterProductId_regionCode: { masterProductId, regionCode } },
    include: { region: true },
  });
  if (!mapping || !isValidProductId(mapping.targetProductId))
    throw new Error("Product mapping missing or invalid");
  const { shopDomain, status } = mapping.region;
  if (status !== "active" || !isDestination(regionCode, shopDomain, env))
    throw new Error("Regional store inactive or unconfigured");
  const target = await adminFor(shopDomain);
  const response = await target.graphql(PRODUCT_UPDATE, {
    variables: {
      product: productInput(mapping.targetProductId, validated.data),
    },
    signal: AbortSignal.timeout(8000),
  });
  const json = await response.json();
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
      let result;
      try {
        result = {
          ...(await sync(job, tx, adminFor, env)),
          completedAt: new Date(),
          errorMessage: null,
        };
      } catch (error) {
        const retry = job.retryCount < MAX_RETRIES;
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
          retryCount: job.retryCount + Number(retry),
          errorMessage: safe.includes(error.message)
            ? error.message
            : "Sync request failed. Check store access and connectivity.",
          nextAttemptAt: new Date(job.attemptAt.getTime() + 30000 * 2 ** job.retryCount),
          completedAt: retry ? null : new Date(),
        };
      }
      await tx.syncJob.update({ where: { id: job.id }, data: result });
      return true;
    },
    { timeout: 30000 },
  );
}

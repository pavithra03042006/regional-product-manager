import { authenticate } from "../shopify.server";
import prisma from "../db.server";

import { masterShop, REGIONS } from "../utils/stores.server";
import { enqueue } from "../utils/regional.server";
import { startBackgroundWorker } from "../worker.server";

const META_QUERY = `#graphql
  query RegionalMeta($id: ID!) {
    product(id: $id) {
      uk: metafield(namespace: "regional", key: "uk") { value }
      eu: metafield(namespace: "regional", key: "eu") { value }
      au: metafield(namespace: "regional", key: "au") { value }
    }
  }
`;

export const action = async ({ request }) => {
  startBackgroundWorker();
  // 1. Checks Shopify's signature. A fake request is rejected here.
  const { payload, admin, shop } = await authenticate.webhook(request);

  // The app may have been uninstalled: nothing to do
  if (!admin || shop !== masterShop()) return new Response();

  const eventId = request.headers.get("X-Shopify-Event-Id");
  const productId =
    payload.admin_graphql_api_id ?? `gid://shopify/Product/${payload.id}`;

  console.log(`products/update webhook received for ${productId}`);

  // 2. Read the regional metafields from the US Master Store
  const response = await admin.graphql(META_QUERY, {
    variables: { id: productId },
  });
  const json = await response.json();
  if (json.errors?.length)
    throw new Error("Could not read regional metafields");
  const product = json.data?.product;
  if (!product) return new Response();

  // 3. For each region, create a job if this version has no job yet
  for (const region of REGIONS) {
    const raw = product[region]?.value;
    if (!raw) continue;

    let meta;
    try {
      meta = JSON.parse(raw);
    } catch {
      continue; // broken JSON: ignore
    }
    if (!Number.isSafeInteger(meta?.version) || meta.version < 1) continue;
    await enqueue(prisma, productId, region, meta.version, eventId);
  }

  // 4. Answer fast. The cron does the real work later.
  return new Response();
};

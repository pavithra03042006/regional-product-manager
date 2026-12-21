export const PUBLISH_CONFLICT =
  "Another edit was published. Reload the editor and review your changes.";

export const PRODUCT_UPDATE = `#graphql
  mutation ProductUpdate($product: ProductUpdateInput!) {
    productUpdate(product: $product) { product { id } userErrors { field message } }
  }`;
const METAFIELDS_SET = `#graphql
  mutation SetRegional($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) { metafields { id } userErrors { code message } }
  }`;

export function regionalContent(field) {
  if (!field) return { version: 0, updatedAt: null, digest: null };
  const content = JSON.parse(field.value);
  if (
    !Number.isSafeInteger(content?.version) ||
    content.version < 1 ||
    !field.compareDigest
  )
    throw new Error("Invalid published regional metafield");
  return { ...content, digest: field.compareDigest };
}

export function productInput(id, data) {
  return {
    id,
    title: data.title,
    descriptionHtml: data.description,
    seo: {
      title: data.seoTitle || null,
      description: data.seoDescription || null,
    },
  };
}

export async function publishRegional(
  admin,
  productId,
  region,
  current,
  data,
  draftRef,
) {
  const payload = {
    ...data,
    version: current.version + 1,
    updatedAt: new Date().toISOString(),
    draftRef,
  };
  const response = await admin.graphql(METAFIELDS_SET, {
    variables: {
      metafields: [
        {
          ownerId: productId,
          namespace: "regional",
          key: region,
          type: "json",
          value: JSON.stringify(payload),
          compareDigest: current.digest,
        },
      ],
    },
  });
  const json = await response.json();
  const result = json.data?.metafieldsSet;
  if (
    result?.userErrors?.some(
      ({ code }) =>
        code === "STALE_OBJECT" || code === "INVALID_COMPARE_DIGEST",
    )
  )
    return { status: 409, error: PUBLISH_CONFLICT };
  if (
    json.errors?.length ||
    result?.userErrors?.length ||
    !result?.metafields?.[0]?.id
  )
    return {
      status: 502,
      error:
        "Shopify could not confirm the regional publish. Your draft was kept.",
    };
  return { version: payload.version };
}

export async function enqueue(
  db,
  masterProductId,
  regionCode,
  version,
  eventId = null,
) {
  // createMany uses ON CONFLICT DO NOTHING, including inside a transaction.
  await db.syncJob.createMany({
    data: [{ masterProductId, regionCode, version, eventId }],
    skipDuplicates: true,
  });
}

export function draftReference(row) {
  return row ? { id: row.id, updatedAt: row.updatedAt.toISOString() } : null;
}

export async function clearPublishedDraft(
  db,
  masterProductId,
  regionCode,
  ref,
) {
  if (
    !Number.isSafeInteger(ref?.id) ||
    typeof ref.updatedAt !== "string" ||
    !Number.isFinite(Date.parse(ref.updatedAt))
  )
    return;
  await db.productDraft.deleteMany({
    where: {
      masterProductId,
      regionCode,
      id: ref.id,
      updatedAt: new Date(ref.updatedAt),
    },
  });
}

import prisma from "../db.server.js";
import { authenticateMaster } from "../master.server.js";
import {
  clearPublishedDraft,
  draftReference,
  enqueue,
  productInput,
  PRODUCT_UPDATE,
  PUBLISH_CONFLICT,
  publishRegional,
  regionalContent,
} from "./regional.server.js";
import { editableFields } from "./validateFields.js";
import {
  isValidProductId,
  isValidRegion,
  validateForDraft,
  validateForPublish,
} from "./validateProduct.server.js";

const PRODUCT_QUERY = `#graphql
  query Product($id: ID!, $key: String!, $regional: Boolean!) {
    product(id: $id) {
      id
      title
      descriptionHtml
      seo { title description }
      regional: metafield(namespace: "regional", key: $key) @include(if: $regional) { value compareDigest }
    }
  }
`;

async function readProduct(admin, productId, region) {
  const response = await admin.graphql(PRODUCT_QUERY, {
    variables: { id: productId, key: region, regional: region !== "us" },
  });
  return response.json();
}

function draftKey(masterProductId, regionCode) {
  return { masterProductId, regionCode };
}

function editorDraft(row) {
  return row ? { ...editableFields(row.data), ...draftReference(row) } : null;
}

export async function loadEditor({ request }) {
  const { admin } = await authenticateMaster(request);
  const { searchParams } = new URL(request.url);
  const productId = searchParams.get("productId");
  const region = searchParams.get("region") || "us";
  if (productId === null && isValidRegion(region)) return { region };
  if (!isValidProductId(productId) || !isValidRegion(region))
    throw new Response("Invalid product or region", { status: 400 });

  const { data, errors } = await readProduct(admin, productId, region);
  if (errors?.length)
    throw new Response(`Shopify error: ${errors[0].message}`, { status: 502 });
  const product = data?.product;
  if (!product) throw new Response("Product not found", { status: 404 });

  // The master uses Shopify product fields. Each destination uses its own metafield.
  const meta = region === "us" ? null : regionalContent(product.regional);
  const row = await prisma.productDraft.findUnique({
    where: { masterProductId_regionCode: draftKey(productId, region) },
  });
  return {
    productId,
    region,
    productTitle: product.title,
    published: editableFields(
      meta ?? {
        title: product.title,
        description: product.descriptionHtml,
        seoTitle: product.seo?.title,
        seoDescription: product.seo?.description,
      },
    ),
    publishedInfo: meta
      ? {
          version: meta.version,
          updatedAt: meta.updatedAt,
          digest: meta.digest,
        }
      : null,
    draft: editorDraft(row),
  };
}

// Never clear a draft another editor saved after this form was opened.
async function matchingDraft(where, form) {
  const row = await prisma.productDraft.findUnique({
    where,
    select: { id: true, updatedAt: true },
  });
  const ref = draftReference(row);
  if (!ref || String(ref.id) !== form.get("draftId")) return null;
  return ref.updatedAt === form.get("draftUpdatedAt") ? ref : null;
}

export async function submitEditor({ request }) {
  const { admin, session } = await authenticateMaster(request);
  const form = await request.formData();
  const productId = form.get("productId");
  const region = form.get("region");
  const intent = form.get("intent");
  if (!isValidProductId(productId) || !isValidRegion(region))
    return Response.json(
      { error: "Invalid product or region" },
      { status: 400 },
    );

  const key = draftKey(productId, region);
  const where = { masterProductId_regionCode: key };
  const success = (message) => ({ productId, region, ok: true, message });
  const fail = (status, error) =>
    Response.json({ productId, region, error }, { status });

  try {
    if (intent === "discard") {
      await prisma.productDraft.deleteMany({ where: key });
      return success("Draft discarded.");
    }
    if (intent !== "save" && intent !== "publish")
      return Response.json({ error: "Unknown action" }, { status: 400 });

    const validate = intent === "save" ? validateForDraft : validateForPublish;
    const { valid, data, errors } = validate({
      title: form.get("title") ?? undefined,
      description: form.get("description") ?? undefined,
      seoTitle: form.get("seoTitle") ?? undefined,
      seoDescription: form.get("seoDescription") ?? undefined,
    });
    if (!valid)
      return Response.json({ productId, region, errors }, { status: 400 });

    if (intent === "save") {
      const row = await prisma.productDraft.upsert({
        where,
        update: { data },
        create: { ...key, data, createdBy: session.shop },
      });
      return {
        ...success("Draft saved. Shopify was not changed."),
        draft: editorDraft(row),
      };
    }

    const ref = await matchingDraft(where, form);
    if (region === "us") {
      const response = await admin.graphql(PRODUCT_UPDATE, {
        variables: { product: productInput(productId, data) },
      });
      const update = (await response.json()).data?.productUpdate;
      const issues = update?.userErrors ?? [];
      if (issues.length || !update?.product)
        return fail(
          502,
          issues.map((e) => e.message).join(", ") ||
            "Shopify update failed. Your draft is still saved.",
        );

      await clearPublishedDraft(prisma, productId, region, ref);
      return success("Published to Shopify.");
    }

    const latest = await readProduct(admin, productId, region);
    if (latest.errors?.length || !latest.data?.product)
      return fail(502, "Could not read the current product.");
    const current = regionalContent(latest.data.product.regional);
    if (form.get("baseDigest") !== (current.digest ?? ""))
      return fail(409, PUBLISH_CONFLICT);

    const outcome = await publishRegional(
      admin,
      productId,
      region,
      current,
      data,
      ref,
    );
    if (outcome.error) return fail(outcome.status, outcome.error);
    await enqueue(prisma, productId, region, outcome.version);
    return success(
      `Published to regional.${region} (version ${outcome.version}). The draft stays until the regional sync succeeds.`,
    );
  } catch (error) {
    if (error instanceof Response) throw error;
    console.error("[editor] action failed:", error);
    return fail(
      500,
      error?.name?.startsWith("PrismaClient")
        ? "Could not reach the database. Restart the local launcher or check your PostgreSQL connection, then try again."
        : "Something went wrong talking to Shopify. Your changes are still in the form. Try again.",
    );
  }
}

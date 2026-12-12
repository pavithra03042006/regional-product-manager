import { useEffect, useRef, useState } from "react";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { authenticateMaster } from "../master.server";
import {
  regionalContent,
  publishRegional,
  PRODUCT_UPDATE,
  enqueue,
  draftReference,
  clearPublishedDraft,
} from "../utils/regional.server";
import prisma from "../db.server";
import {
  validateForDraft,
  validateForPublish,
  isValidProductId,
  isValidRegion,
} from "../utils/validateProduct.server";
import { checkFields, LIMITS } from "../utils/validateFields";

const REGION_LABELS = {
  us: "US (Master store)",
  uk: "United Kingdom",
  eu: "European Union",
  au: "Australia",
};

const PRODUCT_QUERY = `#graphql
  query Product($id: ID!, $key: String!) {
    product(id: $id) {
      id
      title
      descriptionHtml
      seo { title description }
      regional: metafield(namespace: "regional", key: $key) { value compareDigest }
    }
  }
`;
// ---------------- LOADER: reads data when the page opens ----------------
export const loader = async ({ request }) => {
  const { admin } = await authenticateMaster(request);

  const url = new URL(request.url);
  const productId = url.searchParams.get("productId");
  const region = url.searchParams.get("region") || "us";

  if (!isValidProductId(productId) || !isValidRegion(region)) {
    throw new Response("Invalid product or region", { status: 400 });
  }

  // 1. Published data comes from Shopify
  const response = await admin.graphql(PRODUCT_QUERY, {
    variables: { id: productId, key: region },
  });
  const json = await response.json();
  if (json.errors?.length)
    throw new Response(`Shopify error: ${json.errors[0].message}`, {
      status: 502,
    });
  const product = json.data?.product;
  if (!product) throw new Response("Product not found", { status: 404 });

  let published;
  let publishedInfo = null;
  if (region === "us") {
    // US = normal product fields (no metafield)
    published = {
      title: product.title ?? "",
      description: product.descriptionHtml ?? "",
      seoTitle: product.seo?.title ?? "",
      seoDescription: product.seo?.description ?? "",
    };
  } else {
    // UK / EU / AU = regional JSON metafield
    const meta = regionalContent(product.regional);
    publishedInfo = {
      version: meta.version,
      updatedAt: meta.updatedAt,
      digest: meta.digest,
    };
    published = {
      title: meta.title ?? "",
      description: meta.description ?? "",
      seoTitle: meta.seoTitle ?? "",
      seoDescription: meta.seoDescription ?? "",
    };
  }

  // 2. Draft comes from PostgreSQL
  const row = await prisma.productDraft.findUnique({
    where: {
      masterProductId_regionCode: {
        masterProductId: productId,
        regionCode: region,
      },
    },
  });

  let draft = null;
  if (row) {
    const d = row.data ?? {};
    draft = {
      title: d.title ?? "",
      description: d.description ?? "",
      seoTitle: d.seoTitle ?? "",
      seoDescription: d.seoDescription ?? "",
      ...draftReference(row),
    };
  }

  return {
    productId,
    region,
    productTitle: product.title,
    published,
    publishedInfo,
    draft,
  };
};

// ---------------- ACTION: Save Draft / Discard Draft ----------------
export const action = async ({ request }) => {
  const auth = await authenticateMaster(request);
  const form = await request.formData();
  try {
    return await handleAction(auth, form);
  } catch (error) {
    // Auth redirects and deliberate HTTP responses pass through unchanged.
    if (error instanceof Response) throw error;
    console.error("[editor] action failed:", error);
    return Response.json(
      {
        productId: form.get("productId"),
        region: form.get("region"),
        error: error?.name?.startsWith("PrismaClient")
          ? "Could not reach the database. Check that PostgreSQL is running and DATABASE_URL in .env is correct, then try again."
          : "Something went wrong talking to Shopify. Your changes are still in the form. Try again.",
      },
      { status: 500 },
    );
  }
};

async function handleAction({ admin, session }, form) {
  const intent = form.get("intent");
  const productId = form.get("productId");
  const region = form.get("region");

  if (!isValidProductId(productId) || !isValidRegion(region)) {
    return Response.json(
      { error: "Invalid product or region" },
      { status: 400 },
    );
  }

  const where = {
    masterProductId_regionCode: {
      masterProductId: productId,
      regionCode: region,
    },
  };

  if (intent === "save") {
    const result = validateForDraft({
      title: form.get("title") ?? undefined,
      description: form.get("description") ?? undefined,
      seoTitle: form.get("seoTitle") ?? undefined,
      seoDescription: form.get("seoDescription") ?? undefined,
    });

    if (!result.valid) {
      return Response.json(
        { productId, region, errors: result.errors },
        { status: 400 },
      );
    }

    // Update if a draft exists for this product + region, otherwise create one
    await prisma.productDraft.upsert({
      where,
      update: { data: result.data },
      create: {
        masterProductId: productId,
        regionCode: region,
        data: result.data,
        createdBy: session.shop,
      },
    });

    return {
      productId,
      region,
      ok: true,
      message: "Draft saved. Shopify was not changed.",
    };
  }
  if (intent === "publish") {
    // Backend validation (strict). The backend never trusts the frontend.
    const result = validateForPublish({
      title: form.get("title") ?? undefined,
      description: form.get("description") ?? undefined,
      seoTitle: form.get("seoTitle") ?? undefined,
      seoDescription: form.get("seoDescription") ?? undefined,
    });

    if (!result.valid) {
      return Response.json(
        { productId, region, errors: result.errors },
        { status: 400 },
      );
    }

    const draftRow = await prisma.productDraft.findUnique({
      where,
      select: { id: true, updatedAt: true },
    });
    const ref = draftReference(draftRow);
    const draftRef =
      ref &&
      String(ref.id) === form.get("draftId") &&
      ref.updatedAt === form.get("draftUpdatedAt")
        ? ref
        : null;

    // ---------- US: update the normal Shopify product fields ----------
    if (region === "us") {
      const response = await admin.graphql(PRODUCT_UPDATE, {
        variables: {
          product: {
            id: productId,
            title: result.data.title,
            descriptionHtml: result.data.description,
            seo: {
              title: result.data.seoTitle || null,
              description: result.data.seoDescription || null,
            },
          },
        },
      });
      const json = await response.json();
      const update = json.data?.productUpdate;
      const userErrors = update?.userErrors ?? [];

      if (userErrors.length > 0 || !update?.product) {
        return Response.json(
          {
            productId,
            region,
            error:
              userErrors.map((e) => e.message).join(", ") ||
              "Shopify update failed. Your draft is still saved.",
          },
          { status: 502 },
        );
      }

      await clearPublishedDraft(prisma, productId, region, draftRef);

      return { productId, region, ok: true, message: "Published to Shopify." };
    }

    // ---------- UK / EU / AU: write the regional metafield ----------
    const currentRes = await admin.graphql(PRODUCT_QUERY, {
      variables: { id: productId, key: region },
    });
    const currentJson = await currentRes.json();
    if (currentJson.errors?.length || !currentJson.data?.product)
      return Response.json(
        { productId, region, error: "Could not read the current product." },
        { status: 502 },
      );
    const current = regionalContent(currentJson.data.product.regional);
    if (form.get("baseDigest") !== (current.digest ?? ""))
      return Response.json(
        {
          productId,
          region,
          error:
            "Another edit was published. Reload the editor and review your changes.",
        },
        { status: 409 },
      );
    const outcome = await publishRegional(
      admin,
      productId,
      region,
      current,
      result.data,
      draftRef,
    );
    if (outcome.error)
      return Response.json(
        { productId, region, error: outcome.error },
        { status: outcome.status },
      );
    const newVersion = outcome.version;
    await enqueue(prisma, productId, region, newVersion);
    return {
      productId,
      region,
      ok: true,
      message: `Published to regional.${region} (version ${newVersion}). The draft stays until the regional sync succeeds.`,
    };
  }
  if (intent === "discard") {
    await prisma.productDraft.deleteMany({
      where: { masterProductId: productId, regionCode: region },
    });
    return { productId, region, ok: true, message: "Draft discarded." };
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}

// ---------------- SCREEN ----------------
export default function Editor() {
  const { productId, region, productTitle, published, publishedInfo, draft } =
    useLoaderData();
  const fetcher = useFetcher();
  const navigate = useNavigate();

  // The draft (if any) is the working data, otherwise the published data
  const working = draft ?? published;
  const [fields, setFields] = useState({
    title: working.title,
    description: working.description,
    seoTitle: working.seoTitle,
    seoDescription: working.seoDescription,
  });
  const [confirming, setConfirming] = useState(false);
  const [tryPublish, setTryPublish] = useState(false);
  // Reload the form when product, region or draft changes
  const formKey = `${productId}|${region}|${draft?.updatedAt ?? "published"}|${publishedInfo?.digest ?? ""}`;
  const [base, setBase] = useState({
    digest: publishedInfo?.digest ?? "",
    draft,
  });
  const dirty = useRef(false);
  const priorResult = useRef(null);
  const subject = `${productId}|${region}`;
  const priorSubject = useRef(subject);
  useEffect(() => {
    const ownSuccess =
      fetcher.data !== priorResult.current &&
      fetcher.data?.ok &&
      fetcher.data.productId === productId &&
      fetcher.data.region === region;
    priorResult.current = fetcher.data;
    if (dirty.current && priorSubject.current === subject && !ownSuccess)
      return;
    dirty.current = false;
    priorSubject.current = subject;
    setFields({
      title: working.title,
      description: working.description,
      seoTitle: working.seoTitle,
      seoDescription: working.seoDescription,
    });
    setBase({ digest: publishedInfo?.digest ?? "", draft });
    setConfirming(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formKey, fetcher.data]);

  const setField = (name) => (e) => {
    dirty.current = true;
    const value = e.currentTarget.value; // read it right now, before React clears it
    setFields((f) => ({ ...f, [name]: value }));
  };

  // Live frontend validation
  const draftErrors = checkFields(fields, "draft");
  const publishErrors = checkFields(fields, "publish");
  // Required-field errors only appear after the merchant clicks Publish
  const errors = tryPublish ? publishErrors : draftErrors;
  const hasErrors = Object.keys(draftErrors).length > 0;

  // Only show the result that belongs to this product + region
  const result =
    fetcher.data &&
    fetcher.data.productId === productId &&
    fetcher.data.region === region
      ? fetcher.data
      : null;
  const serverErrors = result?.errors ?? {};
  const busy = fetcher.state !== "idle";

  const saveDraft = () => {
    if (hasErrors) return;
    fetcher.submit(
      { intent: "save", productId, region, ...fields },
      { method: "post" },
    );
  };
  const publish = () => {
    setTryPublish(true);
    if (Object.keys(publishErrors).length > 0) return;
    fetcher.submit(
      {
        intent: "publish",
        productId,
        region,
        baseDigest: base.digest,
        draftId: String(base.draft?.id ?? ""),
        draftUpdatedAt: base.draft?.updatedAt ?? "",
        ...fields,
      },
      { method: "post" },
    );
  };

  const discardDraft = () => {
    setConfirming(false);
    setTryPublish(false);
    fetcher.submit(
      { intent: "discard", productId, region },
      { method: "post" },
    );
  };

  const changeRegion = (e) => {
    const newRegion = e.currentTarget.value;
    navigate(
      `/app/editor?productId=${encodeURIComponent(productId)}&region=${newRegion}`,
    );
  };

  return (
    <s-page heading={`Edit: ${productTitle}`}>
      <s-section>
        <s-link href="/app/products">← Back to products</s-link>
      </s-section>

      <s-section heading="Region">
        <s-select label="Region" value={region} onChange={changeRegion}>
          {Object.entries(REGION_LABELS).map(([code, label]) => (
            <s-option key={code} value={code}>
              {label}
            </s-option>
          ))}
        </s-select>
        <s-text>
          {region === "us"
            ? "Published data comes from the normal Shopify product fields."
            : `Published data comes from the regional.${region} metafield. It stays empty until the first publish.`}
        </s-text>
        <s-text>Unsaved changes are lost when you change the region.</s-text>
        {region !== "us" && (
          <s-text>
            {publishedInfo?.version
              ? `Published version: ${publishedInfo.version} (updated ${publishedInfo.updatedAt})`
              : "Nothing published for this region yet."}
          </s-text>
        )}
      </s-section>

      {draft && (
        <s-banner tone="info">
          You are editing a saved draft. It is not live yet.
        </s-banner>
      )}
      {result?.ok && <s-banner tone="success">{result.message}</s-banner>}
      {result?.error && <s-banner tone="critical">{result.error}</s-banner>}

      <s-section heading="Product information">
        <s-stack direction="block" gap="base">
          <s-text-field
            label="Product Title"
            value={fields.title}
            onInput={setField("title")}
            error={errors.title ?? serverErrors.title?.[0]}
            details={`${fields.title.length}/${LIMITS.title}`}
          />
          <s-text-area
            label="Product Description (HTML)"
            rows={8}
            value={fields.description}
            onInput={setField("description")}
            error={errors.description ?? serverErrors.description?.[0]}
            details={`${fields.description.length}/${LIMITS.description}`}
          />
          <s-text-field
            label="SEO Title"
            value={fields.seoTitle}
            onInput={setField("seoTitle")}
            error={errors.seoTitle ?? serverErrors.seoTitle?.[0]}
            details={`${fields.seoTitle.length}/${LIMITS.seoTitle}`}
          />
          <s-text-area
            label="SEO Description"
            rows={3}
            value={fields.seoDescription}
            onInput={setField("seoDescription")}
            error={errors.seoDescription ?? serverErrors.seoDescription?.[0]}
            details={`${fields.seoDescription.length}/${LIMITS.seoDescription}`}
          />
        </s-stack>
      </s-section>

      {confirming && (
        <s-banner tone="warning" heading="Discard this draft?">
          <s-text>
            Your saved draft will be deleted. Shopify will not be changed.
          </s-text>

          <s-stack direction="inline" gap="base">
            <s-button tone="critical" onClick={discardDraft}>
              Yes, discard
            </s-button>
            <s-button onClick={() => setConfirming(false)}>Cancel</s-button>
          </s-stack>
        </s-banner>
      )}

      <s-section>
        <s-stack direction="inline" gap="base">
          <s-button
            variant="primary"
            onClick={saveDraft}
            loading={busy}
            disabled={hasErrors || busy}
          >
            Save Draft
          </s-button>

          <s-button onClick={publish} disabled={hasErrors || busy}>
            Publish
          </s-button>
          {draft && (
            <s-button
              tone="critical"
              onClick={() => setConfirming(true)}
              disabled={busy}
            >
              Discard Draft
            </s-button>
          )}
        </s-stack>
      </s-section>
    </s-page>
  );
}

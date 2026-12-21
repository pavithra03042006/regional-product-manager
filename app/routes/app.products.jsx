import { Form, useLoaderData } from "react-router";
import { editorUrl } from "../utils/regions";
import { authenticateMaster } from "../master.server";
import prisma from "../db.server";

const STATUSES = ["active", "draft", "archived", "unlisted"];

const PRODUCTS_QUERY = `#graphql
  query Products($first: Int!, $after: String, $query: String) {
    products(first: $first, after: $after, query: $query, sortKey: TITLE) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        title
        status
        featuredMedia { preview { image { url altText } } }
      }
    }
  }
`;

export const loader = async ({ request }) => {
  const { admin } = await authenticateMaster(request);

  const url = new URL(request.url);
  // Keep only safe characters in the search text
  const search = (url.searchParams.get("query") || "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .slice(0, 100);
  const after = url.searchParams.get("after") || null;
  const filter = url.searchParams.get("status");
  const status = STATUSES.includes(filter) ? filter : "";
  const terms = [];
  if (search) terms.push(`title:*${search}*`);
  if (status) terms.push(`status:${status}`);

  // 1. Products come from Shopify
  const response = await admin.graphql(PRODUCTS_QUERY, {
    variables: {
      first: 20,
      after,
      query: terms.join(" AND ") || null,
    },
  });
  const json = await response.json();
  if (json.errors?.length || !json.data?.products)
    throw new Response("Shopify could not load products. Please try again.", {
      status: 502,
    });
  const nodes = json.data?.products?.nodes ?? [];
  const pageInfo = json.data?.products?.pageInfo ?? {};

  // 2. Drafts come from PostgreSQL
  const drafts = await prisma.productDraft.findMany({
    where: { masterProductId: { in: nodes.map((p) => p.id) } },
    select: { masterProductId: true, regionCode: true },
  });
  const draftMap = {};
  for (const d of drafts) {
    (draftMap[d.masterProductId] ??= []).push(d.regionCode.toUpperCase());
  }

  const products = nodes.map((p) => ({
    id: p.id,
    title: p.title,
    status: p.status,
    image: p.featuredMedia?.preview?.image?.url ?? null,
    draftRegions: draftMap[p.id] ?? [],
  }));

  return { products, pageInfo, search, status };
};

export default function Products() {
  const { products, pageInfo, search, status } = useLoaderData();
  const next = new URLSearchParams({
    query: search,
    status,
    after: pageInfo.endCursor ?? "",
  });

  return (
    <s-page heading="Products">
      <s-section>
        <Form method="get">
          <s-grid
            gridTemplateColumns="repeat(auto-fit, minmax(180px, 1fr))"
            gap="base"
            alignItems="end"
          >
            <s-text-field label="Search products" name="query" value={search} />
            <s-select label="Product status" name="status" value={status}>
              <s-option value="">All statuses</s-option>
              {STATUSES.map((code) => (
                <s-option key={code} value={code}>
                  {code[0].toUpperCase() + code.slice(1)}
                </s-option>
              ))}
            </s-select>
            <s-button type="submit">Search</s-button>
          </s-grid>
        </Form>
      </s-section>

      <s-section>
        {products.length === 0 ? (
          <s-text>No products found.</s-text>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header>Product</s-table-header>
              <s-table-header>Status</s-table-header>
              <s-table-header>Drafts</s-table-header>
              <s-table-header>Action</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {products.map((p) => (
                <s-table-row key={p.id}>
                  <s-table-cell>
                    <s-stack direction="inline" gap="base" alignItems="center">
                      {p.image && (
                        <s-thumbnail src={p.image} alt={p.title} size="small" />
                      )}
                      <s-text>{p.title}</s-text>
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell>{p.status}</s-table-cell>
                  <s-table-cell>
                    {p.draftRegions.length ? p.draftRegions.join(", ") : "None"}
                  </s-table-cell>
                  <s-table-cell>
                    <s-link href={editorUrl(p.id)}>Edit</s-link>
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}

        {pageInfo.hasNextPage && (
          <s-button href={`/app/products?${next}`}>Next page</s-button>
        )}
      </s-section>
    </s-page>
  );
}

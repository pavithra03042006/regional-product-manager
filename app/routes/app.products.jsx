import { useLoaderData } from "react-router";
import { authenticateMaster } from "../master.server";
import prisma from "../db.server";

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

  // 1. Products come from Shopify
  const response = await admin.graphql(PRODUCTS_QUERY, {
    variables: {
      first: 20,
      after,
      query: search ? `title:*${search}*` : null,
    },
  });
  const json = await response.json();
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

  return { products, pageInfo, search };
};

export default function Products() {
  const { products, pageInfo, search } = useLoaderData();

  return (
    <s-page heading="Products">
      <s-section>
        <form method="get">
          <s-stack direction="inline" gap="base" alignItems="end">
            <s-text-field label="Search products" name="query" value={search} />
            <s-button type="submit">Search</s-button>
          </s-stack>
        </form>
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
                      {p.image && <s-thumbnail src={p.image} alt={p.title} size="small" />}
                      <s-text>{p.title}</s-text>
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell>{p.status}</s-table-cell>
                  <s-table-cell>
                    {p.draftRegions.length ? p.draftRegions.join(", ") : "None"}
                  </s-table-cell>
                  <s-table-cell>
                    <s-link href={`/app/editor?productId=${encodeURIComponent(p.id)}&region=us`}>
                      Edit
                    </s-link>
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}

        {pageInfo.hasNextPage && (
          <s-button
            href={`/app/products?query=${encodeURIComponent(search)}&after=${encodeURIComponent(pageInfo.endCursor)}`}
          >
            Next page
          </s-button>
        )}
      </s-section>
    </s-page>
  );
}
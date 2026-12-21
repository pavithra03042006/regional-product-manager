import { useLoaderData } from "react-router";
import { authenticateMaster } from "../master.server";
import db from "../db.server";
import { editorUrl, EDITOR_REGIONS } from "../utils/regions";
import Pages, { PAGE_SIZE, pageNumber, displayDate } from "../components/Pages";

const DRAFT_PRODUCTS = `#graphql
  query DraftProducts($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Product {
        id
        title
        featuredMedia { preview { image { url } } }
      }
    }
  }
`;

export async function loader({ request }) {
  const { admin } = await authenticateMaster(request);
  const page = pageNumber(request);
  const rows = await db.productDraft.findMany({
    select: {
      id: true,
      masterProductId: true,
      regionCode: true,
      updatedAt: true,
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });

  // Look up each US product once, even when it has drafts in several regions.
  const drafts = rows.slice(0, PAGE_SIZE);
  const ids = [...new Set(drafts.map((draft) => draft.masterProductId))];
  const products = {};
  let unavailable = false;
  if (ids.length) {
    try {
      const response = await admin.graphql(DRAFT_PRODUCTS, {
        variables: { ids },
      });
      const json = await response.json();
      unavailable = Boolean(json.errors?.length || !json.data?.nodes);
      for (const product of json.data?.nodes ?? []) {
        if (product) products[product.id] = product;
      }
    } catch (error) {
      if (error instanceof Response) throw error;
      unavailable = true;
    }
  }
  return {
    drafts,
    products,
    unavailable,
    page,
    hasNext: rows.length > PAGE_SIZE,
  };
}

export default function SyncActivity() {
  const { drafts, products, unavailable } = useLoaderData();
  return (
    <s-page heading="Sync Activity">
      <s-section heading="Recent drafts">
        {unavailable && (
          <s-banner tone="warning">
            Some product details could not load. Your drafts are still saved.
          </s-banner>
        )}
        {drafts.length === 0 ? (
          <s-paragraph>
            No drafts here.{" "}
            <s-link href="/app/products">Browse products</s-link>
          </s-paragraph>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">Product</s-table-header>
              <s-table-header listSlot="secondary">Region</s-table-header>
              <s-table-header listSlot="labeled">Last updated</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {drafts.map((draft) => {
                const { id, masterProductId, regionCode, updatedAt } = draft;
                const product = products[masterProductId];
                const image = product?.featuredMedia?.preview?.image?.url;
                const title =
                  product?.title ||
                  "Product #" + masterProductId.split("/").pop();
                return (
                  <s-table-row key={id} clickDelegate={`draft-${id}`}>
                    <s-table-cell>
                      <s-stack
                        direction="inline"
                        gap="base"
                        alignItems="center"
                      >
                        {image && (
                          <s-thumbnail src={image} alt={title} size="small" />
                        )}
                        <s-link
                          id={`draft-${id}`}
                          href={editorUrl(masterProductId, regionCode)}
                        >
                          {title}
                        </s-link>
                      </s-stack>
                    </s-table-cell>
                    <s-table-cell>{EDITOR_REGIONS[regionCode]}</s-table-cell>
                    <s-table-cell>{displayDate(updatedAt)}</s-table-cell>
                  </s-table-row>
                );
              })}
            </s-table-body>
          </s-table>
        )}
        <Pages />
      </s-section>
    </s-page>
  );
}

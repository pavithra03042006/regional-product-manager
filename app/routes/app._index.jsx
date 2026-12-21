import { useLoaderData } from "react-router";
import { editorUrl } from "../utils/regions";
import { authenticate } from "../shopify.server";
import { masterShop } from "../utils/stores.server";
import db from "../db.server";
import { ensureRegions, setupStatus } from "../utils/setup.server";

const PRODUCT_COUNT = `#graphql
  query DashboardProductCount {
    productsCount(limit: null) { count }
  }
`;

async function countProducts(admin) {
  try {
    const response = await admin.graphql(PRODUCT_COUNT);
    const json = await response.json();
    return json.data?.productsCount?.count ?? null;
  } catch (error) {
    if (error instanceof Response) throw error;
    return null;
  }
}

export const loader = async ({ request }) => {
  const { session, admin } = await authenticate.admin(request);
  if (session.shop !== masterShop()) return { destination: true };
  await ensureRegions(db);
  const [counts, recent, setup, products, drafts] = await Promise.all([
    db.syncJob.groupBy({ by: ["status"], _count: { _all: true } }),
    db.syncJob.findMany({
      take: 5,
      orderBy: { id: "desc" },
      select: {
        id: true,
        masterProductId: true,
        regionCode: true,
        version: true,
        status: true,
        errorMessage: true,
      },
    }),
    setupStatus(db),
    countProducts(admin),
    db.productDraft.count(),
  ]);
  return {
    setup,
    products,
    drafts,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    recent,
  };
};

export default function Dashboard() {
  const { destination, counts, recent, setup, products, drafts } =
    useLoaderData();
  if (destination)
    return (
      <s-page heading="Regional store">
        <s-section>
          <s-paragraph>
            Manage regional product content from the master store.
          </s-paragraph>
        </s-section>
      </s-page>
    );
  const totals = {
    "Total products": products ?? "Unavailable",
    "Draft count": drafts,
    "Pending sync": counts.PENDING ?? 0,
    "Failed sync": counts.FAILED ?? 0,
    "Active regions": setup.regions.filter((r) => r.active).length,
  };
  return (
    <s-page heading="Dashboard">
      <s-section heading="Master store overview">
        <s-grid
          gridTemplateColumns="repeat(auto-fit, minmax(120px, 1fr))"
          gap="base"
        >
          {Object.entries(totals).map(([label, value]) => (
            <s-box
              key={label}
              padding="base"
              background="subdued"
              borderRadius="base"
            >
              <s-text color="subdued">{label}</s-text>
              <s-heading>{value}</s-heading>
            </s-box>
          ))}
        </s-grid>
        <s-stack direction="inline" gap="base">
          <s-link href="/app/products">Manage products</s-link>
          <s-link href="/app/sync-activity">Recent drafts</s-link>
          <s-link href="/app/regions">View regions</s-link>
        </s-stack>
      </s-section>
      <s-section heading="Sync overview">
        <s-paragraph>
          Waiting {counts.PENDING ?? 0} · Retrying {counts.RETRYING ?? 0} ·
          Succeeded {counts.SUCCESS ?? 0} · Failed {counts.FAILED ?? 0} ·
          Superseded {counts.SUPERSEDED ?? 0}
        </s-paragraph>
        <s-link href="/app/sync-history">View sync history</s-link>
      </s-section>
      <s-section heading="Recent sync jobs">
        {recent.length === 0 ? (
          <s-paragraph>No regional publishes yet.</s-paragraph>
        ) : (
          <s-table>
            <s-table-header-row>
              {["Product", "Region", "Version", "Status", "Details"].map(
                (label) => (
                  <s-table-header key={label}>{label}</s-table-header>
                ),
              )}
            </s-table-header-row>
            <s-table-body>
              {recent.map((job) => (
                <s-table-row key={job.id}>
                  <s-table-cell>
                    <s-link
                      href={editorUrl(job.masterProductId, job.regionCode)}
                    >
                      {job.masterProductId.split("/").pop()}
                    </s-link>
                  </s-table-cell>
                  <s-table-cell>{job.regionCode.toUpperCase()}</s-table-cell>
                  <s-table-cell>{job.version}</s-table-cell>
                  <s-table-cell>{job.status}</s-table-cell>
                  <s-table-cell>{job.errorMessage || "—"}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
      <SetupStatus setup={setup} />
    </s-page>
  );
}

/* eslint-disable react/prop-types */
const mark = (ok) => (ok ? "✅" : "⚠️");

function SetupStatus({ setup }) {
  const active = setup.regions.filter((r) => r.shop);
  const ready =
    setup.masterInstalled &&
    active.length > 0 &&
    active.every((r) => r.active && r.installed);
  return (
    <s-section heading={ready ? "Setup complete" : "Setup checklist"}>
      <s-stack direction="block" gap="small-200">
        <s-paragraph>
          {mark(setup.masterInstalled)} Master store: {setup.master}
          {setup.masterInstalled ? "" : " (app not installed yet)"}
        </s-paragraph>
        {setup.regions.map((r) => (
          <s-paragraph key={r.code}>
            {r.shop
              ? `${mark(r.installed && r.active)} ${r.name}: ${r.shop}${r.active ? "" : " (inactive)"}${
                  r.installed
                    ? ""
                    : ` (install the app there: open this app's URL with ?shop=${r.shop})`
                }`
              : `➖ ${r.name}: ${r.code.toUpperCase()}_SHOP_DOMAIN ${r.problem}`}
          </s-paragraph>
        ))}
        {active.length === 0 && (
          <s-paragraph>
            ⚠️ No regional store configured. For local setup, add a destination
            in stores.local.json and restart. On a server, set UK_SHOP_DOMAIN,
            EU_SHOP_DOMAIN or AU_SHOP_DOMAIN.
          </s-paragraph>
        )}
        <s-paragraph>
          {setup.workerInWeb
            ? `${mark(Boolean(setup.workerSeenAt))} Sync worker runs inside the app${
                setup.workerSeenAt ? "" : " (starting…)"
              }`
            : "ℹ️ Sync worker disabled in the app (SYNC_WORKER_IN_WEB=false). Run npm run worker."}
        </s-paragraph>
        <s-paragraph>
          Regional products are matched to master products by handle. Give the
          regional product the same handle as the master product.
        </s-paragraph>
      </s-stack>
    </s-section>
  );
}

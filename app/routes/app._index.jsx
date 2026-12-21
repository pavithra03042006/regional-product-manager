import { useLoaderData } from "react-router";
import { editorUrl } from "../utils/regions";
import { authenticate } from "../shopify.server";
import { masterShop } from "../utils/stores.server";
import db from "../db.server";
import { ensureRegions, setupStatus } from "../utils/setup.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  if (session.shop !== masterShop()) return { destination: true };
  await ensureRegions(db);
  const [counts, recent, setup] = await Promise.all([
    db.syncJob.groupBy({ by: ["status"], _count: { _all: true } }),
    db.syncJob.findMany({
      take: 25,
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
  ]);
  return {
    setup,
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    recent,
  };
};

export default function Dashboard() {
  const { destination, counts, recent, setup } = useLoaderData();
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
  return (
    <s-page heading="Regional publishing">
      <SetupStatus setup={setup} />
      <s-section heading="Sync overview">
        <s-paragraph>
          Waiting {counts.PENDING ?? 0} · Retrying {counts.RETRYING ?? 0} ·
          Succeeded {counts.SUCCESS ?? 0} · Failed {counts.FAILED ?? 0} ·
          Superseded {counts.SUPERSEDED ?? 0}
        </s-paragraph>
        <s-link href="/app/products">Manage products</s-link>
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
    active.every((r) => r.installed);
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
              ? `${mark(r.installed)} ${r.name}: ${r.shop}${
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

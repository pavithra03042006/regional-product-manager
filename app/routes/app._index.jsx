import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { masterShop } from "../utils/stores.server";
import db from "../db.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  if (session.shop !== masterShop()) return { destination: true };
  const [counts, recent] = await Promise.all([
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
  ]);
  return {
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    recent,
  };
};

export default function Dashboard() {
  const { destination, counts, recent } = useLoaderData();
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
                      href={`/app/editor?productId=${encodeURIComponent(job.masterProductId)}&region=${job.regionCode}`}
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

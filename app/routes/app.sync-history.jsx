import { useLoaderData } from "react-router";
import { authenticateMaster } from "../master.server";
import db from "../db.server";
import { editorUrl } from "../utils/regions";
import Pages, { PAGE_SIZE, pageNumber, displayDate } from "../components/Pages";

export async function loader({ request }) {
  await authenticateMaster(request);
  const page = pageNumber(request);
  const rows = await db.syncJob.findMany({
    select: {
      id: true,
      masterProductId: true,
      regionCode: true,
      status: true,
      targetShop: true,
      errorMessage: true,
      retryCount: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  return {
    jobs: rows.slice(0, PAGE_SIZE),
    page,
    hasNext: rows.length > PAGE_SIZE,
  };
}

export default function SyncHistory() {
  const { jobs } = useLoaderData();
  return (
    <s-page heading="Sync History">
      <s-section heading="Regional sync jobs">
        {jobs.length === 0 ? (
          <s-paragraph>
            No sync jobs here. Publishing a regional product starts a sync.
          </s-paragraph>
        ) : (
          <s-table>
            <s-table-header-row>
              <s-table-header listSlot="primary">Product</s-table-header>
              <s-table-header listSlot="secondary">Region</s-table-header>
              {[
                "Status",
                "Target store",
                "Error message",
                "Retry count",
                "Date",
              ].map((label) => (
                <s-table-header key={label} listSlot="labeled">
                  {label}
                </s-table-header>
              ))}
            </s-table-header-row>
            <s-table-body>
              {jobs.map((job) => (
                <s-table-row key={job.id}>
                  <s-table-cell>
                    <s-link
                      href={editorUrl(job.masterProductId, job.regionCode)}
                    >
                      #{job.masterProductId.split("/").pop()}
                    </s-link>
                  </s-table-cell>
                  <s-table-cell>{job.regionCode.toUpperCase()}</s-table-cell>
                  <s-table-cell>{job.status}</s-table-cell>
                  <s-table-cell>{job.targetShop || "—"}</s-table-cell>
                  <s-table-cell>{job.errorMessage || "—"}</s-table-cell>
                  <s-table-cell>{job.retryCount}</s-table-cell>
                  <s-table-cell>{displayDate(job.createdAt)}</s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
        <Pages />
      </s-section>
    </s-page>
  );
}

import { useLoaderData } from "react-router";
import { authenticateMaster } from "../master.server";
import db from "../db.server";
import { ensureRegions, setupStatus } from "../utils/setup.server";

export async function loader({ request }) {
  await authenticateMaster(request);
  await ensureRegions(db);
  return setupStatus(db);
}

export default function Regions() {
  const { master, regions } = useLoaderData();
  return (
    <s-page heading="Regions">
      <s-section heading="US master store">
        <s-paragraph>
          {master} is the fixed source for all regional products.
        </s-paragraph>
      </s-section>
      <s-section heading="Regional stores">
        <s-table>
          <s-table-header-row>
            <s-table-header listSlot="primary">Region</s-table-header>
            <s-table-header listSlot="secondary">Shop domain</s-table-header>
            <s-table-header listSlot="labeled">Status</s-table-header>
            <s-table-header listSlot="labeled">App installed</s-table-header>
          </s-table-header-row>
          <s-table-body>
            {regions.map((region) => (
              <s-table-row key={region.code}>
                <s-table-cell>
                  {region.name} ({region.code.toUpperCase()})
                </s-table-cell>
                <s-table-cell>{region.shop || "Not configured"}</s-table-cell>
                <s-table-cell>
                  {region.active ? "Active" : "Inactive"}
                </s-table-cell>
                <s-table-cell>{region.installed ? "Yes" : "No"}</s-table-cell>
              </s-table-row>
            ))}
          </s-table-body>
        </s-table>
        <s-paragraph>
          To change a local destination, update its domain in stores.local.json
          and restart the app. Install the app in each destination store before
          publishing.
        </s-paragraph>
      </s-section>
    </s-page>
  );
}

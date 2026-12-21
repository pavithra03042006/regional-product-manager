import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticate } from "../shopify.server";
import { masterShop } from "../utils/stores.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  return {
    // eslint-disable-next-line no-undef
    apiKey: process.env.SHOPIFY_API_KEY || "",
    isMaster: session.shop === masterShop(),
  };
};

export default function App() {
  const { apiKey, isMaster } = useLoaderData();

  return (
    <AppProvider embedded apiKey={apiKey}>
      {isMaster && (
        <s-app-nav>
          <s-link href="/app">Dashboard</s-link>
          <s-link href="/app/products">Products</s-link>
          <s-link href="/app/editor">Product Editor</s-link>
          <s-link href="/app/sync-activity">Sync Activity</s-link>
          <s-link href="/app/sync-history">Sync History</s-link>
          <s-link href="/app/regions">Regions</s-link>
        </s-app-nav>
      )}
      <Outlet />
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};

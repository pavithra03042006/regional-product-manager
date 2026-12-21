import assert from "node:assert/strict";
import test from "node:test";
import { matchRoutes } from "react-router";
import routes from "../app/routes.js";

test("existing URLs resolve to their original modules and embedded layout", () => {
  const endpoints = {
    "/": "_index/route",
    "/app": "app._index",
    "/app/products": "app.products",
    "/app/editor": "app.editor",
    "/app/sync-activity": "app.sync-activity",
    "/app/sync-history": "app.sync-history",
    "/app/regions": "app.regions",
    "/app/additional": "app.additional",
    "/app/api/regions": "app.api.regions",
    "/auth/login": "auth.login/route",
    "/auth/callback": "auth.$",
    "/webhooks/app/uninstalled": "webhooks.app.uninstalled",
    "/webhooks/app/scopes_update": "webhooks.app.scopes_update",
    "/webhooks/products/update": "webhooks.products.update",
  };
  for (const [url, module] of Object.entries(endpoints)) {
    const matches = matchRoutes(routes, url);
    const expected = url.startsWith("/app") ? ["routes/app.jsx"] : [];
    expected.push(`routes/${module}.jsx`);
    assert.deepEqual(
      matches?.map(({ route }) => route.file),
      expected,
      url,
    );
  }
  assert.equal(matchRoutes(routes, "/unknown"), null);
});

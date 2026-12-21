import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import { createServer } from "vite";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createStaticHandler,
  createStaticRouter,
  StaticRouterProvider,
} from "react-router";

const productId = "gid://shopify/Product/101";
const fields = {
  title: "Boots",
  description: "<p>Blue boots</p>",
  seoTitle: "",
  seoDescription: "",
};
let vite,
  editor,
  dashboard,
  webhook,
  regional,
  queries = 0;
const calls = [];
const session = { shop: "master.myshopify.com" };
const admin = {
  async graphql(query, { variables }) {
    queries++;
    if (query.includes("mutation SetRegional")) {
      const item = variables.metafields[0];
      assert.equal(item.compareDigest, regional?.compareDigest ?? null);
      regional = { value: item.value, compareDigest: "saved" };
      return Response.json({
        data: { metafieldsSet: { metafields: [{ id: "m" }], userErrors: [] } },
      });
    }
    if (query.includes("query RegionalMeta"))
      return Response.json({ data: { product: { uk: regional } } });
    return Response.json({
      data: { product: { id: productId, title: "Boots", regional } },
    });
  },
};
const db = {
  productDraft: { findUnique: async () => null, upsert() {}, deleteMany() {} },
  region: { upsert: async () => ({}) },
  session: { findFirst: async () => null },
  syncJob: {
    createMany: async ({ data }) => {
      calls.push(...data);
    },
    groupBy: async () => [{ status: "FAILED", _count: { _all: 1 } }],
    findMany: async () => [
      {
        id: 5,
        masterProductId: productId,
        regionCode: "uk",
        version: 1,
        status: "FAILED",
        errorMessage: "Product mapping missing or invalid",
      },
    ],
  },
};
before(async () => {
  process.env.MASTER_SHOP_DOMAIN = session.shop;
  process.env.SYNC_WORKER_IN_WEB = "false";
  globalThis.rpmRouteFixtures = {
    db,
    authenticate: {
      admin: async () => ({ admin, session }),
      webhook: async () => ({
        admin,
        shop: session.shop,
        payload: { admin_graphql_api_id: productId },
      }),
    },
  };
  vite = await createServer({
    configFile: false,
    appType: "custom",
    server: { middlewareMode: true, hmr: false },
    esbuild: { jsx: "automatic" },
    plugins: [
      {
        name: "route-test-adapters",
        enforce: "pre",
        resolveId(id) {
          if (/\/shopify\.server(?:\.js)?$/.test(id)) return "\0test-auth";
          if (/\/db\.server(?:\.js)?$/.test(id)) return "\0test-db";
        },
        load(id) {
          if (id === "\0test-auth")
            return "export const authenticate = globalThis.rpmRouteFixtures.authenticate";
          if (id === "\0test-db")
            return "export default globalThis.rpmRouteFixtures.db";
        },
      },
    ],
  });
  [editor, dashboard, webhook] = await Promise.all(
    ["app.editor", "app._index", "webhooks.products.update"].map((n) =>
      vite.ssrLoadModule("/app/routes/" + n + ".jsx"),
    ),
  );
});
after(async () => {
  await vite?.close();
  delete globalThis.rpmRouteFixtures;
});

async function render(route, url) {
  const routes = [
    { path: "*", Component: route.default, loader: route.loader },
  ];
  const { query, dataRoutes } = createStaticHandler(routes);
  const ctx = await query(new Request(url));
  assert.equal(ctx.statusCode, 200);
  return renderToStaticMarkup(
    React.createElement(StaticRouterProvider, {
      router: createStaticRouter(dataRoutes, ctx),
      context: ctx,
      hydrate: false,
    }),
  );
}
const editorUrl =
  "https://app.example/app/editor?productId=" +
  encodeURIComponent(productId) +
  "&region=uk";

function submit(intent, values = {}) {
  const body = new URLSearchParams({
    productId,
    region: "us",
    intent,
    ...values,
  });
  return editor.action({
    request: new Request(editorUrl, { method: "POST", body }),
  });
}

test("incomplete drafts can be saved and discarded without publishing", async (t) => {
  const before = queries;
  const key = { masterProductId: productId, regionCode: "eu" };
  const saved = t.mock.method(db.productDraft, "upsert");
  const removed = t.mock.method(db.productDraft, "deleteMany");
  const draft = { region: "eu", title: " Boots ", description: "" };
  assert.equal((await submit("save", draft)).ok, true);
  const [{ create, update, where }] = saved.mock.calls[0].arguments;
  assert.deepEqual(where, { masterProductId_regionCode: key });
  assert.equal(update.data.title, "Boots");
  assert.deepEqual(create, {
    ...key,
    data: update.data,
    createdBy: session.shop,
  });
  const invalid = await submit("publish", draft);
  assert.equal(invalid.status, 400);
  assert.ok((await invalid.json()).errors.description);
  assert.equal((await submit("discard", { region: "eu" })).ok, true);
  assert.deepEqual(removed.mock.calls[0].arguments, [{ where: key }]);
  assert.equal(queries, before);
});

test("master publish clears only the draft the editor opened", async (t) => {
  const updatedAt = new Date("2026-01-01T00:00:00Z");
  const row = { id: 8, updatedAt, data: { title: "Winter boots" } };
  t.mock.method(db.productDraft, "findUnique", async () => row);
  const removed = t.mock.method(db.productDraft, "deleteMany");
  t.mock.method(admin, "graphql", async (query, { variables }) => {
    assert.match(query, /mutation ProductUpdate/);
    assert.deepEqual(variables.product, {
      id: productId,
      title: "Boots",
      descriptionHtml: fields.description,
      seo: { title: null, description: null },
    });
    return Response.json({
      data: { productUpdate: { product: { id: productId } } },
    });
  });
  const draft = {
    ...fields,
    draftId: "8",
    draftUpdatedAt: updatedAt.toISOString(),
  };
  assert.equal((await submit("publish", { ...draft, draftId: "7" })).ok, true);
  const stale = { ...draft, draftUpdatedAt: new Date(0).toISOString() };
  assert.equal((await submit("publish", stale)).ok, true);
  assert.equal(removed.mock.callCount(), 0);
  assert.equal((await submit("publish", draft)).ok, true);
  assert.deepEqual(removed.mock.calls[0].arguments[0].where, {
    masterProductId: productId,
    regionCode: "us",
    id: 8,
    updatedAt,
  });
});

function publish(digest) {
  return submit("publish", { region: "uk", baseDigest: digest, ...fields });
}
test("editor action, loader and signed webhook use the same published version", async () => {
  const empty = await render(editor, editorUrl);
  assert.match(empty, /Nothing published for this region/);
  const result = await publish("");
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].version, 1);
  assert.match(await render(editor, editorUrl), /Published version: 1/);
  assert.equal((await publish("")).status, 409);
  assert.equal(calls.length, 1);
  const args = {
    request: new Request("https://app.example/webhooks/products/update", {
      method: "POST",
    }),
  };
  assert.equal((await webhook.action(args)).status, 200);
  assert.equal(calls[1].version, 1);
  const before = queries;
  session.shop = "regional.myshopify.com";
  try {
    assert.equal((await webhook.action(args)).status, 200);
    await assert.rejects(
      editor.loader({ request: new Request(editorUrl) }),
      (e) => e.status === 403,
    );
    assert.equal(queries, before);
    assert.doesNotMatch(
      await render(dashboard, "https://app.example/app"),
      /Product mapping missing/,
    );
  } finally {
    session.shop = process.env.MASTER_SHOP_DOMAIN;
  }
});
test("master dashboard renders failed jobs with a link back to the product", async () => {
  const html = await render(dashboard, "https://app.example/app");
  assert.match(html, /Failed 1/);
  assert.match(html, /Product mapping missing or invalid/);
  assert.match(
    html,
    /href="\/app\/editor\?productId=gid%3A%2F%2Fshopify%2FProduct%2F101&amp;region=uk"/,
  );
});

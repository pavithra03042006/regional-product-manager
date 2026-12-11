import test from "node:test";
import assert from "node:assert/strict";
import {
  regionalContent,
  publishRegional,
} from "../app/utils/regional.server.js";
import {
  masterShop,
  verifyMaster,
  isDestination,
} from "../app/utils/stores.server.js";
import { regionsApi } from "../app/utils/regions.server.js";

const env = {
  MASTER_SHOP_DOMAIN: "master.myshopify.com",
  UK_SHOP_DOMAIN: "britain.myshopify.com",
};
const fields = {
  title: "Boots",
  description: "<b>Blue</b>",
  seoTitle: "",
  seoDescription: "",
};

test("regional metadata reads the saved version, timestamp and write digest", () => {
  const field = {
    value: JSON.stringify({
      ...fields,
      version: 2,
      updatedAt: "2026-12-08T00:00:00Z",
    }),
    compareDigest: "hash2",
  };
  assert.deepEqual(regionalContent(field), {
    ...JSON.parse(field.value),
    digest: "hash2",
  });
  assert.throws(() => regionalContent({ value: "{}", compareDigest: "hash" }));
});

for (const existing of [false, true])
  test(`two publishes with the same editor baseline have one winner (existing=${existing})`, async () => {
    let stored = existing
      ? {
          value: JSON.stringify({ ...fields, version: 3 }),
          compareDigest: "old",
        }
      : null;
    const current = regionalContent(stored);
    const admin = {
      async graphql(query, { variables }) {
        const [input] = variables.metafields;
        assert.match(query, /userErrors\s*\{\s*code/);
        assert.equal(input.compareDigest, current.digest);
        const ok = input.compareDigest === (stored?.compareDigest ?? null);
        if (ok) stored = { value: input.value, compareDigest: "fresh" };
        return Response.json({
          data: {
            metafieldsSet: ok
              ? { metafields: [{ id: "m" }], userErrors: [] }
              : { metafields: null, userErrors: [{ code: "STALE_OBJECT" }] },
          },
        });
      },
    };
    const send = () =>
      publishRegional(
        admin,
        "gid://shopify/Product/1",
        "uk",
        current,
        fields,
        null,
      );
    const outcomes = await Promise.all([send(), send()]);
    assert.deepEqual(outcomes.map((x) => x.status ?? 200).sort(), [200, 409]);
    assert.equal(JSON.parse(stored.value).version, existing ? 4 : 1);
  });

test("missing configuration and non-master sessions fail closed", () => {
  assert.throws(
    () => masterShop({}),
    (e) => e.status === 503,
  );
  assert.throws(
    () => verifyMaster(env.UK_SHOP_DOMAIN, env),
    (e) => e.status === 403,
  );
  verifyMaster(env.MASTER_SHOP_DOMAIN, env);
  assert.equal(isDestination("uk", "elsewhere.myshopify.com", env), false);
});

test("store domains tolerate common .env formatting", () => {
  for (const value of [
    " master.myshopify.com ",
    '"master.myshopify.com"',
    "MASTER.myshopify.com",
    "https://master.myshopify.com/",
    "https://master.myshopify.com/admin",
  ])
    assert.equal(masterShop({ MASTER_SHOP_DOMAIN: value }), "master.myshopify.com");
  const loose = {
    MASTER_SHOP_DOMAIN: "https://Master.myshopify.com/",
    UK_SHOP_DOMAIN: " britain.myshopify.com ",
  };
  verifyMaster("master.myshopify.com", loose);
  assert.equal(isDestination("uk", "britain.myshopify.com", loose), true);
  assert.throws(
    () => masterShop({ MASTER_SHOP_DOMAIN: "your-master-store.com" }),
    (e) => e.status === 503,
  );
});

function post(data, type = "application/json") {
  return {
    request: new Request("https://app.example/app/api/regions", {
      method: "POST",
      headers: { "content-type": type },
      body: JSON.stringify(data),
    }),
  };
}
test("both region handlers authenticate before reading data", async () => {
  const handlers = regionsApi(
    async () => {
      throw new Response(null, { status: 401 });
    },
    null,
    env,
  );
  for (const method of ["action", "loader"])
    await assert.rejects(handlers[method](post({})), (e) => e.status === 401);
});
test("region creation validates method, media type, input and approved store", async () => {
  const { action } = regionsApi(async () => {}, null, env);
  assert.equal(
    (await action({ request: new Request("https://app.example") })).status,
    405,
  );
  assert.equal((await action(post({}, "text/plain"))).status, 415);
  assert.equal((await action(post({ code: "ca" }))).status, 400);
  assert.equal(
    (
      await action(
        post({
          code: "uk",
          name: "UK",
          shop_domain: "elsewhere.myshopify.com",
        }),
      )
    ).status,
    403,
  );
});

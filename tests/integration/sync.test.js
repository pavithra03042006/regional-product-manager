import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import pg from "pg";
import { PrismaClient } from "@prisma/client";
import { draftReference, enqueue } from "../../app/utils/regional.server.js";
import { regionsApi } from "../../app/utils/regions.server.js";
import { processNext } from "../../app/utils/sync.server.js";
import { ensureRegions } from "../../app/utils/setup.server.js";

if (!process.env.TEST_DATABASE_URL)
  throw new Error("Set TEST_DATABASE_URL to a PostgreSQL test database");
const schema = "rpm_test_" + randomUUID().replaceAll("-", "");
const url = new URL(process.env.TEST_DATABASE_URL);
url.searchParams.set("schema", schema);
const db = new PrismaClient({ datasourceUrl: url.toString() });
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
const env = {
  MASTER_SHOP_DOMAIN: "us.myshopify.com",
  UK_SHOP_DOMAIN: "uk.myshopify.com",
};
const master = "gid://shopify/Product/1",
  target = "gid://shopify/Product/2";
const fields = {
  title: "UK boots",
  description: "<p>Boots</p>",
  seoTitle: "",
  seoDescription: "",
};
let meta,
  masterHandle,
  uninstalled = false,
  destinationCalls = 0,
  reject = false;
const adminFor = async (shop) => {
  if (uninstalled && shop === env.UK_SHOP_DOMAIN)
    throw new Error("Could not find a session for shop");
  return {
    async graphql(doc, { variables }) {
      if (shop === env.MASTER_SHOP_DOMAIN) {
        assert.equal(variables.id, master);
        if (doc.includes("MasterHandle"))
          return Response.json({ data: { product: { handle: masterHandle } } });
        return Response.json({
          data: { product: { metafield: { value: JSON.stringify(meta) } } },
        });
      }
      assert.equal(shop, env.UK_SHOP_DOMAIN);
      if (doc.includes("TargetByHandle"))
        return Response.json({
          data: {
            productByIdentifier:
              variables.handle === "blue-boots" ? { id: target } : null,
          },
        });
      assert.equal(variables.product.id, target);
      assert.equal(variables.product.descriptionHtml, fields.description);
      destinationCalls++;
      return Response.json({
        data: {
          productUpdate: reject
            ? { userErrors: [{ message: "rejected" }] }
            : { product: { id: target }, userErrors: [] },
        },
      });
    },
  };
};
const next = () => processNext(db, "uk", adminFor, env);
before(async () => {
  const cli = path.join(
    path.dirname(createRequire(import.meta.url).resolve("prisma/package.json")),
    "build",
    "index.js",
  );
  execFileSync(process.execPath, [cli, "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url.toString() },
  });
});
after(async () => {
  await db.$disconnect();
  await pool.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
  await pool.end();
});
test("registered region, duplicate events, concurrent claims, retries and versioned draft cleanup", async () => {
  const handlers = regionsApi(async () => {}, db, env);
  const args = () => ({
    request: new Request("https://app.test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: "uk",
        name: "UK",
        shop_domain: env.UK_SHOP_DOMAIN,
      }),
    }),
  });
  assert.equal((await handlers.action(args())).status, 201);
  assert.equal((await handlers.action(args())).status, 409);
  assert.equal((await handlers.loader(args()))[0].status, "active");
  await db.productMapping.create({
    data: {
      masterProductId: master,
      regionCode: "uk",
      targetProductId: target,
    },
  });
  const draftData = { masterProductId: master, regionCode: "uk", data: fields };
  const draft = await db.productDraft.create({ data: draftData });
  meta = { ...fields, version: 1, draftRef: draftReference(draft) };
  await Promise.all([
    enqueue(db, master, "uk", 1),
    enqueue(db, master, "uk", 1),
  ]);
  assert.equal(await db.syncJob.count(), 1);
  await db.productDraft.update({
    where: { id: draft.id },
    data: {
      data: { ...fields, title: "New edit" },
      updatedAt: new Date(draft.updatedAt.getTime() + 1000),
    },
  });
  await Promise.all([next(), next()]);
  assert.equal(destinationCalls, 1);
  assert.equal((await db.syncJob.findFirst()).status, "SUCCESS");
  const newer = await db.productDraft.findUniqueOrThrow({
    where: { id: draft.id },
  });
  assert.equal(newer.data.title, "New edit");
  // A legacy queued job reads the current version and schedules its replacement.
  meta = { ...fields, version: 3, draftRef: draftReference(newer) };
  await enqueue(db, master, "uk", 2);
  await next();
  assert.equal(
    (await db.syncJob.findFirst({ where: { version: 2 } })).status,
    "SUPERSEDED",
  );
  reject = true;
  await next();
  const job3 = await db.syncJob.findFirst({ where: { version: 3 } });
  assert.equal(job3.status, "RETRYING");
  assert.equal(await next(), false);
  assert.equal(await db.productDraft.count(), 1);
  reject = false;
  await db.syncJob.update({
    where: { id: job3.id },
    data: { nextAttemptAt: new Date(0) },
  });
  await next();
  assert.equal(await db.productDraft.count(), 0);
  assert.equal(
    (await db.syncJob.findUnique({ where: { id: job3.id } })).targetProductId,
    target,
  );
  // Missing mappings eventually fail and can never write to another product.
  await db.productMapping.deleteMany();
  meta = { ...fields, version: 4 };
  await enqueue(db, master, "uk", 4);
  const beforeCalls = destinationCalls;
  for (let i = 1; i <= 3; i++) {
    await db.syncJob.updateMany({
      where: { version: 4 },
      data: { nextAttemptAt: new Date(0) },
    });
    assert.equal(await next(), true);
    const attempt = await db.syncJob.findFirst({ where: { version: 4 } });
    assert.equal(attempt.retryCount, i);
    assert.equal(attempt.status, i < 3 ? "RETRYING" : "FAILED");
  }
  const failed = await db.syncJob.findFirst({ where: { version: 4 } });
  assert.equal(failed.status, "FAILED");
  assert.equal(failed.retryCount, 3);
  assert.equal(failed.targetShop, env.UK_SHOP_DOMAIN);
  assert.equal(await next(), false);
  assert.equal(destinationCalls, beforeCalls);
});

test("regional products map by handle and setup problems explain themselves", async () => {
  const run = async (version) => {
    meta = { ...fields, version };
    await enqueue(db, master, "uk", version);
    await next();
    return db.syncJob.findFirst({ where: { version } });
  };
  // Same handle in the regional store: mapped automatically, then synced.
  await db.productMapping.deleteMany();
  masterHandle = "blue-boots";
  const mapped = await run(6);
  assert.equal(mapped.status, "SUCCESS");
  assert.equal(mapped.targetProductId, target);
  assert.equal((await db.productMapping.findFirst()).targetProductId, target);
  // No product with that handle: a clear, retryable message.
  await db.productMapping.deleteMany();
  masterHandle = "unknown";
  const missing = await run(7);
  assert.equal(missing.status, "RETRYING");
  assert.match(missing.errorMessage, /No product with handle "unknown"/);
  // Regional store never installed the app.
  uninstalled = true;
  const notInstalled = await run(8);
  assert.match(notInstalled.errorMessage, /has not installed the app/);
  uninstalled = false;
});

test("opening setup preserves a disabled destination", async () => {
  await db.region.update({
    where: { code: "uk" },
    data: { status: "inactive" },
  });
  await ensureRegions(db, env);
  const region = await db.region.findUnique({ where: { code: "uk" } });
  assert.equal(region.status, "inactive");
});

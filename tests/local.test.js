import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  configureStores,
  needsLocalDatabase,
} from "../scripts/local-settings.js";

test("only empty and original template URLs use automatic PostgreSQL", () => {
  assert.equal(needsLocalDatabase(), true);
  assert.equal(needsLocalDatabase(""), true);
  assert.equal(
    needsLocalDatabase(
      "postgresql://USER:PASSWORD@localhost:5432/regional_product_manager",
    ),
    true,
  );
  assert.equal(
    needsLocalDatabase("postgresql://rpm:rpm@localhost:5432/regional_dev"),
    false,
  );
  assert.equal(needsLocalDatabase("bad-url"), false);
});

test("first run accepts Shopify admin links, reprompts on mistakes and remembers domains", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "regional stores "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "stores.local.json");
  const inputs = [
    "",
    "wrong.example",
    "https://admin.shopify.com/store/blue-shop/products",
    "blue-shop.myshopify.com",
    "https://UK-shop.myshopify.com/admin",
    "uk-shop.myshopify.com",
    "",
    "",
  ];
  const ask = async () => {
    assert.ok(inputs.length);
    return inputs.shift();
  };
  const settings = await configureStores({}, file, ask);
  assert.deepEqual(settings, {
    MASTER_SHOP_DOMAIN: "blue-shop.myshopify.com",
    UK_SHOP_DOMAIN: "uk-shop.myshopify.com",
    EU_SHOP_DOMAIN: "",
    AU_SHOP_DOMAIN: "",
  });
  assert.equal(inputs.length, 0);
  assert.deepEqual(await configureStores({}, file), settings);
  const custom = await configureStores(
    { MASTER_SHOP_DOMAIN: "other.myshopify.com" },
    file,
  );
  assert.equal(custom.MASTER_SHOP_DOMAIN, "other.myshopify.com");
  assert.equal(custom.UK_SHOP_DOMAIN, "");
});

test("incomplete or conflicting noninteractive settings fail before any store is contacted", async () => {
  await assert.rejects(
    configureStores({}, "missing.json"),
    /MASTER_SHOP_DOMAIN/,
  );
  await assert.rejects(
    configureStores(
      {
        MASTER_SHOP_DOMAIN: "valid.myshopify.com",
        UK_SHOP_DOMAIN: "valid.myshopify.com",
      },
      "missing.json",
    ),
    /UK_SHOP_DOMAIN/,
  );
});

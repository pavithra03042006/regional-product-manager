import assert from "node:assert/strict";
import { test } from "node:test";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { startDatabase } from "../../scripts/local-db.js";

async function query(db, sql) {
  const client = new pg.Client({
    connectionString: db.url,
    connectionTimeoutMillis: 3000,
  });
  try {
    await client.connect();
    return (await client.query(sql)).rows;
  } finally {
    await client.end();
  }
}

test("reopening the same store keeps its data and never shuts down the first server", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rpm store "));
  const pid = join(dir, "data", "postmaster.pid");
  t.after(() => {
    if (!existsSync(pid)) rmSync(dir, { recursive: true, maxRetries: 3 });
  });
  const owner = await startDatabase(dir);
  const read = "SELECT title FROM saved_draft";
  const expected = [{ title: "Boots" }];
  try {
    await query(owner, "CREATE TABLE saved_draft (title text)");
    await query(owner, "INSERT INTO saved_draft VALUES ('Boots')");
    const second = await startDatabase(dir);
    try {
      assert.deepEqual(await query(second, read), expected);
    } finally {
      second.stop();
    }
    assert.deepEqual(await query(owner, read), expected);
  } finally {
    owner.stop();
  }
  assert.equal(existsSync(pid), false);
  const restarted = await startDatabase(dir);
  try {
    assert.deepEqual(await query(restarted, read), expected);
  } finally {
    restarted.stop();
  }
});

test("copied server metadata cannot redirect a store to another database", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rpm identity "));
  const original = join(dir, "one");
  const other = join(dir, "two");
  t.after(() => {
    if (!existsSync(join(original, "data", "postmaster.pid")))
      rmSync(dir, { recursive: true, maxRetries: 3 });
  });
  const owner = await startDatabase(original);
  try {
    mkdirSync(join(other, "data"), { recursive: true });
    for (const file of ["password", "data/PG_VERSION", "data/postmaster.opts"])
      copyFileSync(join(original, file), join(other, file));
    const lines = readFileSync(
      join(original, "data", "postmaster.pid"),
      "utf8",
    ).split("\n");
    lines[1] = join(other, "data");
    writeFileSync(join(other, "data", "postmaster.pid"), lines.join("\n"));
    await assert.rejects(startDatabase(other), /verify|different database/i);
    assert.deepEqual(await query(owner, "SELECT 1 AS ok"), [{ ok: 1 }]);
  } finally {
    owner.stop();
  }
});

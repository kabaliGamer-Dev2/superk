// G-05/G-06: settings, schema version, history and stale-job helpers.
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../../extension/lib/download-core.js");
const schema = require("../../extension/lib/storage-schema.js");

test("settings defaults, clamping and invalid-value fallback", () => {
  assert.deepEqual(core.normalizeSettings(null), core.SETTINGS_DEFAULTS);
  assert.deepEqual(core.normalizeSettings({ concurrency: 99, dispatchGapMs: -8, dockEnabled: "no" }), {
    schema: 1, dockEnabled: true, concurrency: 8, dispatchGapMs: 0, skipDownloaded: false
  });
  assert.equal(core.normalizeSettings({ concurrency: 1 }).concurrency, 2);
  assert.equal(core.normalizeSettings({ dispatchGapMs: 999 }).dispatchGapMs, 300);
  assert.equal(core.normalizeSettings({ skipDownloaded: true }).skipDownloaded, true);
  assert.deepEqual(schema.applySettingsPatch({ concurrency: 6 }, { concurrency: 3 }).concurrency, 3);
});

test("schema migration is stepwise-compatible and flags newer schemas", () => {
  const fresh = core.migrateSchema(null);
  assert.equal(fresh.schema, 1);
  assert.equal(fresh.changed, true);
  const current = core.migrateSchema({ schema: 1, unrelated: "keep" });
  assert.equal(current.schema, 1);
  assert.equal(current.changed, false);
  assert.equal(current.value.unrelated, "keep");
  assert.deepEqual(core.migrateSchema({ schema: 99 }).warnings, ["newer-schema"]);
});

test("history uses origin+pathname, evicts oldest and is safe for prototype keys", () => {
  let h = Object.create(null);
  for (let i = 0; i < 5; i++) {
    h = schema.addHistoryEntry(h, { url: `https://example.test/path/${i}.pdf?token=secret${i}`, title: "t" + i, topic: "topic", subject: "subject" }, 1000 + i);
  }
  assert.equal(Object.keys(h).includes("https://example.test/path/0.pdf"), true);
  assert.equal(Object.keys(h).some((k) => k.includes("token")), false);
  const pruned = core.pruneHistory(h, 3);
  assert.deepEqual(Object.keys(pruned).sort(), [
    "https://example.test/path/2.pdf", "https://example.test/path/3.pdf", "https://example.test/path/4.pdf"
  ]);
  assert.equal(schema.hasHistory(h, "https://example.test/path/4.pdf?freshquery=1"), true);
  assert.equal(schema.addHistoryEntry(Object.create(null), { url: "https://example.test/__proto__", title: "x" }, 1)["https://example.test/__proto__"] !== undefined, true);
});

test("job phase helpers identify active and stale jobs without relying on memory", () => {
  const now = 1000000;
  assert.equal(schema.isActiveJob({ phase: "fetch", updatedAt: now }), true);
  assert.equal(schema.isActiveJob({ phase: "done", updatedAt: now }), false);
  assert.equal(schema.isStaleJob({ phase: "fetch", updatedAt: now - 31000 }, now), true);
  assert.equal(schema.isStaleJob({ phase: "fetch", updatedAt: now - 29000 }, now), false);
  assert.equal(schema.isStaleJob({ phase: "done", updatedAt: 0 }, now), false);
});

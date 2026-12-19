// S4: concurrency, exact-once work and failure isolation.
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../../extension/lib/download-core.js");

test("runPool never exceeds the concurrency limit and processes every item once", async () => {
  const items = Array.from({ length: 29 }, (_, i) => i);
  const seen = new Set();
  let active = 0;
  let peak = 0;
  const out = await core.runPool(items, 4, async (n) => {
    seen.add(n);
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 4));
    active--;
    return n * 2;
  });
  assert.equal(peak, 4);
  assert.equal(seen.size, items.length);
  assert.deepEqual(out.results, items.map((n) => n * 2));
  assert.equal(out.errors.filter(Boolean).length, 0);
});

test("runPool isolates a rejected item and still visits every other item", async () => {
  const visited = [];
  const out = await core.runPool([0, 1, 2, 3], 2, async (n) => {
    visited.push(n);
    if (n === 1) throw new Error("boom");
    return n;
  });
  assert.deepEqual(visited.sort(), [0, 1, 2, 3]);
  assert.equal(out.errors[1].message, "boom");
  assert.deepEqual(out.results.filter((x) => x !== undefined).sort(), [0, 2, 3]);
});

test("runPool stops scheduling new work after abort but lets in-flight work settle", async () => {
  const ctl = new AbortController();
  const started = [];
  const pending = core.runPool([0, 1, 2, 3, 4], 2, async (n) => {
    started.push(n);
    if (n === 0) setTimeout(() => ctl.abort(), 5);
    await new Promise((r) => setTimeout(r, 10));
    return n;
  }, ctl.signal);
  await pending;
  assert.deepEqual(started, [0, 1]);
});

test("planZipEntries preserves input order and reserves names before fetching", () => {
  const plan = core.planZipEntries([
    { topic: "T", display: "same", url: "u1" },
    { topic: "T", display: "same", url: "u2" },
    { topic: "T", display: "other", url: "u3" }
  ]);
  assert.deepEqual(plan.map((p) => p.index), [0, 1, 2]);
  assert.deepEqual(plan.map((p) => p.zipPath), ["T/same.pdf", "T/same 2.pdf", "T/other.pdf"]);
});

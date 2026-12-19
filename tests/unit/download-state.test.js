// S6/S7/G-03: completion is tracked via downloads, queued is not success,
// failures are recorded, skip-history respects explicit single files, cancel works.
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../../extension/lib/download-core.js");
const schema = require("../../extension/lib/storage-schema.js");
const { createHarness } = require("../helpers/background-harness.js");

const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));
async function waitFor(fn, ms) {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > (ms || 2000)) throw new Error("waitFor timeout");
    await tick(5);
  }
}
const item = (n) => ({ subject: "S", topic: "T", display: "F" + n, title: "F" + n, url: "https://x/" + n });

test("individual downloads complete through real download state and respect the 0 ms default gap", async () => {
  const h = createHarness();
  await tick(5);
  const t0 = Date.now();
  const r = await h.send({ type: "PU_DOWNLOAD_MANY", source: "popup", items: [item(1), item(2), item(3)] });
  const elapsed = Date.now() - t0;
  assert.equal(r.ok, true);
  assert.equal(r.completed, 3);
  assert.equal(r.failed, 0);
  assert.equal(h.downloads.length, 3);
  assert.ok(elapsed < 300, "old 350 ms per-item sleep should be gone, elapsed=" + elapsed);
  assert.equal(h.storage.data.pu_job.phase, "done");
  assert.equal(h.storage.data.pu_job.ok, 3);
  assert.equal(h.storage.data.pu_job.done, 3);
  assert.equal(h.storage.data.pu_job_items.failedCount, 0);
});

test("a download is not complete while Chrome reports in_progress; onChanged complete finalises it", async () => {
  const h = createHarness({ downloadState: () => "in_progress" });
  await tick(5);
  const p = h.send({ type: "PU_DOWNLOAD_MANY", source: "popup", items: [item(1)] });
  await waitFor(() => h.downloads.length === 1);
  await tick(10);
  assert.equal(h.storage.data.pu_job.phase, "save");
  assert.equal(h.storage.data.pu_job.completed, 0);
  const id = h.downloads[0].id;
  h.emitDownloadDelta(id, { state: { current: "complete" } });
  const r = await p;
  assert.equal(r.ok, true);
  assert.equal(r.completed, 1);
  assert.equal(h.storage.data.pu_job.phase, "done");
});

test("interrupted file is recorded as failed and exposed for Retry failed", async () => {
  const h = createHarness({ downloadState: (index) => index === 1 ? "interrupted" : "complete" });
  await tick(5);
  const r = await h.send({ type: "PU_DOWNLOAD_MANY", source: "popup", items: [item(1), item(2)] });
  assert.equal(r.ok, true);
  assert.equal(r.completed, 1);
  assert.equal(r.failed, 1);
  const items = h.storage.data.pu_job_items;
  assert.equal(items.failedCount, 1);
  assert.equal(items.kind, "many");
  assert.equal(items.items.length, 1);
  assert.equal(items.items[0].url, "https://x/2");
  assert.ok(items.items[0].item);
  assert.ok(items.items[0].error);
});

test("all downloads interrupted returns all-failed/reason error", async () => {
  const h = createHarness({ downloadState: () => "interrupted" });
  await tick(5);
  const r = await h.send({ type: "PU_DOWNLOAD_MANY", source: "popup", items: [item(1)] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, "all-failed");
  assert.equal(h.storage.data.pu_job.phase, "error");
  assert.equal(h.storage.data.pu_job.reason, "all-failed");
});

test("cancel stops a queued many job and returns cancelled", async () => {
  const h = createHarness({ downloadState: () => "in_progress" });
  await tick(5);
  const p = h.send({ type: "PU_DOWNLOAD_MANY", source: "popup", items: [item(1), item(2)] });
  await waitFor(() => h.downloads.length >= 1);
  const c = await h.send({ type: "PU_CANCEL_JOB" });
  assert.equal(c.ok, true);
  const r = await p;
  assert.equal(r.ok, false);
  assert.equal(r.reason, "cancelled");
  assert.equal(r.cancelled, true);
  assert.equal(h.storage.data.pu_job.phase, "cancelled");
});

test("bulk skipDownloaded filters history; explicit single download is never skipped", async () => {
  const history = { "https://x/1": { name: "F1", subject: "S", topic: "T", at: Date.now() } };
  const settings = { schema: 1, dockEnabled: true, concurrency: 6, dispatchGapMs: 0, skipDownloaded: true };
  const h = createHarness({ initialStorage: { pu_history: history, pu_settings: settings } });
  await tick(5);
  const zip = await h.send({ type: "PU_DOWNLOAD_ZIP", source: "popup", subject: "S", items: [item(1), item(2)] });
  assert.equal(zip.ok, true);
  assert.equal(zip.zipped, 1);
  assert.equal(zip.skipped, 1);
  const starts = h.sent.filter((m) => m.type === "PU_ZIP_START");
  assert.equal(starts[starts.length - 1].items.length, 1);
  assert.equal(starts[starts.length - 1].items[0].url, "https://x/2");

  const before = h.downloads.length;
  const single = await h.send({ type: "PU_DOWNLOAD_MANY", source: "popup", items: [item(1)] });
  assert.equal(single.ok, true);
  assert.equal(single.completed, 1);
  assert.equal(h.downloads.length, before + 1);
  // history key is origin+pathname, so signed query changes still match.
  assert.equal(schema.hasHistory(history, "https://x/1?signature=rotated"), true);
  assert.equal(core.historyKey("https://x/1?signature=rotated"), "https://x/1");
});

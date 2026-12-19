// S1/S2/G-05: single job controller, persisted state, busy lock, cancel and
// restart reconciliation. Uses the Chrome harness (no real browser needed).
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("../helpers/background-harness.js");

const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));
function waitFor(fn, ms) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const iv = setInterval(() => {
      let v;
      try { v = fn(); } catch (e) { clearInterval(iv); reject(e); return; }
      if (v) { clearInterval(iv); resolve(v); }
      else if (Date.now() - start > (ms || 2000)) { clearInterval(iv); reject(new Error("waitFor timeout")); }
    }, 5);
  });
}

const item = (n) => ({ subject: "S", topic: "T", display: "F" + n, title: "F" + n, url: "https://x/" + n });

test("ZIP job: phases persist, the final job is done, history is updated and offscreen closes", async () => {
  const h = createHarness();
  await tick(5);
  const r = await h.send({ type: "PU_DOWNLOAD_ZIP", source: "popup", subject: "S", items: [item(1), item(2)] });
  assert.equal(r.ok, true);
  assert.equal(r.zipped, 2);
  assert.equal(r.failed, 0);
  const job = h.storage.data.pu_job;
  assert.equal(job.phase, "done");
  assert.equal(job.kind, "zip");
  assert.equal(job.ok, 2);
  assert.equal(job.downloadId, r.downloadId);
  assert.equal(job.zipName, "Parul/S.zip");
  assert.ok(job.updatedAt >= job.startedAt);
  assert.equal(h.storage.data.pu_job_items.failedCount, 0);
  assert.ok(h.storage.data.pu_history["https://x/1"]);
  assert.ok(h.storage.data.pu_history["https://x/2"]);
  assert.equal(h.isOffscreenOpen(), false);
});

test("only one job runs at a time; a second request gets busy and no second offscreen start", async () => {
  let started = null;
  const startedP = new Promise((resolve) => { started = resolve; });
  const h = createHarness({
    autoZip: false,
    onZipStart(msg) { started(msg); }
  });
  await tick(5);
  const firstP = h.send({ type: "PU_DOWNLOAD_ZIP", source: "popup", subject: "S", items: [item(1)] });
  const msg = await startedP;
  const r2 = await h.send({ type: "PU_DOWNLOAD_ZIP", source: "popup", subject: "S", items: [item(2)] });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, "busy");
  assert.equal(h.sent.filter((m) => m.type === "PU_ZIP_START").length, 1);

  h.setDownloadState(7777, "complete");
  h.rawHandler({ type: "PU_ZIP_DONE", jobId: msg.jobId, ok: true, zipped: 1, failed: 0, downloadId: 7777, zipName: "Parul/S.zip" });
  const r1 = await firstP;
  assert.equal(r1.ok, true);
  assert.equal(h.storage.data.pu_job.phase, "done");
  assert.equal(h.storage.data.pu_job.downloadId, 7777);
});

test("cancelled ZIP job ends in phase cancelled and resolves with reason cancelled", async () => {
  let jobId = null;
  const h = createHarness({
    autoZip: false,
    onZipStart(msg, harness) {
      jobId = msg.jobId;
      harness.__nextZip = msg;
    },
    onZipCancel(msg, harness) {
      setTimeout(() => {
        harness.rawHandler({ type: "PU_ZIP_DONE", jobId: msg.jobId, ok: false, reason: "cancelled" });
      }, 5);
    }
  });
  await tick(5);
  const p = h.send({ type: "PU_DOWNLOAD_ZIP", source: "popup", subject: "S", items: [item(1)] });
  await waitFor(() => jobId);
  const cr = await h.send({ type: "PU_CANCEL_JOB" });
  assert.equal(cr.ok, true);
  const result = await p;
  assert.equal(result.ok, false);
  assert.equal(result.reason, "cancelled");
  assert.equal(h.storage.data.pu_job.phase, "cancelled");
  assert.equal(h.storage.data.pu_job.reason, "cancelled");
});

test("too-big result is preserved as an error state instead of a false success", async () => {
  let started = null;
  const startedP = new Promise((resolve) => { started = resolve; });
  const h = createHarness({ autoZip: false, onZipStart(msg) { started(msg); } });
  await tick(5);
  const p = h.send({ type: "PU_DOWNLOAD_ZIP", source: "popup", subject: "S", items: [item(1)] });
  const msg = await startedP;
  h.rawHandler({ type: "PU_ZIP_DONE", jobId: msg.jobId, ok: false, reason: "too-big", total: 200 * 1024 * 1024 });
  const r = await p;
  assert.equal(r.ok, false);
  assert.equal(r.reason, "too-big");
  assert.equal(r.total, 200 * 1024 * 1024);
  assert.equal(h.storage.data.pu_job.phase, "error");
  assert.equal(h.storage.data.pu_job.reason, "too-big");
});

test("stale active job is reconciled to interrupted on worker startup and never left downloading", async () => {
  const now = Date.now();
  const h = createHarness({
    initialStorage: {
      pu_job: { id: "zip-old", kind: "zip", source: "popup", subject: "S", phase: "fetch", done: 0, total: 2, ok: 0, fail: 0, startedAt: now - 60000, updatedAt: now - 60000, reason: null, error: null }
    }
  });
  await tick(30);
  assert.equal(h.storage.data.pu_job.phase, "error");
  assert.equal(h.storage.data.pu_job.reason, "interrupted");
});

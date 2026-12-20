// Restart/reconciliation: a service worker that restarts mid-download must
// read Chrome's real download states instead of declaring finished downloads
// failed, and must keep enough per-file state to recover.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("../helpers/background-harness.js");

const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));
async function waitFor(fn, ms) {
  const start = Date.now();
  while (true) {
    if (fn()) return;
    if (Date.now() - start > (ms || 3000)) throw new Error("waitFor timeout");
    await tick(5);
  }
}
const item = (n) => ({
  subject: "Discrete Mathematics", topic: "8. PPTs", display: "Unit " + n + ".pdf",
  title: "Unit " + n, url: "https://x/" + n, ext: "pdf", kind: "pdf", tOrder: 1, cOrder: n
});
function storedJob(extra) {
  const now = Date.now();
  return Object.assign({
    id: "many-restart-1", kind: "many", source: "dock", subject: "Discrete Mathematics",
    phase: "save", done: 0, total: 2, ok: 0, fail: 0, accepted: 2, downloading: 2,
    completed: 0, interrupted: 0, rejected: 0, bytesDone: 0, bytesTotal: 0, zipPercent: 0,
    startedAt: now - 120000, updatedAt: now - 60000, reason: null, error: null,
    zipName: null, downloadId: null, skipped: 0
  }, extra || {});
}
function tracking(jobId, records) {
  return { jobId: jobId, kind: "many", subject: "Discrete Mathematics", total: records.length, records: records };
}
function acctRecord(n, id, status) {
  return { index: n - 1, url: "https://x/" + n, item: item(n), downloadId: id, status: status || "accepted", error: "" };
}

test("tracking map is persisted during a many-file job and removed after finalize", async () => {
  const h = createHarness({ downloadState: () => "in_progress" });
  await tick(10);
  const promise = h.send({ type: "PU_DOWNLOAD_MANY", source: "dock", subject: "Discrete Mathematics", items: [item(1), item(2)] });
  await waitFor(() => h.downloads.length === 2 && h.storage.data.pu_job_downloads &&
    (h.storage.data.pu_job_downloads.records || []).length === 2 &&
    h.storage.data.pu_job_downloads.records.every((r) => r.downloadId != null));
  const map = h.storage.data.pu_job_downloads;
  assert.equal(map.jobId, h.storage.data.pu_job.id);
  assert.equal(map.kind, "many");
  assert.deepEqual(map.records.map((r) => r.downloadId), h.downloads.map((d) => d.id));
  assert.deepEqual(map.records.map((r) => r.status), ["accepted", "accepted"]);
  assert.equal(h.storage.data.pu_job.phase, "save");
  await waitFor(() => h.storage.data.pu_job.accepted === 2 && h.storage.data.pu_job.downloading === 2);
  assert.equal(h.storage.data.pu_job.accepted, 2);
  for (const d of h.downloads) h.emitDownloadDelta(d.id, { state: { current: "complete" } });
  const r = await promise;
  assert.equal(r.ok, true);
  assert.equal(r.completed, 2);
  assert.equal(r.failed, 0);
  assert.equal(h.storage.data.pu_job.phase, "done");
  assert.equal(h.storage.data.pu_job_downloads, undefined);
  assert.equal(h.storage.data.pu_job_items.failedCount, 0);
  assert.ok(h.storage.data.pu_history["https://x/1"]);
  assert.ok(h.storage.data.pu_history["https://x/2"]);
});

test("restart after Chrome already finished every download is recovered as done, not failed", async () => {
  const job = storedJob({ id: "many-already-done", updatedAt: 1 });
  const map = tracking(job.id, [acctRecord(1, 9001), acctRecord(2, 9002)]);
  const h = createHarness({
    initialStorage: { pu_job: job, pu_job_downloads: map },
    downloadStates: { 9001: "complete", 9002: "complete" }
  });
  await waitFor(() => h.storage.data.pu_job && h.storage.data.pu_job.phase === "done");
  const done = h.storage.data.pu_job;
  assert.equal(done.ok, 2);
  assert.equal(done.fail, 0);
  assert.equal(done.completed, 2);
  assert.equal(done.reason, null);
  assert.equal(done.error, null);
  assert.equal(h.storage.data.pu_job_downloads, undefined);
  assert.equal(h.storage.data.pu_job_items.failedCount, 0);
  assert.ok(h.storage.data.pu_history["https://x/1"]);
  assert.ok(h.storage.data.pu_history["https://x/2"]);
  // A new job is accepted afterwards: the recovered job no longer blocks it.
  const r = await h.send({ type: "PU_DOWNLOAD_MANY", source: "popup", subject: "Discrete Mathematics", items: [item(3)] });
  assert.equal(r.ok, true);
  assert.equal(r.completed, 1);
  assert.notEqual(h.storage.data.pu_job.id, job.id);
});

test("restart with a download still in progress re-attaches and finishes when Chrome completes it", async () => {
  const job = storedJob({ id: "many-resume", updatedAt: 1 });
  const map = tracking(job.id, [acctRecord(1, 9001), acctRecord(2, 9002)]);
  const h = createHarness({
    initialStorage: { pu_job: job, pu_job_downloads: map },
    downloadStates: { 9001: "complete", 9002: "in_progress" }
  });
  await waitFor(() => h.storage.data.pu_job_downloads && h.storage.data.pu_job_downloads.jobId === job.id);
  await tick(30);
  assert.equal(h.storage.data.pu_job.phase, "save");
  assert.equal(h.storage.data.pu_job.completed, 1);
  assert.equal(h.storage.data.pu_job.downloading, 1);

  // The resumed job still owns the single-job lock.
  const busy = await h.send({ type: "PU_DOWNLOAD_MANY", source: "popup", subject: "Discrete Mathematics", items: [item(7)] });
  assert.equal(busy.ok, false);
  assert.equal(busy.reason, "busy");

  h.emitDownloadDelta(9002, { state: { current: "complete" } });
  await waitFor(() => h.storage.data.pu_job.phase === "done");
  assert.equal(h.storage.data.pu_job.ok, 2);
  assert.equal(h.storage.data.pu_job.fail, 0);
  assert.equal(h.storage.data.pu_job.completed, 2);
  assert.equal(h.storage.data.pu_job_downloads, undefined);
  assert.ok(h.storage.data.pu_history["https://x/2"]);
});

test("restart reports only genuinely interrupted files as failed and keeps their names/reasons", async () => {
  const job = storedJob({ id: "many-partial", updatedAt: 1 });
  const map = tracking(job.id, [acctRecord(1, 9001), acctRecord(2, 9002)]);
  const h = createHarness({
    initialStorage: { pu_job: job, pu_job_downloads: map },
    downloadStates: { 9001: "complete", 9002: "interrupted" },
    downloadErrors: { 9002: "SERVER_FORBIDDEN" }
  });
  await waitFor(() => h.storage.data.pu_job && h.storage.data.pu_job.phase === "done");
  const done = h.storage.data.pu_job;
  assert.equal(done.ok, 1);
  assert.equal(done.fail, 1);
  assert.equal(done.interrupted, 1);
  const items = h.storage.data.pu_job_items;
  assert.equal(items.failedCount, 1);
  assert.equal(items.items[0].item.display, "Unit 2.pdf");
  assert.equal(items.items[0].url, "https://x/2");
  assert.equal(items.items[0].error, "SERVER_FORBIDDEN");
  assert.ok(h.storage.data.pu_history["https://x/1"]);
  assert.equal(h.storage.data.pu_history["https://x/2"], undefined);
});

test("restart marks never-dispatched files as not started instead of losing them", async () => {
  const job = storedJob({ id: "many-pending", updatedAt: 1 });
  const map = tracking(job.id, [acctRecord(1, 9001, "complete"), { index: 1, url: "https://x/2", item: item(2), downloadId: null, status: "pending", error: "" }]);
  const h = createHarness({
    initialStorage: { pu_job: job, pu_job_downloads: map },
    downloadStates: { 9001: "complete" }
  });
  await waitFor(() => h.storage.data.pu_job && h.storage.data.pu_job.phase === "done");
  assert.equal(h.storage.data.pu_job.ok, 1);
  assert.equal(h.storage.data.pu_job.fail, 1);
  assert.equal(h.storage.data.pu_job_items.failedCount, 1);
  assert.equal(h.storage.data.pu_job_items.items[0].error, "Download was not started");
});

test("an active job from an older version without a tracking map is interrupted with a useful message", async () => {
  const job = storedJob({ id: "many-legacy", total: 40, accepted: 40, done: 22, fail: 22, interrupted: 22, downloading: 18, updatedAt: 1 });
  const h = createHarness({ initialStorage: { pu_job: job } });
  await waitFor(() => h.storage.data.pu_job && h.storage.data.pu_job.phase === "error");
  assert.equal(h.storage.data.pu_job.reason, "interrupted");
  assert.match(h.storage.data.pu_job.error, /Downloads folder/);
  assert.equal(h.storage.data.pu_job_downloads, undefined);
});

test("ZIP job in save phase is recovered from the completed Chrome download", async () => {
  const job = storedJob({ id: "zip-recover-1", kind: "zip", phase: "save", subject: "Discrete Mathematics", total: 2, accepted: 0, done: 0, downloadId: 9003, zipName: "Parul/Discrete Mathematics.zip", updatedAt: 1 });
  const map = { jobId: job.id, kind: "zip", subject: "Discrete Mathematics", total: 2, items: [item(1), item(2)] };
  const h = createHarness({
    initialStorage: { pu_job: job, pu_job_downloads: map },
    downloadStates: { 9003: "complete" }
  });
  await waitFor(() => h.storage.data.pu_job && h.storage.data.pu_job.phase === "done");
  const done = h.storage.data.pu_job;
  assert.equal(done.kind, "zip");
  assert.equal(done.ok, 2);
  assert.equal(done.fail, 0);
  assert.equal(done.downloadId, 9003);
  assert.equal(h.storage.data.pu_job_downloads, undefined);
  assert.ok(h.storage.data.pu_history["https://x/1"]);
  assert.ok(h.storage.data.pu_history["https://x/2"]);
});

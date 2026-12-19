// Router guard: offscreen happy path uses PU_ZIP_START/PU_ZIP_PROGRESS plus
// creation; when offscreen is unavailable the legacy in-worker path still
// produces a real ZIP via the shared pipeline.
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers/background-harness.js");
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));

const items = [
  { subject: "S", topic: "T", display: "A", url: "https://x/1" },
  { subject: "S", topic: "T", display: "B", url: "https://x/2" }
];

(async () => {
  const h = createHarness();
  await tick(5);
  const r1 = await h.send({ type: "PU_DOWNLOAD_ZIP", items, subject: "MySubj" });
  assert.equal(r1.ok, true);
  assert.equal(r1.zipped, 2);
  assert.equal(r1.failed, 0);
  const start = h.sent.find((m) => m.type === "PU_ZIP_START");
  assert.ok(start && start.jobId && start.items.length === 2 && start.subject === "MySubj", "forwarded PU_ZIP_START");
  const progress = h.sent.find((m) => m.type === "PU_ZIP_PROGRESS" && m.phase === "fetch");
  assert.ok(progress && "done" in progress && "total" in progress && "ok" in progress && "fail" in progress, "relayed progress fields");
  assert.equal(h.isOffscreenOpen(), false, "offscreen should close after finalization");
  console.log("PASS router: offscreen path, PU_ZIP_START + progress, offscreen closed");

  // Fallback when the offscreen API is unavailable (older/unusual browser).
  const fakeFetch = async () => new Response(Buffer.from("%PDF-1.7 fake-fallback-bytes"), {
    status: 200, headers: { "content-length": "27" }
  });
  const h2 = createHarness({ offscreenUnsupported: true, fetch: fakeFetch });
  await tick(5);
  const r2 = await h2.send({ type: "PU_DOWNLOAD_ZIP", items, subject: "MySubj" });
  assert.equal(r2.ok, true, "legacy response ok");
  assert.equal(r2.zipped, 2);
  assert.equal(h2.downloads.length, 1, "fallback downloads one zip");
  assert.equal(h2.downloads[0].filename, "Parul/MySubj.zip");
  assert.ok(String(h2.downloads[0].url).startsWith("blob:"), "uses a Blob URL");
  console.log("PASS fallback: shared pipeline produces a ZIP when offscreen is unavailable");

  const before = h2.downloads.length;
  const r3 = await h2.send({ type: "PU_DOWNLOAD_MANY", items: [items[0]] });
  assert.equal(r3.ok, true);
  assert.equal(r3.completed, 1);
  assert.equal(h2.downloads.length, before + 1);
  console.log("PASS many: still dispatches and completes through Chrome download tracking");

  console.log("ROUTER-SIM: ALL PASS");
})().catch((e) => { console.error("ROUTER-SIM-ERROR", e); process.exit(1); });

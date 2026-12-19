// Simulates background.js router: stubbed chrome.offscreen/downloads/fetch.
// Verifies (1) offscreen path: createDocument + PU_ZIP_START + PU_ZIP_DONE relay
// to popup response; (2) fallback path when offscreen creation throws.
const fs = require("fs");
const path = require("path");
const JSZip = require("../extension/lib/jszip.min.js");

let bgHandler = null;
const sent = []; // runtime.sendMessage calls from background
let createDocCalls = 0;
let createDocShouldThrow = false;
const downloads = [];
let capturedBlob = null;

global.JSZip = JSZip;
global.importScripts = () => {};
global.URL.createObjectURL = (blob) => { capturedBlob = blob; return "blob:fake-" + blob.size; };
global.URL.revokeObjectURL = () => {};
const fakePdf = Buffer.from("%PDF-1.7 fake-bytes-for-test");
global.fetch = async (url, opts) => {
  if (opts && opts.method === "HEAD") return { headers: { get: () => "32" } };
  return { ok: true, status: 200, arrayBuffer: async () => fakePdf };
};
global.chrome = {
  runtime: {
    onMessage: { addListener: (fn) => { bgHandler = fn; } },
    sendMessage: (m) => {
      sent.push(m);
      if (m.type === "PU_ZIP_START") {
        // fake offscreen worker: progress + done shortly after
        setTimeout(() => {
          bgHandler({ type: "PU_ZIP_PROGRESS", jobId: m.jobId, phase: "fetch", done: 2, total: 2, ok: 2, fail: 0 }, {}, () => {});
          bgHandler({ type: "PU_ZIP_DONE", jobId: m.jobId, ok: true, zipped: 2, failed: 0 }, {}, () => {});
        }, 10);
      }
      return Promise.resolve();
    },
  },
  offscreen: {
    hasDocument: async () => false,
    createDocument: async () => { createDocCalls++; if (createDocShouldThrow) throw new Error("No matching signature."); },
  },
  downloads: { download: (o) => { downloads.push(o); return Promise.resolve(1); } },
  storage: { local: { get: () => Promise.resolve({}) } },
};

eval(fs.readFileSync(path.join(__dirname, "..", "extension", "background.js"), "utf8"));

function sendToBg(msg) { return new Promise((res) => bgHandler(msg, {}, res)); }

let failures = 0;
function check(name, cond, extra) {
  console.log((cond ? "PASS " : "FAIL ") + name + (extra || ""));
  if (!cond) failures++;
}

(async () => {
  const items = [
    { subject: "S", topic: "T", display: "A", url: "https://x/1" },
    { subject: "S", topic: "T", display: "B", url: "https://x/2" },
  ];
  // 1. offscreen happy path
  const r1 = await sendToBg({ type: "PU_DOWNLOAD_ZIP", items, subject: "MySubj" });
  check("router: offscreen response ok", r1 && r1.ok === true && r1.zipped === 2 && r1.failed === 0, " " + JSON.stringify(r1));
  check("router: created offscreen doc", createDocCalls >= 1, " calls=" + createDocCalls);
  const start = sent.find((m) => m.type === "PU_ZIP_START");
  check("router: forwarded PU_ZIP_START with jobId+items+subject", !!start && !!start.jobId && start.items.length === 2 && start.subject === "MySubj", " " + JSON.stringify(start && { jobId: start.jobId, n: start.items.length }));
  // allow relay timer to fire
  await new Promise((r) => setTimeout(r, 50));
  const relay = sent.find((m) => m.type === "PU_ZIP_PROGRESS" && !m.jobId && m.phase === "fetch");
  check("router: relayed progress popup-shaped (no jobId)", !!relay && relay.done === 2 && relay.total === 2, " " + JSON.stringify(relay));

  // 2. fallback when offscreen creation throws (old browser)
  sent.length = 0; downloads.length = 0; createDocShouldThrow = true;
  const r2 = await sendToBg({ type: "PU_DOWNLOAD_ZIP", items, subject: "MySubj" });
  check("fallback: legacy response ok", r2 && r2.ok === true && r2.zipped === 2, " " + JSON.stringify(r2));
  check("fallback: saved via blob URL", downloads.length === 1 && downloads[0].url.startsWith("blob:") && downloads[0].filename === "Parul/MySubj.zip", " " + JSON.stringify(downloads[0]));
  const zip3 = await JSZip.loadAsync(await capturedBlob.arrayBuffer());
  check("fallback: zip entries", JSON.stringify(Object.keys(zip3.files).sort()) === JSON.stringify(["T/", "T/A.pdf", "T/B.pdf"]), " " + Object.keys(zip3.files).join(" | "));

  // 3. PU_DOWNLOAD_MANY untouched
  const r3 = await sendToBg({ type: "PU_DOWNLOAD_MANY", items: [items[0]] });
  check("many: still works", r3 && r3.ok === 1 && r3.fail === 0, " " + JSON.stringify(r3));

  console.log(failures ? `ROUTER-SIM: ${failures} FAILURES` : "ROUTER-SIM: ALL PASS");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error("ROUTER-SIM-ERROR", e); process.exit(1); });

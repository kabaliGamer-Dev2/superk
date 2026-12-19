// Simulates offscreen.js outside Chrome: loads the shared pipeline, stubs
// fetch and the service-worker save callback, and asserts the ZIP result.
const fs = require("fs");
const path = require("path");
const JSZip = require("../extension/lib/jszip.min.js");
const core = require("../extension/lib/download-core.js");
const zipLib = require("../extension/lib/zip-build.js");

global.SuperKCore = core;
global.SuperKZip = zipLib;
global.JSZip = JSZip;

const sent = [];
let msgHandler = null;
const downloads = [];
let capturedBlob = null;
let fetchMode = "ok";

global.URL.createObjectURL = (blob) => { capturedBlob = blob; return "blob:fake-" + blob.size; };
global.URL.revokeObjectURL = () => {};
global.chrome = {
  runtime: {
    onMessage: { addListener: (fn) => { msgHandler = fn; } },
    sendMessage: (m, cb) => {
      sent.push(m);
      if (m.type === "PU_ZIP_SAVE") {
        downloads.push({ url: m.url, filename: m.filename, jobId: m.jobId });
        if (typeof cb === "function") setTimeout(() => cb({ ok: true, id: downloads.length }), 0);
        return undefined;
      }
      return Promise.resolve();
    }
  }
};

const fakePdf = Buffer.from("%PDF-1.7 fake-bytes-for-test");
global.fetch = async (url, opts) => {
  void url; void opts;
  if (fetchMode === "big") {
    return new Response(new Uint8Array(4), {
      status: 200,
      headers: { "content-length": String(200 * 1024 * 1024), "content-type": "application/pdf" }
    });
  }
  if (fetchMode === "allfail") throw new Error("socket hang up");
  if (fetchMode === "denied") return new Response("denied", { status: 403 });
  return new Response(fakePdf, { status: 200, headers: { "content-length": String(fakePdf.length), "content-type": "application/pdf" } });
};

eval(fs.readFileSync(path.join(__dirname, "..", "extension", "offscreen.js"), "utf8"));

function waitFor(fn, ms) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const v = fn();
      if (v) { clearInterval(iv); resolve(v); }
      else if (Date.now() - t0 > ms) { clearInterval(iv); reject(new Error("timeout")); }
    }, 20);
  });
}

const items = [
  { subject: "DSA_3A20", topic: "8.    PPTs", display: "Unit 1", url: "https://x/u1" },
  { subject: "DSA_3A20", topic: "8.    PPTs", display: "Unit 1", url: "https://x/u2" },
  { subject: "DSA_3A20", topic: "6.    Assignments", display: "Assignment1", url: "https://x/u3" }
];

let failures = 0;
function check(name, cond, extra) {
  console.log((cond ? "PASS " : "FAIL ") + name + (extra || ""));
  if (!cond) failures++;
}

(async () => {
  // 1. normal zip
  msgHandler({ type: "PU_ZIP_START", jobId: "job-1", items, subject: "DSA_3A20" });
  const done1 = await waitFor(() => sent.find((m) => m.type === "PU_ZIP_DONE" && m.jobId === "job-1"), 15000);
  check("normal: ok+zipped", done1.ok === true && done1.zipped === 3 && done1.failed === 0, " " + JSON.stringify(done1));
  check("normal: download via blob URL", downloads.length === 1 && downloads[0].url.startsWith("blob:") && downloads[0].filename === "Parul/DSA_3A20.zip", " " + JSON.stringify(downloads[0]));
  const phases = sent.filter((m) => m.type === "PU_ZIP_PROGRESS" && m.jobId === "job-1").map((m) => m.phase);
  check("normal: progress fetch+zip+save", phases.includes("fetch") && phases.includes("zip") && phases.includes("save"), " phases=" + [...new Set(phases)].join(","));
  const p0 = sent.find((m) => m.type === "PU_ZIP_PROGRESS" && m.jobId === "job-1");
  check("normal: progress shape popup expects", p0 && "phase" in p0 && "done" in p0 && "total" in p0 && "ok" in p0 && "fail" in p0, " " + JSON.stringify(p0));
  const zip2 = await JSZip.loadAsync(await capturedBlob.arrayBuffer());
  const names = Object.keys(zip2.files).sort();
  check("normal: zip entries", JSON.stringify(names) === JSON.stringify(["6. Assignments/", "6. Assignments/Assignment1.pdf", "8. PPTs/", "8. PPTs/Unit 1 2.pdf", "8. PPTs/Unit 1.pdf"]), " " + names.join(" | "));
  check("normal: download id is returned", typeof done1.downloadId === "number" && done1.downloadId === downloads.length, " " + JSON.stringify({ id: done1.downloadId }));

  // 2. too-big (declared Content-Length exceeds the 150 MB ceiling)
  sent.length = 0; downloads.length = 0; capturedBlob = null; fetchMode = "big";
  msgHandler({ type: "PU_ZIP_START", jobId: "job-2", items, subject: "S" });
  const done2 = await waitFor(() => sent.find((m) => m.type === "PU_ZIP_DONE" && m.jobId === "job-2"), 15000);
  check("too-big reason", done2.ok === false && done2.reason === "too-big", " " + JSON.stringify(done2));
  check("too-big makes no download", downloads.length === 0);

  // 3. all-failed
  sent.length = 0; downloads.length = 0; fetchMode = "allfail";
  msgHandler({ type: "PU_ZIP_START", jobId: "job-3", items, subject: "S" });
  const done3 = await waitFor(() => sent.find((m) => m.type === "PU_ZIP_DONE" && m.jobId === "job-3"), 15000);
  check("all-failed reason", done3.ok === false && done3.reason === "all-failed", " " + JSON.stringify(done3));

  // 4. expired (all 403)
  sent.length = 0; fetchMode = "denied";
  msgHandler({ type: "PU_ZIP_START", jobId: "job-4", items, subject: "S" });
  const done4 = await waitFor(() => sent.find((m) => m.type === "PU_ZIP_DONE" && m.jobId === "job-4"), 15000);
  check("expired reason", done4.ok === false && done4.reason === "expired", " " + JSON.stringify(done4));

  // 5. ignores unrelated messages
  sent.length = 0;
  msgHandler({ type: "PU_ZIP_PROGRESS", jobId: "x" });
  msgHandler({ type: "NOPE" });
  await new Promise((r) => setTimeout(r, 200));
  check("ignores non-START", sent.length === 0, " sent=" + sent.length);

  console.log(failures ? `OFFSCREEN-SIM: ${failures} FAILURES` : "OFFSCREEN-SIM: ALL PASS");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error("OFFSCREEN-SIM-ERROR", e); process.exit(1); });

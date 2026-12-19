// The ZIP memory ceiling must hold even when HEAD fails (signed URLs, no CORS).
// Harness: eval offscreen.js with a tiny cap and fetch stubs whose HEAD throws.
const fs = require("fs");
const path = require("path");
const JSZip = require("../extension/lib/jszip.min.js");

let handler = null;
const sent = [];
const downloads = [];
global.JSZip = JSZip;
global.URL.createObjectURL = (blob) => "blob:fake-" + blob.size;
global.URL.revokeObjectURL = () => {};
global.chrome = {
  runtime: {
    onMessage: { addListener: (fn) => { handler = fn; } },
    sendMessage: (m, cb) => {
      sent.push(m);
      // Fake service worker save (offscreen docs have no chrome.downloads).
      if (m.type === "PU_ZIP_SAVE") {
        downloads.push({ url: m.url, filename: m.filename });
        if (typeof cb === "function") setTimeout(() => cb({ ok: true, id: downloads.length }), 0);
        return;
      }
      return Promise.resolve();
    },
  },
};
const SIZE = 60;
const fakePdf = new Uint8Array(SIZE).fill(65); // valid bytes, not a real PDF
global.fetch = async (url, opts) => {
  if (opts && opts.method === "HEAD") throw new Error("HEAD failed (simulating a signed URL)");
  return { ok: true, status: 200, arrayBuffer: async () => fakePdf.slice().buffer };
};

let src = fs.readFileSync(path.join(__dirname, "..", "extension", "offscreen.js"), "utf8");
const CAP = 100; // 100 bytes: 1 file fits, 2 files (120 bytes) must trip the cap
src = src.replace("const ZIP_CAP = 150 * 1024 * 1024;", "const ZIP_CAP = " + CAP + ";");
if (!src.includes("const ZIP_CAP = " + CAP + ";")) throw new Error("ZIP_CAP literal not found — update the test if the constant moves");
eval(src);

const items = [1, 2, 3].map((n) => ({ topic: "T", display: "File " + n, url: "https://x/f" + n }));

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

let failures = 0;
function check(name, cond, extra) {
  console.log((cond ? "PASS " : "FAIL ") + name + (extra || ""));
  if (!cond) failures++;
}

(async () => {
  // Unknown sizes (HEAD fails): 3 x 60 bytes = 180 bytes, cap is 100.
  handler({ type: "PU_ZIP_START", jobId: "cap-1", items, subject: "S" });
  const done = await waitFor(() => sent.find((m) => m.type === "PU_ZIP_DONE" && m.jobId === "cap-1"), 15000);
  check("too-big returned when HEAD sizes are unknown but real bytes exceed the cap",
    done.ok === false && done.reason === "too-big", " " + JSON.stringify(done));
  check("reports the measured byte total (2 x 60 = 120)", done.total === 120, " total=" + done.total);
  check("no partial ZIP download is started", downloads.length === 0, " downloads=" + downloads.length);

  // Same unknown-HEAD condition, but small enough: still produces a ZIP.
  sent.length = 0;
  handler({ type: "PU_ZIP_START", jobId: "cap-2", items: [items[0]], subject: "S" });
  const done2 = await waitFor(() => sent.find((m) => m.type === "PU_ZIP_DONE" && m.jobId === "cap-2"), 15000);
  check("small unknown-size subject still zips normally", done2.ok === true && done2.zipped === 1, " " + JSON.stringify(done2));
  check("small zip downloads", downloads.length === 1 && downloads[0].filename === "Parul/S.zip", " " + JSON.stringify(downloads[0]));

  console.log(failures ? "ZIP-CAP: " + failures + " FAILURES" : "ZIP-CAP: ALL PASS");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error("ZIP-CAP-ERROR", e); process.exit(1); });

// The ZIP memory ceiling must hold when HEAD is skipped/unavailable: the real
// streamed byte count is enforced by the v2.0.5 shared pipeline.
const assert = require("node:assert/strict");
const JSZip = require("../extension/lib/jszip.min.js");
const { runZipPipeline } = require("../extension/lib/zip-build.js");

const fakePdf = new Uint8Array(60);
fakePdf.set(Buffer.from("%PDF-1.7 "), 0);

const fetchImpl = async () => new Response(fakePdf.slice(), { status: 200 });

(async () => {
  const items = [1, 2, 3].map((n) => ({ topic: "T", display: "File " + n, url: "https://x/f" + n }));
  const out = await runZipPipeline({
    items, subject: "S", JSZip, type: "nodebuffer", fetchImpl, cap: 100, concurrency: 2, fileTimeoutMs: 5000
  });
  assert.equal(out.ok, false, "unknown-size files over cap must fail");
  assert.equal(out.reason, "too-big");
  assert.equal(out.total, 120, "reports the measured 2 × 60 byte total");
  assert.equal(out.blob, undefined, "no partial ZIP is built");

  const one = await runZipPipeline({ items: [items[0]], subject: "S", JSZip, type: "nodebuffer", fetchImpl, cap: 100 });
  assert.equal(one.ok, true, "one file under the cap still zips normally");
  assert.equal(one.zipped, 1);
  assert.equal(one.filename, "Parul/S.zip");
  console.log("ZIP-CAP: ALL PASS");
})().catch((e) => { console.error("ZIP-CAP-ERROR", e); process.exit(1); });

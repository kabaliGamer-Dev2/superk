// S4/S5, G-04/G-09: pooled fetch, byte cap, retries, failure reasons and ZIP output.
const test = require("node:test");
const assert = require("node:assert/strict");
const JSZip = require("../../extension/lib/jszip.min.js");
const { runZipPipeline } = require("../../extension/lib/zip-build.js");

function responseOf(bytes, opts) {
  const o = opts || {};
  const headers = { "content-length": String(bytes.byteLength) };
  if (o.noLength) delete headers["content-length"];
  return new Response(bytes, { status: o.status || 200, headers });
}

function item(url, display, topic) {
  return { subject: "S", topic: topic || "T", display: display || "File", url };
}

test("pipeline preserves layout/order, reports progress and produces a loadable ZIP", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return responseOf(Buffer.from("%PDF-1.7 " + url), { status: 200 });
  };
  const phases = [];
  const out = await runZipPipeline({
    items: [item("https://x/a", "Unit 1", "8.    PPTs"), item("https://x/b", "Unit 1", "8.    PPTs"), item("https://x/c", "Assignment1", "6.    Assignments")],
    subject: "My Subject",
    JSZip,
    type: "nodebuffer",
    fetchImpl,
    concurrency: 2,
    onProgress: (p) => phases.push(p.phase)
  });
  assert.equal(out.ok, true);
  assert.equal(out.zipped, 3);
  assert.equal(out.failed, 0);
  assert.equal(out.filename, "Parul/My Subject.zip");
  assert.equal(calls.length, 3);
  assert.ok(phases.includes("fetch"));
  assert.ok(phases.includes("zip"));
  const zip = await JSZip.loadAsync(out.blob);
  assert.deepEqual(Object.keys(zip.files).sort(), [
    "6. Assignments/", "6. Assignments/Assignment1.pdf",
    "8. PPTs/", "8. PPTs/Unit 1 2.pdf", "8. PPTs/Unit 1.pdf"
  ].sort());
  assert.equal(await zip.file("8. PPTs/Unit 1.pdf").async("string"), "%PDF-1.7 https://x/a");
});

test("cap enforces actual bytes and aborts remaining fetches without producing a ZIP", async () => {
  let active = 0, peak = 0;
  const pdf = new Uint8Array(60);
  pdf.set(Buffer.from("%PDF-1.7 "), 0);
  const fetchImpl = async () => {
    active++; peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 15));
    active--;
    return responseOf(pdf, { noLength: true });
  };
  const out = await runZipPipeline({
    items: [item("u1"), item("u2"), item("u3")],
    subject: "S", JSZip, type: "nodebuffer", fetchImpl, concurrency: 3, cap: 100, fileTimeoutMs: 5000
  });
  assert.equal(out.ok, false);
  assert.equal(out.reason, "too-big");
  assert.equal(out.total, 120);
  assert.equal(out.blob, undefined);
  assert.ok(peak <= 3);
});

test("a declared single-file size over the cap is rejected before buffering it", async () => {
  let read = false;
  const fetchImpl = async () => {
    const res = responseOf(new Uint8Array(1));
    res.headers.set("content-length", String(101));
    res.arrayBuffer = async () => { read = true; return new ArrayBuffer(101); };
    return res;
  };
  const out = await runZipPipeline({ items: [item("u1")], subject: "S", JSZip, type: "nodebuffer", fetchImpl, cap: 100 });
  assert.equal(out.ok, false);
  assert.equal(out.reason, "too-big");
  assert.equal(read, false);
});

test("HTTP 429 is retried once, then the item succeeds", async () => {
  let n = 0;
  const fetchImpl = async () => {
    n++;
    if (n === 1) return new Response("slow down", { status: 429 });
    return responseOf(Buffer.from("%PDF-1.7"));
  };
  const out = await runZipPipeline({ items: [item("u1")], subject: "S", JSZip, type: "nodebuffer", fetchImpl, retryDelayMs: 1 });
  assert.equal(out.ok, true);
  assert.equal(out.zipped, 1);
  assert.equal(n, 2);
});

test("all 403 becomes expired; mixed result is a partial success", async () => {
  const expired = await runZipPipeline({
    items: [item("u1")], subject: "S", JSZip, type: "nodebuffer",
    fetchImpl: async () => responseOf("denied", { status: 403 })
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.reason, "expired");

  const partial = await runZipPipeline({
    items: [item("ok", "A"), item("bad", "B")], subject: "S", JSZip, type: "nodebuffer",
    fetchImpl: async (url) => url === "ok" ? responseOf(Buffer.from("%PDF-1.7")) : responseOf("no", { status: 404 })
  });
  assert.equal(partial.ok, true);
  assert.equal(partial.zipped, 1);
  assert.equal(partial.failed, 1);
  assert.equal(partial.failedItems[0].status, 404);
});

test("parent abort cancels in-flight fetches and returns cancelled without a ZIP", async () => {
  const ctl = new AbortController();
  const fetchImpl = (url, opts) => new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(responseOf(Buffer.from("%PDF"))), 200);
    opts.signal.addEventListener("abort", () => { clearTimeout(t); const e = new Error("aborted"); e.name = "AbortError"; reject(e); });
  });
  setTimeout(() => ctl.abort(), 20);
  const out = await runZipPipeline({ items: [item("u1")], subject: "S", JSZip, type: "nodebuffer", fetchImpl, signal: ctl.signal });
  assert.equal(out.ok, false);
  assert.equal(out.reason, "cancelled");
});

test("zero-byte and HTML-as-PDF bodies are rejected instead of silently zipped", async () => {
  const zero = await runZipPipeline({
    items: [item("z")], subject: "S", JSZip, type: "nodebuffer",
    fetchImpl: async () => responseOf(new Uint8Array(0))
  });
  assert.equal(zero.ok, false);
  assert.equal(zero.reason, "all-failed");
  const html = await runZipPipeline({
    items: [item("h")], subject: "S", JSZip, type: "nodebuffer",
    fetchImpl: async () => new Response("<html>session expired</html>", { status: 200, headers: { "content-type": "text/html" } })
  });
  assert.equal(html.ok, false);
  assert.equal(html.reason, "all-failed");
});

test("non-PDF classroom files keep their real extension and pass per-type signature checks", async () => {
  const office = () => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(" mock ooxml")]);
  const mp4 = () => {
    const b = Buffer.alloc(24);
    b.writeUInt32BE(20, 0);
    b.write("ftypisom", 4, "ascii");
    return b;
  };
  const bodies = {
    "https://x/slides.pptx": office(),
    "https://x/worksheet.docx": office(),
    "https://x/book.xlsx": office(),
    "https://x/intro.mp4": mp4(),
    "https://x/notes.pdf": Buffer.from("%PDF-1.7 notes")
  };
  const items = [
    { subject: "S", topic: "T", display: "Slides", url: "https://x/slides.pptx" },
    { subject: "S", topic: "T", display: "Worksheet.docx", url: "https://x/worksheet.docx" },
    { subject: "S", topic: "T", display: "Book", url: "https://x/book.xlsx" },
    { subject: "S", topic: "T", display: "Intro", url: "https://x/intro.mp4" },
    { subject: "S", topic: "T", display: "Notes.pdf", url: "https://x/notes.pdf" }
  ];
  const out = await runZipPipeline({
    items, subject: "S", JSZip, type: "nodebuffer",
    fetchImpl: async (url) => responseOf(bodies[url])
  });
  assert.equal(out.ok, true);
  assert.equal(out.zipped, 5);
  const zip = await JSZip.loadAsync(out.blob);
  assert.deepEqual(Object.keys(zip.files).filter((k) => !k.endsWith("/")).sort(), [
    "T/Book.xlsx", "T/Intro.mp4", "T/Notes.pdf", "T/Slides.pptx", "T/Worksheet.docx"
  ].sort());
  assert.equal((await zip.file("T/Slides.pptx").async("nodebuffer"))[0], 0x50);
  assert.equal((await zip.file("T/Intro.mp4").async("nodebuffer")).subarray(4, 8).toString(), "ftyp");
});

test("HTML served under a .pptx URL is still rejected rather than packed", async () => {
  const out = await runZipPipeline({
    items: [{ subject: "S", topic: "T", display: "Slides", url: "https://x/slides.pptx" }],
    subject: "S", JSZip, type: "nodebuffer",
    fetchImpl: async () => new Response("<html>login expired</html>", { status: 200 })
  });
  assert.equal(out.ok, false);
  assert.equal(out.reason, "all-failed");
});

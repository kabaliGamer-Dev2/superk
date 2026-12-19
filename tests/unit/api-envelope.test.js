// Live portal compatibility: /subjects responses are AES-GCM envelopes that
// wrap gzipped JSON, and URLs (not the sometimes-wrong `kind` field) decide
// what can be downloaded.
const test = require("node:test");
const assert = require("node:assert/strict");
const nodeCrypto = require("node:crypto");
const zlib = require("node:zlib");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "..", "..", "extension", "injected.js"), "utf8");
const start = src.indexOf("const API_CIPHER_PASSPHRASE");
const end = src.indexOf("// Subject detection:");
if (start < 0 || end < 0 || start > end) throw new Error("API envelope helper block not found in injected.js");
const api = new Function(src.slice(start, end) + "\nreturn { decodeSubjectsEnvelope, downloadableUrl, fileExtFromUrl, fileNameFromUrl };")();

const PASSPHRASE = "edor3rPlatfm:Ex@Mn8q!CipherEnvel0pe-2026";
function seal(payload) {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
  const key = nodeCrypto.createHash("sha256").update(PASSPHRASE).digest();
  const iv = nodeCrypto.randomBytes(12);
  const cipher = nodeCrypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(gz), cipher.final(), cipher.getAuthTag()]);
  return { response: iv.toString("base64url") + "." + encrypted.toString("base64url"), z: 1 };
}

test("z=1 AES-GCM + gzip subjects envelope decodes to the live payload shape", async () => {
  const payload = {
    message: "ok",
    items: [{
      _id: "s1", name: "4A20_OOPS", topics: [{
        label: "PPTs", order: 6,
        content: [{ kind: "document", title: "Unit 1", url: "https://cdn.example/uploads/a.pptx", order: 1 }]
      }]
    }]
  };
  assert.deepEqual(await api.decodeSubjectsEnvelope(seal(payload)), payload);
});

test("plain {items:[…]} JSON remains accepted for older compatible responses", async () => {
  const body = { items: [{ name: "S", topics: [] }] };
  assert.equal(await api.decodeSubjectsEnvelope(body), body);
});

test("malformed envelope and tampered ciphertext reject instead of yielding empty success", async () => {
  await assert.rejects(() => api.decodeSubjectsEnvelope({ response: "not-an-envelope", z: 1 }), /malformed|envelope/i);
  const good = seal({ items: [] });
  const punctured = { z: 1, response: good.response.slice(0, -2) + "AA" };
  await assert.rejects(() => api.decodeSubjectsEnvelope(punctured));
});

test("extension classification follows URL path, including a .pptx mislabeled kind:pdf", () => {
  assert.equal(api.fileExtFromUrl("https://cdn.example/uploads/a.PPTX?download=1#x"), "pptx");
  assert.equal(api.fileExtFromUrl("https://cdn.example/uploads/Unit%201%20notes.pdf"), "pdf");
  assert.equal(api.downloadableUrl("https://cdn.example/uploads/a.pptx"), true);
  assert.equal(api.downloadableUrl("https://cdn.example/uploads/a.docx"), true);
  assert.equal(api.downloadableUrl("https://cdn.example/uploads/a.xlsx"), true);
  assert.equal(api.downloadableUrl("https://cdn.example/uploads/a.mp4"), true);
  assert.equal(api.downloadableUrl("https://www.youtube.com/watch?v=abc"), false);
  assert.equal(api.downloadableUrl("https://example.com/page.html"), false);
  assert.equal(api.downloadableUrl(""), false);
  assert.equal(api.fileNameFromUrl("https://cdn.example/uploads/5.%20Notes.PDF"), "5. Notes");
});

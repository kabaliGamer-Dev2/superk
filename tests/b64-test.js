// Base64 path test: mirrors the no-blob fallback (background legacy + offscreen).
const JSZip = require("../extension/lib/jszip.min.js");
(async () => {
  const zip = new JSZip();
  zip.file("8. PPTs/Unit 1.pdf", Buffer.from("%PDF-1.7 fake"));
  zip.file("6. Assignments/Assignment1.pdf", Buffer.from("%PDF-1.7 fake2"));
  const b64 = await zip.generateAsync({ type: "base64", compression: "STORE" });
  require("fs").writeFileSync(require("path").join(__dirname, "b64-test.zip.b64"), b64);
  console.log("b64 chars:", b64.length);
})().catch((e) => { console.error("B64-FAIL", e); process.exit(1); });

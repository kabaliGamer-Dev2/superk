// Zip pipeline test: same folder layout + naming as background.js
const JSZip = require("../extension/lib/jszip.min.js");
function sanitize(s) {
  return String(s || "file").replace(/[\\/:*?"<>|#%&{}$!'@+=`~]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "file";
}
(async () => {
  const fakePdf = Buffer.from("%PDF-1.7 fake-bytes-for-test");
  const items = [
    { subject: "DSA_3A20", topic: "8.    PPTs", display: "Unit 1", url: "u1" },
    { subject: "DSA_3A20", topic: "8.    PPTs", display: "Unit 1", url: "u2" },
    { subject: "DSA_3A20", topic: "6.    Assignments", display: "Assignment1", url: "u3" }
  ];
  const zip = new JSZip();
  const seen = {};
  for (const it of items) {
    let name = sanitize(it.display || it.title) + ".pdf";
    if (seen[name]) { seen[name] += 1; name = name.replace(/\.pdf$/, ` ${seen[name]}.pdf`); }
    else seen[name] = 1;
    zip.file(`${sanitize(it.topic)}/${name}`, fakePdf);
  }
  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
  console.log("magic:", buf.slice(0, 4).toString() === "PK\u0003\u0004" ? "PK-OK" : "BAD");
  console.log("entries:", Object.keys(zip.files).join(" | "));
  console.log("bytes:", buf.length);
})().catch((e) => { console.error("ZIP-FAIL", e); process.exit(1); });

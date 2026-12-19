// Full pipeline replay: real fetches + zip, mirroring background.js PU_DOWNLOAD_ZIP.
const JSZip = require("../extension/lib/jszip.min.js");
function sanitize(s) {
  return String(s || "file").replace(/[\\/:*?"<>|#%&{}$!'@+=`~]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "file";
}
const items = [
  { subject: "DSA_3A20", topic: "8.    PPTs", display: "Unit 1", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/be24652d-76c7-45ea-91d9-3ff40f8f8c36-unit-1.pdf" },
  { subject: "DSA_3A20", topic: "8.    PPTs", display: "Unit 2", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/c9a07f72-c51c-408e-b122-de1719449d3a-unit-2.pdf" },
  { subject: "DSA_3A20", topic: "6.    Assignments", display: "Assignment1", url: "https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/important/1783673949866.pdf" }
];
(async () => {
  let total = 0;
  for (const it of items) {
    const r = await fetch(it.url, { method: "HEAD" });
    total += parseInt(r.headers.get("content-length") || "0", 10);
  }
  console.log("HEAD total bytes:", total, total < 150 * 1024 * 1024 ? "UNDER-CAP-OK" : "OVER-CAP");
  const zip = new JSZip();
  let ok = 0, fail = 0;
  const seen = {};
  for (const it of items) {
    try {
      const r = await fetch(it.url);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const buf = await r.arrayBuffer();
      let name = sanitize(it.display) + ".pdf";
      if (seen[name]) { seen[name] += 1; name = name.replace(/\.pdf$/, ` ${seen[name]}.pdf`); }
      else seen[name] = 1;
      zip.file(`${sanitize(it.topic)}/${name}`, buf);
      console.log("fetched", name, buf.byteLength);
      ok++;
    } catch (e) { fail++; console.log("FAILED", it.url.slice(-30), String(e).slice(0, 100)); }
  }
  const out = await zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
  console.log("zip magic:", out.slice(0, 4).toString() === "PK\u0003\u0004" ? "PK-OK" : "BAD", "| entries:", Object.keys(zip.files).length, "| bytes:", out.length, `| ok=${ok} fail=${fail}`);
  require("fs").writeFileSync(require("path").join(__dirname, "replay-test.zip"), out);
  console.log("saved tests/replay-test.zip");
})().catch((e) => { console.error("REPLAY-FAIL", e); process.exit(1); });

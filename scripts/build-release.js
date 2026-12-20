// Build the runtime-only SuperK release ZIP (manifest.json at archive root).
// Usage: node scripts/build-release.js
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const JSZip = require(path.join(__dirname, "..", "extension", "lib", "jszip.min.js"));

const ROOT = path.resolve(__dirname, "..");
const EXT = path.join(ROOT, "extension");
const OUT = path.join(ROOT, "official", "releases", "superk-2.0.5.zip");
// A fixed entry timestamp keeps repeated builds of the same source byte-identical.
const ZIP_ENTRY_DATE = new Date(2026, 11, 19, 12, 0, 0);

const FILES = [
  "manifest.json",
  "background.js",
  "content.js",
  "injected.js",
  "dock.js",
  "popup.html",
  "popup.css",
  "popup.js",
  "options.html",
  "options.js",
  "offscreen.html",
  "offscreen.js",
  "fonts.css",
  "lib/jszip.min.js",
  "lib/download-core.js",
  "lib/zip-build.js",
  "lib/storage-schema.js",
  "fonts/poppins-400-latin.woff2",
  "fonts/poppins-400-latin-ext.woff2",
  "fonts/poppins-500-latin.woff2",
  "fonts/poppins-500-latin-ext.woff2",
  "fonts/poppins-600-latin.woff2",
  "fonts/poppins-600-latin-ext.woff2",
  "fonts/poppins-700-latin.woff2",
  "fonts/poppins-700-latin-ext.woff2",
  "fonts/jetbrains-mono-latin.woff2",
  "fonts/jetbrains-mono-latin-ext.woff2",
  "icons/superk-16.png",
  "icons/superk-48.png",
  "icons/superk-128.png"
];

async function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
  if (manifest.version !== "2.0.5") throw new Error("manifest is not 2.0.5: " + manifest.version);
  const missing = FILES.filter((f) => !fs.existsSync(path.join(EXT, f)));
  if (missing.length) throw new Error("missing runtime files: " + missing.join(", "));
  const zip = new JSZip();
  for (const rel of FILES) zip.file(rel, fs.readFileSync(path.join(EXT, rel)), { binary: true, date: ZIP_ENTRY_DATE });
  // JSZip creates implicit "lib/" and "fonts/" directory entries with the
  // current clock when a path is added. Stamp those too so repeated builds in
  // a later minute produce the same archive bytes (not only the same file data).
  for (const name of Object.keys(zip.files)) zip.files[name].date = ZIP_ENTRY_DATE;
  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, buf);
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  console.log(JSON.stringify({ file: path.relative(ROOT, OUT), entries: FILES.length, bytes: buf.length, sha256: sha }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });

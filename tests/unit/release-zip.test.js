// G-19 structural guard for the official student ZIP: runtime files only,
// manifest at the archive root, exact source parity and no dev/private data.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const JSZip = require("../../extension/lib/jszip.min.js");

const ROOT = path.resolve(__dirname, "..", "..");
const ZIP_PATH = path.join(ROOT, "official", "releases", "superk-2.0.1.zip");
const FILES = [
  "manifest.json", "background.js", "content.js", "injected.js", "dock.js",
  "popup.html", "popup.css", "popup.js", "options.html", "options.js",
  "offscreen.html", "offscreen.js", "fonts.css",
  "lib/jszip.min.js", "lib/download-core.js", "lib/zip-build.js", "lib/storage-schema.js",
  "fonts/poppins-400-latin.woff2", "fonts/poppins-400-latin-ext.woff2",
  "fonts/poppins-500-latin.woff2", "fonts/poppins-500-latin-ext.woff2",
  "fonts/poppins-600-latin.woff2", "fonts/poppins-600-latin-ext.woff2",
  "fonts/poppins-700-latin.woff2", "fonts/poppins-700-latin-ext.woff2",
  "fonts/jetbrains-mono-latin.woff2", "fonts/jetbrains-mono-latin-ext.woff2",
  "icons/superk-16.png", "icons/superk-48.png", "icons/superk-128.png"
];

test("release ZIP exists and manifest.json sits at the archive root", async () => {
  assert.ok(fs.existsSync(ZIP_PATH), "run node scripts/build-release.js first");
  const zip = await JSZip.loadAsync(fs.readFileSync(ZIP_PATH));
  assert.ok(zip.file("manifest.json"), "manifest.json at root");
  assert.equal(zip.file("extension/manifest.json"), null);
  const m = JSON.parse(await zip.file("manifest.json").async("string"));
  assert.equal(m.version, "2.0.1");
  assert.equal(m.minimum_chrome_version, "109");
  assert.ok(!m.permissions.includes("scripting"));
  assert.ok(m.permissions.includes("offscreen"));
  for (const file of FILES) assert.ok(zip.file(file), "missing from release: " + file);
  for (const forbidden of ["README.md", "icons/usage.md", "icons/preview.html", "icons/superk-a.svg", "tests/", "node_modules/", "document/", "official/", "package.json", "package-lock.json", "playwright.config.js", "eslint.config.js"]) {
    assert.equal(Object.keys(zip.files).some((n) => n === forbidden || n.startsWith(forbidden)), false, "should be excluded: " + forbidden);
  }
});

// File content parity: the checked-in ZIP must be rebuilt whenever runtime
// source changes. (JSZip adds three directory entries for lib/, fonts/, icons/.)
test("all release files match the extension source byte-for-byte", async () => {
  const zip = await JSZip.loadAsync(fs.readFileSync(ZIP_PATH));
  for (const file of FILES) {
    const source = fs.readFileSync(path.join(ROOT, "extension", file));
    const packed = await zip.file(file).async("nodebuffer");
    assert.ok(Buffer.compare(source, packed) === 0, "ZIP is stale for " + file);
  }
  const dataFiles = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  assert.equal(dataFiles.length, FILES.length);
  assert.equal(Object.keys(zip.files).length, FILES.length + 3);
});

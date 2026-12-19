// Regression guards for the v1.0.0 bug-fix pass.
// 1) The offscreen document is only reachable with the "offscreen" permission.
// 2) The popup's Ctrl+K / ⌘K hint must have a real keydown handler.
const fs = require("fs");
const path = require("path");

let failures = 0;
function check(name, cond, extra) {
  console.log((cond ? "PASS " : "FAIL ") + name + (extra || ""));
  if (!cond) failures++;
}
const read = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");

const manifest = JSON.parse(read("extension", "manifest.json"));
check("manifest version is the 1.0.5 bug-fix release", manifest.version === "1.0.5", " version=" + manifest.version);
check("manifest declares the offscreen permission",
  Array.isArray(manifest.permissions) && manifest.permissions.includes("offscreen"),
  " permissions=" + JSON.stringify(manifest.permissions));

const bg = read("extension", "background.js");
check("background.js talks to chrome.offscreen (permission required)",
  /chrome\.offscreen/.test(bg) && /PU_ZIP_START/.test(bg));

const off = read("extension", "offscreen.js");
check("offscreen never calls chrome.downloads (not available in offscreen docs)",
  !/chrome\.downloads\.download/.test(off) && /PU_ZIP_SAVE/.test(off));
check("service worker performs the download on PU_ZIP_SAVE",
  /msg\.type === "PU_ZIP_SAVE"/.test(bg) && /chrome\.downloads\.download\(/.test(bg));
check("ZIP ceiling covers real fetched bytes, not only HEAD (offscreen)",
  /fetched \+= buf\.byteLength/.test(off) && /if \(fetched > ZIP_CAP\)/.test(off));
check("ZIP ceiling covers real fetched bytes, not only HEAD (legacy SW path)",
  /fetched \+= buf\.byteLength/.test(bg) && /if \(fetched > ZIP_CAP\)/.test(bg));
check("150 MB ceiling stays 150 MB",
  off.includes("150 * 1024 * 1024") && bg.includes("150 * 1024 * 1024"));

const popupHtml = read("extension", "popup.html");
const popupJs = read("extension", "popup.js");
check("popup exposes a labelled search shortcut hint", /id="searchKbd"/.test(popupHtml));
check("popup implements Ctrl/Cmd+K focusing the filter",
  /addEventListener\("keydown"/.test(popupJs) && /e\.ctrlKey \|\| e\.metaKey/.test(popupJs) &&
  /\$\("q"\)\.focus\(\)/.test(popupJs));
check("shortcut label is platform-aware", /searchKbd/.test(popupJs) && /Ctrl K/.test(popupJs));

const injected = fs.readFileSync(path.join(__dirname, "..", "extension", "injected.js"), "utf8");
check("injected.js has no raw NUL byte (kept as a \\u0000 escape)",
  injected.charCodeAt(0) !== 0 && !injected.includes("\u0000") && injected.includes('"\\u0000"'));

console.log(failures ? "EXTENSION-REGRESSION: " + failures + " FAILURES" : "EXTENSION-REGRESSION: ALL PASS");
process.exit(failures ? 1 : 0);

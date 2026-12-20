// Static regression guards for the v2.0.5 release surface.
const fs = require("fs");
const path = require("path");

let failures = 0;
function check(name, cond, extra) {
  console.log((cond ? "PASS " : "FAIL ") + name + (extra || ""));
  if (!cond) failures++;
}
const read = (...p) => fs.readFileSync(path.join(__dirname, "..", ...p), "utf8");

const manifest = JSON.parse(read("extension", "manifest.json"));
check("manifest version is 2.0.5", manifest.version === "2.0.5", " version=" + manifest.version);
check("manifest declares minimum Chrome 109", manifest.minimum_chrome_version === "109");
check("manifest declares the offscreen permission", Array.isArray(manifest.permissions) && manifest.permissions.includes("offscreen"), " permissions=" + JSON.stringify(manifest.permissions));
check("manifest no longer requests unused scripting permission", !manifest.permissions.includes("scripting"));
check("host permissions no longer use the all-customer wildcard", !manifest.host_permissions.includes("https://*.digitaloceanspaces.com/*"), JSON.stringify(manifest.host_permissions));
check("host permissions contain the real bucket host", manifest.host_permissions.includes("https://edorer-parul-elearning.sgp1.digitaloceanspaces.com/*"));
check("host permissions contain the live CDN bucket host", manifest.host_permissions.includes("https://edorer-elearning-parul-c5bfac.sgp1.cdn.digitaloceanspaces.com/*"));
const injected = read("extension", "injected.js");
check("injected.js decodes the live AES-GCM+gzip envelope (not plain j.items)", /decodeSubjectsEnvelope/.test(read("extension", "injected.js")) && /DecompressionStream\("gzip"\)/.test(read("extension", "injected.js")) && /Array\.isArray\(body\.items\)/.test(read("extension", "injected.js")));
check("injected.js reads the live aria-current breadcrumb span", /aria-current="page"/.test(injected) && /querySelectorAll\('button, \[aria-current="page"\]'\)/.test(injected));
check("all live file types are accepted via URL extension", ["fileExtFromUrl", "downloadableUrl", "VIEWER_FILE_EXTS"].every((k) => injected.includes(k)));
check("dock.js loads across the LMS host so SPA navigation is covered", manifest.content_scripts.some((c) => c.matches.includes("https://elearning.paruluniversity.ac.in/*") && c.js.includes("dock.js")));
check("injected bridge ignores non-classroom portal routes", /if \(!cid\) return;/.test(injected));
check("web accessible resources still expose only injected.js", manifest.web_accessible_resources.length === 1 && JSON.stringify(manifest.web_accessible_resources[0].resources) === JSON.stringify(["injected.js"]));
check("manifest description is at most 132 characters", manifest.description.length <= 132, " length=" + manifest.description.length);
check("manifest no longer has an author key", !Object.prototype.hasOwnProperty.call(manifest, "author"));

const bg = read("extension", "background.js");
check("background.js talks to chrome.offscreen and PU_ZIP_START", /chrome\.offscreen/.test(bg) && /PU_ZIP_START/.test(bg));
check("background.js uses shared libs and a single job state", /download-core\.js/.test(bg) && /zip-build\.js/.test(bg) && /storage-schema\.js/.test(bg) && /pu_job/.test(bg));
check("background.js tracks chrome.downloads.onChanged", /downloads\.onChanged/.test(bg));
check("background.js auto-recovers stale classroom tabs after install/startup", /onInstalled/.test(bg) && /PU_DOCK_PING/.test(bg) && /chrome\.tabs\.reload/.test(bg) && /SuperKRecoverOpenDocks/.test(bg));
check("dock answers the recovery ping with its runtime version", /PU_DOCK_PING/.test(read("extension", "dock.js")) && /getManifest\(\)\.version/.test(read("extension", "dock.js")));
const off = read("extension", "offscreen.js");
check("offscreen never calls chrome.downloads directly", !/chrome\.downloads\.download/.test(off) && /PU_ZIP_SAVE/.test(off));
check("service worker performs the download in handleZipSave", /async function handleZipSave/.test(bg) && /chrome\.downloads\.download\(/.test(bg));
const core = read("extension", "lib", "download-core.js");
check("shared pipeline enforces the 150 MB ceiling from a single constant", core.includes("const ZIP_CAP = 150 * 1024 * 1024;"));
check("shared pipeline counts real response bytes", core.includes("readResponseWithCap") && core.includes("total += value.byteLength"));
check("shared pipeline enables HEAD only after the G-04 live validation passed", core.includes("HEAD_PREFLIGHT_VALIDATED = true") && /471 unique/.test(core));
check("protocol version is 3 in the shared core", core.includes("PU_PROTOCOL_VERSION = 3"));
check("shared failure formatter covers 403 and generic fetch wording", /function failureReasonText/.test(core) && /HTTP 403 — access denied/.test(core) && /File was not fetched properly/.test(core) && /SERVER_FORBIDDEN/.test(core));
check("popup no longer loads Google Fonts", !read("extension", "popup.html").includes("fonts.googleapis.com") && read("extension", "popup.html").includes('href="fonts.css"'));
check("options no longer loads Google Fonts", !read("extension", "options.html").includes("fonts.googleapis.com") && read("extension", "options.html").includes('href="fonts.css"'));

const popupHtml = read("extension", "popup.html");
const popupJs = read("extension", "popup.js");
check("popup exposes a labelled search shortcut hint", /id="searchKbd"/.test(popupHtml));
check("popup implements Ctrl/Cmd+K focusing the filter", /addEventListener\("keydown"/.test(popupJs) && /e\.ctrlKey \|\| e\.metaKey/.test(popupJs) && /\$\("q"\)\.focus\(\)/.test(popupJs));
check("popup reads its version at runtime", /getManifest\(\)/.test(popupJs) && /\.version/.test(popupJs) && !/v1\.0\.5/.test(popupHtml));
check("popup includes per-topic ZIP, cancel, retry and diagnostics controls", /topic-zip/.test(popupJs) && /retryFailed/.test(popupJs) && /copyDiagnostics/.test(popupJs));
check("popup renders failed filenames and reasons", /function renderFailureDetails/.test(popupJs) && /jobFailureData/.test(popupJs) && /core\.failureReasonText/.test(popupJs));
check("popup/dock hard-refresh guidance uses Ctrl+Shift+R", /Ctrl\+Shift\+R \(hard refresh\)/.test(popupJs) && /Ctrl\+Shift\+R/.test(read("extension", "dock.js")));
check("injected bridge follows same-document navigations via Navigation API", /window\.navigation/.test(injected) && /addEventListener\("navigate"/.test(injected));

check("injected.js has no raw NUL byte (kept as a \\u0000 escape)", injected.charCodeAt(0) !== 0 && !injected.includes("\u0000") && injected.includes('"\\u0000"'));
check("injected.js uses the v3 protocol constant", /PU_PROTOCOL_VERSION = 3/.test(injected));
check("injected.js no longer polls every 1.5 seconds", !/setInterval\([^,]+,\s*1500\)/.test(injected) && /MutationObserver/.test(injected));

console.log(failures ? "EXTENSION-REGRESSION: " + failures + " FAILURES" : "EXTENSION-REGRESSION: ALL PASS");
process.exit(failures ? 1 : 0);

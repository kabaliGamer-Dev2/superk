// Playwright persistent-context harness for the real unpacked SuperK extension.
const fs = require("fs");
const path = require("path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { chromium } = require("@playwright/test");
const { BASE, CLASSROOM_ID, SUBJECT, subjectsPayload } = require("../mock-portal/fixtures.js");

const ROOT = path.resolve(__dirname, "..", "..");
const CLASSROOM_URL = `${BASE}/classrooms/${CLASSROOM_ID}/student`;
const ENVELOPE_PASSPHRASE = "edor3rPlatfm:Ex@Mn8q!CipherEnvel0pe-2026";

/* Reproduce the live portal's aes-gcm-v2+gzip envelope so the E2E suite
   exercises the real decoder path, not a plain-JSON shortcut. */
function sealPayload(payload) {
  const plain = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
  const key = crypto.createHash("sha256").update(ENVELOPE_PASSPHRASE).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  return { response: iv.toString("base64url") + "." + encrypted.toString("base64url"), z: 1 };
}

function prepareTestExtension() {
  const dest = path.join(ROOT, "test-results", "extension-test");
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(path.join(ROOT, "extension"), dest, { recursive: true });
  const manifestPath = path.join(dest, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  manifest.host_permissions = Array.from(new Set(manifest.host_permissions.concat(["http://127.0.0.1/*"])));
  for (const cs of manifest.content_scripts || []) {
    cs.matches = Array.from(new Set((cs.matches || []).concat(["http://127.0.0.1/*"])));
  }
  for (const war of manifest.web_accessible_resources || []) {
    war.matches = Array.from(new Set((war.matches || []).concat(["http://127.0.0.1/*"])));
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return dest;
}

async function launchExtension() {
  const extDir = prepareTestExtension();
  const stamp = Date.now() + "-" + process.pid;
  const userDataDir = path.join(ROOT, "test-results", "profile-" + stamp);
  fs.mkdirSync(userDataDir, { recursive: true });
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    args: [
      "--disable-extensions-except=" + extDir,
      "--load-extension=" + extDir
    ],
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true
  });
  let sw = context.serviceWorkers()[0];
  if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 30000 });
  const extensionId = new URL(sw.url()).host;

  await context.route(/^https:\/\/platform-api\.edorer\.com\/api\/classrooms\//, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "authorization, authorizationtoken, accept",
          "access-control-allow-methods": "GET, OPTIONS"
        }
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
      body: JSON.stringify(sealPayload(subjectsPayload(BASE)))
    });
  });

  await context.addInitScript(() => {
    try {
      if (location.protocol === "http:") {
        localStorage.setItem("edorer.auth.session", JSON.stringify({ accessToken: "mock-access", token: "mock-token" }));
      }
    } catch (e) { /* extension pages have opaque origins */ }
  });

  return { context, serviceWorker: sw, extensionId, extDir, base: BASE, classroomId: CLASSROOM_ID, subject: SUBJECT };
}

function extensionUrl(extensionId, file) {
  return "chrome-extension://" + extensionId + "/" + file;
}

module.exports = { launchExtension, extensionUrl, CLASSROOM_URL, BASE, CLASSROOM_ID, SUBJECT, ROOT, sealPayload };

// G-19: load the exact official release ZIP from a clean extraction in a
// fresh browser profile. Network-dependent classroom behavior is covered by
// extension.spec.js using the test-manifest copy with a localhost permission.
const test = require("@playwright/test");
const { expect } = test;
const fs = require("fs");
const path = require("path");
const JSZip = require("../../extension/lib/jszip.min.js");
const { chromium } = require("@playwright/test");
const { ROOT } = require("./helpers.js");

test("official superk-2.0.2.zip loads in a clean Chromium profile", async () => {
  const zip = await JSZip.loadAsync(fs.readFileSync(path.join(ROOT, "official", "releases", "superk-2.0.2.zip")));
  const dest = path.join(ROOT, "test-results", "release-unpacked");
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const name of Object.keys(zip.files)) {
    const entry = zip.files[name];
    const out = path.join(dest, name);
    if (entry.dir) fs.mkdirSync(out, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, await entry.async("nodebuffer"));
    }
  }
  const profile = path.join(ROOT, "test-results", "release-profile-" + Date.now());
  fs.mkdirSync(profile, { recursive: true });
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    args: ["--disable-extensions-except=" + dest, "--load-extension=" + dest],
    viewport: { width: 1000, height: 800 }
  });
  const errors = [];
  try {
    let sw = context.serviceWorkers()[0];
    if (!sw) sw = await context.waitForEvent("serviceworker", { timeout: 30000 });
    const extensionId = new URL(sw.url()).host;
    await expect.poll(async () => sw.evaluate(() => chrome.runtime.getManifest().version)).toBe("2.0.2");
    const self = await sw.evaluate(async () => {
      const m = chrome.runtime.getManifest();
      return { version: m.version, permissions: m.permissions, handlers: m.content_scripts.map((c) => c.js) };
    });
    expect(self.permissions).toEqual(["storage", "downloads", "offscreen", "activeTab"]);
    expect(self.handlers[0]).toContain("dock.js");
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("chrome-extension://" + extensionId + "/options.html", { waitUntil: "load" });
    await expect(page.locator("#optionsVersion")).toHaveText("v2.0.2");
    await expect(page.locator("#concurrency")).toHaveValue("6");
    await page.close();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

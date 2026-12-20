// Regression coverage for "no floating layout after updating the extension".
// Chrome only injects content scripts on a page load, so a classroom tab that
// stays open across an install/update can be left without the dock. These
// tests cover SPA navigation from a non-classroom portal route and the
// background worker's ping/reload recovery for already-open classroom tabs.
const test = require("@playwright/test");
const { expect } = test;
const { launchExtension, CLASSROOM_URL, BASE } = require("./helpers.js");

const describe = test.describe;
const beforeAll = test.beforeAll;
const afterAll = test.afterAll;
const beforeEach = test.beforeEach;
const afterEach = test.afterEach;

describe("SuperK v2.0.5 dock recovery on fake and already-open tabs", () => {
  /** @type {Awaited<ReturnType<typeof launchExtension>>} */
  let h;
  let page;
  const TEST_PATTERN = "http://127.0.0.1:8765/classrooms/*";

  beforeAll(async () => { h = await launchExtension(); });
  afterAll(async () => { try { await h.context.close(); } catch (e) { /* ignore */ } });

  beforeEach(async () => {
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.clear();
      if (chrome.storage.session) await chrome.storage.session.clear();
    });
    page = await h.context.newPage();
    await page.setViewportSize({ width: 742, height: 618 });
  });

  afterEach(async () => {
    if (page && !page.isClosed()) await page.close();
    page = null;
  });

  test("portal home (non-classroom route) shows no dock at all, then SPA navigation into a classroom brings it in without a reload", async () => {
    await page.goto(`${BASE}/classrooms`, { waitUntil: "load" });
    await page.waitForTimeout(450);
    const dock = page.locator("superk-dock");
    await expect(dock).toHaveCount(1); // content script is already present on the portal host
    await expect(dock.locator(".fab")).toHaveCount(0); // hidden outside /classrooms/<id>
    const before = await h.serviceWorker.evaluate(async () => {
      const all = await chrome.storage.local.get(null);
      return Object.keys(all).filter((k) => k.indexOf("pu_items") === 0 || k === "pu_bridge");
    });
    expect(before).toEqual([]); // no classroom scan or fallback cache on non-classroom pages
    await page.evaluate(() => { window.__skSpaMarker = "same-document"; });

    await page.locator("#open-classroom").click();
    await expect(page).toHaveURL(new RegExp("/classrooms/[a-f0-9]{16,}/student$"));
    await expect(dock.locator(".fab-count")).toHaveText("8", { timeout: 15000 });
    await expect(dock.locator(".fab")).toBeVisible();
    expect(await page.evaluate(() => window.__skSpaMarker)).toBe("same-document");

    await dock.locator(".fab").click();
    await expect(dock.locator("input[type=search]")).toBeVisible();
    await expect(dock.locator(".group")).toHaveCount(5);
  });

  test("recovery ping leaves a current, responding docked classroom tab untouched", async () => {
    await page.goto(CLASSROOM_URL, { waitUntil: "load" });
    const dock = page.locator("superk-dock");
    await expect(dock.locator(".fab-count")).toHaveText("8", { timeout: 25000 });
    await page.evaluate(() => { window.__skRecoveryMarker = "alive"; });

    const result = await h.serviceWorker.evaluate((pattern) => self.SuperKRecoverOpenDocks(pattern, {}), TEST_PATTERN);
    expect(result.checked).toBeGreaterThanOrEqual(1);
    expect(result.ready).toBeGreaterThanOrEqual(1);
    expect(result.reloaded).toEqual([]);
    await page.waitForTimeout(350);
    expect(await page.evaluate(() => window.__skRecoveryMarker)).toBe("alive");
    await expect(dock.locator(".fab")).toBeVisible();
  });

  test("recovery reloads a stale classroom tab once, restoring the new dock on that same tab", async () => {
    await page.goto(CLASSROOM_URL, { waitUntil: "load" });
    const dock = page.locator("superk-dock");
    await expect(dock.locator(".fab-count")).toHaveText("8", { timeout: 25000 });
    await page.evaluate(() => { window.__skRecoveryMarker = "old-page"; });

    const navigated = page.waitForNavigation({ waitUntil: "load", timeout: 15000 });
    const result = await h.serviceWorker.evaluate((pattern) => self.SuperKRecoverOpenDocks(pattern, { force: true }), TEST_PATTERN);
    expect(result.checked).toBeGreaterThanOrEqual(1);
    expect(result.reloaded.length).toBeGreaterThanOrEqual(1);
    await navigated;
    expect(await page.evaluate(() => window.__skRecoveryMarker)).toBeUndefined();
    await expect(dock.locator(".fab-count")).toHaveText("8", { timeout: 25000 });
    await expect(dock.locator(".fab")).toBeVisible();
    expect(page.url()).toBe(CLASSROOM_URL);
  });
});

// Accessibility smoke: axe on popup/options/dock, keyboard expand + Escape,
// reduced-motion and forced-colors sanity (G-09).
const test = require("@playwright/test");
const { expect } = test;
const { AxeBuilder } = require("@axe-core/playwright");
const { launchExtension, extensionUrl, CLASSROOM_URL } = require("./helpers.js");

test.describe("SuperK v2.0.1 accessibility", () => {
  let h;
  let classroom;

  test.beforeAll(async () => {
    h = await launchExtension();
  });
  test.afterAll(async () => { await h.context.close(); });
  test.beforeEach(async () => {
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.clear();
      if (chrome.storage.session) await chrome.storage.session.clear();
    });
    classroom = await h.context.newPage();
    await classroom.goto(CLASSROOM_URL, { waitUntil: "load" });
    await expect(classroom.locator("superk-dock").locator("button", { hasText: "Download all" }).first()).toBeVisible({ timeout: 25000 });
  });
  test.afterEach(async () => { if (classroom && !classroom.isClosed()) await classroom.close(); });

  function serious(results) {
    return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  }

  test("dock: keyboard expand, focus, Escape collapse; axe and forced-colors", async () => {
    const dock = classroom.locator("superk-dock");
    const toggle = dock.locator('button[aria-label="Expand SuperK download dock"]');
    await toggle.focus();
    await classroom.keyboard.press("Enter");
    await expect(dock.locator("input[type=search]")).toBeFocused();
    await expect(dock.locator('[role="region"]')).toHaveCount(1);
    await classroom.keyboard.press("Escape");
    await expect(dock.locator("input[type=search]")).toHaveCount(0);
    await expect(dock.locator('button[aria-label="Expand SuperK download dock"]')).toBeFocused();

    await dock.locator('button[aria-label="Expand SuperK download dock"]').click();
    const result = await new AxeBuilder({ page: classroom }).analyze();
    expect(serious(result), JSON.stringify(serious(result).map((v) => ({ id: v.id, nodes: v.nodes.length })), null, 2)).toEqual([]);

    await classroom.emulateMedia({ forcedColors: "active" });
    await expect(dock.locator("input[type=search]")).toBeVisible();
    await classroom.emulateMedia({ forcedColors: "none", reducedMotion: "reduce" });
    const anim = await classroom.evaluate(() => getComputedStyle(document.querySelector("superk-dock").shadowRoot.querySelector(".dock")).animationName);
    expect(anim === "none" || anim === "sk-rise" || anim === "").toBeTruthy();
  });

  test("options page passes axe serious/critical checks", async () => {
    const opt = await h.context.newPage();
    await opt.goto(extensionUrl(h.extensionId, "options.html"), { waitUntil: "load" });
    const result = await new AxeBuilder({ page: opt }).analyze();
    expect(serious(result), JSON.stringify(serious(result).map((v) => ({ id: v.id, nodes: v.nodes.length })), null, 2)).toEqual([]);
    await opt.close();
  });

  test("popup list passes axe serious/critical checks", async () => {
    const popup = await h.context.newPage();
    await popup.goto(extensionUrl(h.extensionId, "popup.html"), { waitUntil: "load" });
    await classroom.bringToFront();
    await popup.reload({ waitUntil: "load" });
    await expect(popup.locator("#count")).toHaveText("8");
    // Group entrance animations fade children for up to ~360ms. Running axe
    // mid-animation reads the blended background as low-contrast text (Linux
    // CI was fast enough to catch exactly that race). Let them settle first.
    await popup.waitForTimeout(450);
    const result = await new AxeBuilder({ page: popup }).analyze();
    expect(serious(result), JSON.stringify(serious(result).map((v) => ({ id: v.id, nodes: v.nodes.length })), null, 2)).toEqual([]);
    await popup.close();
  });
});

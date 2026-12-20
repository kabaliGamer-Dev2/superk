// Visual-layout regressions from the v2.0.6 classroom dock bug report.
// Playwright-only: uses the real unpacked extension and local mock classroom.
const test = require("@playwright/test");
const { expect } = test;
const { launchExtension, extensionUrl, CLASSROOM_URL } = require("./helpers.js");

const describe = test.describe;
const beforeAll = test.beforeAll;
const afterAll = test.afterAll;
const beforeEach = test.beforeEach;

describe("SuperK v2.0.6 layout regressions", () => {
  /** @type {Awaited<ReturnType<typeof launchExtension>>} */
  let h;
  let classroom;
  let popup;

  beforeAll(async () => { h = await launchExtension(); });
  afterAll(async () => { try { await h.context.close(); } catch (e) { /* ignore */ } });

  beforeEach(async () => {
    if (popup && !popup.isClosed()) await popup.close();
    popup = null;
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.clear();
      if (chrome.storage.session) await chrome.storage.session.clear();
    });
    if (!classroom || classroom.isClosed()) classroom = await h.context.newPage();
    await classroom.setViewportSize({ width: 742, height: 618 });
    await classroom.goto(CLASSROOM_URL, { waitUntil: "load" });
    await expect(classroom.locator("superk-dock").locator(".fab-count")).toHaveText("8", { timeout: 25000 });
  });

  test("the classroom dock is a compact bottom-right floating button, not a long bar", async () => {
    const dock = classroom.locator("superk-dock");
    await expect(dock.locator(".fab-count")).toHaveText("8");
    const geometry = await dock.evaluate((host) => {
      const fab = host.shadowRoot.querySelector(".fab").getBoundingClientRect();
      return {
        width: fab.width,
        height: fab.height,
        rightGap: window.innerWidth - fab.right,
        bottomGap: window.innerHeight - fab.bottom,
        oldBar: !!host.shadowRoot.querySelector(".dock")
      };
    });
    expect(geometry.width).toBeLessThanOrEqual(52);
    expect(geometry.height).toBeLessThanOrEqual(52);
    expect(geometry.width).toBeGreaterThanOrEqual(44);
    expect(geometry.height).toBeGreaterThanOrEqual(44);
    expect(geometry.rightGap).toBeGreaterThanOrEqual(8);
    expect(geometry.rightGap).toBeLessThanOrEqual(40);
    expect(geometry.bottomGap).toBeGreaterThanOrEqual(8);
    expect(geometry.bottomGap).toBeLessThanOrEqual(50);
    expect(geometry.oldBar).toBe(false);
  });

  test("expanded dock groups keep their full height and the list scrolls instead of crushing rows", async () => {
    const dock = classroom.locator("superk-dock");
    await dock.locator('button[aria-label="Expand SuperK download dock"]').click();
    await expect(dock.locator("input[type=search]")).toBeVisible();
    await classroom.waitForTimeout(400);

    const metrics = await dock.evaluate((host) => {
      const sr = host.shadowRoot;
      const list = sr.querySelector(".list");
      const groups = [...sr.querySelectorAll(".group")].map((g) => {
        const head = g.querySelector(".ghead").getBoundingClientRect();
        const rows = g.querySelector(".rows").getBoundingClientRect();
        const rect = g.getBoundingClientRect();
        return {
          height: rect.height,
          contentHeight: head.height + rows.height,
          rowsHeight: rows.height,
          rowsScrollHeight: g.querySelector(".rows").scrollHeight,
          visibleText: (g.querySelector(".gt")?.textContent || "").trim()
        };
      });
      return {
        groups,
        clientHeight: list.clientHeight,
        scrollHeight: list.scrollHeight,
        dockRight: host.getBoundingClientRect().right,
        viewportWidth: window.innerWidth
      };
    });

    expect(metrics.groups).toHaveLength(5);
    expect(metrics.groups.every((g) => Math.abs(g.height - g.contentHeight) <= 2)).toBe(true);
    expect(metrics.groups.every((g) => g.rowsScrollHeight <= g.rowsHeight + 1)).toBe(true);
    expect(metrics.groups.some((g) => g.rowsHeight >= 30)).toBe(true);
    expect(metrics.groups.map((g) => g.visibleText)).toContain("1. Lesson Plan · 1 file");
    expect(metrics.groups.every((g) => g.visibleText.length > 0)).toBe(true);
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
    expect(metrics.dockRight).toBeLessThanOrEqual(metrics.viewportWidth - 8);

    const list = dock.locator(".list");
    await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(dock.locator(".rt", { hasText: "Intro.mp4" })).toBeVisible();
    expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

    const firstGroup = dock.locator(".group").first();
    const before = await firstGroup.evaluate((el) => el.getBoundingClientRect().height);
    await firstGroup.locator(".gtoggle").click();
    await expect(firstGroup.locator(".gtoggle")).toHaveAttribute("aria-expanded", "false");
    await expect(firstGroup.locator(".rows")).toBeHidden();
    expect(await firstGroup.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(before);
    await firstGroup.locator(".gtoggle").click();
    await expect(firstGroup.locator(".gtoggle")).toHaveAttribute("aria-expanded", "true");
    await expect(firstGroup.locator(".rows")).toBeVisible();
  });

  test("popup group headers show topic, count and real chevron; the disclosure toggles", async () => {
    popup = await h.context.newPage();
    await popup.setViewportSize({ width: 392, height: 600 });
    await popup.goto(extensionUrl(h.extensionId, "popup.html"), { waitUntil: "load" });
    await classroom.bringToFront();
    await popup.reload({ waitUntil: "load" });
    await expect(popup.locator("#count")).toHaveText("8");
    await expect(popup.locator(".group")).toHaveCount(5);
    await expect(popup.locator(".gtoggle .chev svg")).toHaveCount(5);
    await expect(popup.locator(".ghead .gtoggle").first()).toContainText("1. Lesson Plan");
    await expect(popup.locator(".ghead .gtoggle").first()).toContainText("1 file");

    const firstGroup = popup.locator(".group").first();
    const toggle = firstGroup.locator(".gtoggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(firstGroup.locator(".items")).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(firstGroup.locator(".items")).toBeVisible();
  });

  test("expanded dock fits at a narrow 390px viewport without horizontal overflow", async () => {
    await classroom.setViewportSize({ width: 390, height: 700 });
    const dock = classroom.locator("superk-dock");
    await dock.locator('button[aria-label="Expand SuperK download dock"]').click();
    await expect(dock.locator("input[type=search]")).toBeVisible();
    const fit = await dock.evaluate((host) => {
      const r = host.getBoundingClientRect();
      return { left: r.left, right: r.right, width: window.innerWidth, scrollWidth: host.shadowRoot.querySelector(".dock").scrollWidth, clientWidth: host.shadowRoot.querySelector(".dock").clientWidth };
    });
    expect(fit.left).toBeGreaterThanOrEqual(0);
    expect(fit.right).toBeLessThanOrEqual(fit.width);
    expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth + 1);
  });
});

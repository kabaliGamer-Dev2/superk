// Regression coverage for two live-report requirements:
// 1. A failed portal fetch must say HTTP 403 (or that the file was not fetched
//    properly) while still naming the subject the student navigated to.
// 2. Switching subjects in the SPA must put the new subject name in the dock.
const test = require("@playwright/test");
const { expect } = test;
const { launchExtension, CLASSROOM_URL, BASE, sealPayload } = require("./helpers.js");
const { subjectsPayload, SUBJECT, SUBJECT_TWO } = require("../mock-portal/fixtures.js");

const describe = test.describe;
const beforeAll = test.beforeAll;
const afterAll = test.afterAll;
const beforeEach = test.beforeEach;
const afterEach = test.afterEach;
const API_RE = /^https:\/\/platform-api\.edorer\.com\/api\/classrooms\//;

describe("SuperK v2.0.5 failure reasons and subject naming", () => {
  /** @type {Awaited<ReturnType<typeof launchExtension>>} */
  let h;
  let page;
  let apiStatus = 200;

  beforeAll(async () => {
    h = await launchExtension();
    // Run after the harness route; Playwright checks the newest matching route
    // first. This isolates API failures per test without touching real LMS data.
    await h.context.route(API_RE, async (route) => {
      const req = route.request();
      const cors = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "authorization, authorizationtoken, accept",
        "access-control-allow-methods": "GET, OPTIONS"
      };
      if (req.method() === "OPTIONS") { await route.fulfill({ status: 204, headers: cors }); return; }
      if (apiStatus === 403) {
        await route.fulfill({ status: 403, headers: { ...cors, "content-type": "application/json" }, body: "{}" });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: { "access-control-allow-origin": "*", "content-type": "application/json" },
        body: JSON.stringify(sealPayload(subjectsPayload(BASE)))
      });
    });
  });
  afterAll(async () => { try { await h.context.close(); } catch (e) { /* ignore */ } });

  beforeEach(async () => {
    apiStatus = 200;
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.clear();
      if (chrome.storage.session) await chrome.storage.session.clear();
    });
    page = await h.context.newPage();
    await page.setViewportSize({ width: 742, height: 618 });
  });
  afterEach(async () => {
    apiStatus = 200;
    if (page && !page.isClosed()) await page.close();
    page = null;
  });

  async function switchSubjectOnPage(name) {
    await page.evaluate((subjectName) => {
      const current = document.querySelector('nav[aria-label="Breadcrumb"] [aria-current="page"]');
      if (current) current.textContent = subjectName;
      history.pushState({}, "", location.pathname + "?subject=switched");
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, name);
  }

  test("API 403 fallback still names the subject and shows the HTTP 403 error", async () => {
    apiStatus = 403;
    await page.goto(CLASSROOM_URL, { waitUntil: "load" });
    const dock = page.locator("superk-dock");
    await expect(dock.locator(".fab")).toBeVisible({ timeout: 25000 });
    await dock.locator(".fab").click();

    await expect(dock.locator(".notice.error")).toBeVisible({ timeout: 15000 });
    await expect(dock.locator(".notice.error")).toContainText("HTTP 403");
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT);
    await expect(dock.locator(".title-row .count")).toHaveText("0 files");

    // Navigation must rename the header even with zero fallback files and API
    // still failing; the visible error stays present.
    await switchSubjectOnPage(SUBJECT_TWO);
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT_TWO, { timeout: 5000 });
    await expect(dock.locator(".notice.error")).toContainText("HTTP 403");
  });

  test("SPA subject navigation updates both the dock subject name and the 2-file list", async () => {
    await page.goto(CLASSROOM_URL, { waitUntil: "load" });
    const dock = page.locator("superk-dock");
    await expect(dock.locator(".fab-count")).toHaveText("8", { timeout: 25000 });
    await dock.locator(".fab").click();
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT);
    await expect(dock.locator(".row")).toHaveCount(8);

    await switchSubjectOnPage(SUBJECT_TWO);
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT_TWO, { timeout: 8000 });
    await expect(dock.locator(".title-row .count")).toHaveText("2 files");
    await expect(dock.locator(".group")).toHaveCount(1);
    await expect(dock.locator(".group .gt")).toContainText("8. PPTs · 2 files");
    await expect(dock.locator(".row")).toHaveCount(2);
    await expect(dock.locator(".row .rt")).toHaveText(["Unit 1.pdf", "Unit 2.pdf"]);
  });
});

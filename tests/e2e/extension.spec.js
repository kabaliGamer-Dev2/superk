// End-to-end: the real unpacked extension in Chromium against the local mock
// classroom. No request ever reaches the real Parul LMS.
const test = require("@playwright/test");
const { expect } = test;
const fs = require("fs");
const JSZip = require("../../extension/lib/jszip.min.js");
const { launchExtension, extensionUrl, CLASSROOM_URL, CLASSROOM_ID } = require("./helpers.js");

const describe = test.describe;
const beforeAll = test.beforeAll;
const afterAll = test.afterAll;
const beforeEach = test.beforeEach;

describe("SuperK v2.0.1 unpacked extension", () => {
  /** @type {Awaited<ReturnType<typeof launchExtension>>} */
  let h;
  let classroom;
  let popup;
  const errors = [];

  beforeAll(async () => {
    h = await launchExtension();
    h.context.on("page", (p) => {
      p.on("pageerror", (e) => errors.push("pageerror: " + String(e).slice(0, 400)));
      p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 400)); });
    });
  });

  afterAll(async () => {
    try { await h.context.close(); } catch (e) { /* ignore */ }
  });

  beforeEach(async () => {
    errors.length = 0;
    if (popup && !popup.isClosed()) await popup.close();
    popup = null;
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.clear();
      if (chrome.storage.session) await chrome.storage.session.clear();
    });
    if (!classroom || classroom.isClosed()) classroom = await h.context.newPage();
    await classroom.goto(CLASSROOM_URL, { waitUntil: "load" });
    await expect(classroom.locator("superk-dock").locator("button", { hasText: "Download all" }).first()).toBeVisible({ timeout: 25000 });
  });

  async function jobState() {
    return await h.serviceWorker.evaluate(async () => (await chrome.storage.local.get("pu_job")).pu_job || null);
  }

  async function waitDone() {
    await expect.poll(async () => (await jobState()) && (await jobState()).phase, { timeout: 45000 }).toBe("done");
    return await jobState();
  }

  test("dock: all live file types are detected, zipped and land on disk", async () => {
    const dock = classroom.locator("superk-dock");
    await expect(dock).toContainText("8 files");
    await expect(dock.locator("input[type=search]")).toHaveCount(0);
    await dock.locator('button[aria-label="Expand SuperK download dock"]').click();
    await expect(dock.locator("input[type=search]")).toBeVisible();
    await expect(dock.locator(".row")).toHaveCount(8);
    await expect(dock.locator(".topic-zip")).toHaveCount(5);
    await expect(dock).toContainText("Unit 1.pptx");
    await expect(dock).toContainText("Intro.mp4");
    await expect(dock).toContainText("Independent student tool · Personal study use");

    await dock.locator("button", { hasText: "Download all" }).first().click();
    const job = await waitDone();
    expect(job.kind).toBe("zip");
    expect(job.ok).toBe(8);
    expect(job.fail).toBe(0);
    expect(job.zipName).toBe("Parul/Discrete Mathematics.zip");
    const dl = await h.serviceWorker.evaluate(async (id) => (await chrome.downloads.search({ id }))[0] || null, job.downloadId);
    expect(dl).toBeTruthy();
    expect(dl.state).toBe("complete");
    expect(fs.existsSync(dl.filename)).toBe(true);
    const zip = await JSZip.loadAsync(fs.readFileSync(dl.filename));
    const entries = Object.keys(zip.files).filter((k) => !k.endsWith("/"));
    expect(entries.length).toBe(8);
    expect(entries).toEqual(expect.arrayContaining([
      "8. PPTs/Unit 1.pptx", "8. PPTs/Unit 2.pptx",
      "6. Assignments/Assignment 1.docx", "6. Assignments/Assignment 2.docx",
      "5. Lecture Notes/Unit 1.pdf", "5. Lecture Notes/Unit 2.pdf",
      "1. Lesson Plan/Lesson Plan.xlsx", "9. Videos/Intro.mp4"
    ]));
    expect((await zip.file("8. PPTs/Unit 1.pptx").async("nodebuffer")).subarray(0, 2).toString("binary")).toBe("PK");
    expect((await zip.file("9. Videos/Intro.mp4").async("nodebuffer")).subarray(4, 8).toString("ascii")).toBe("ftyp");
    const history = await h.serviceWorker.evaluate(async () => (await chrome.storage.local.get("pu_history")).pu_history || {});
    expect(Object.keys(history).length).toBe(8);
    await expect(dock).toContainText("Saved Parul/Discrete Mathematics.zip");
  });

  test("popup: cached subject list, search, per-topic ZIP and downloaded markers", async () => {
    popup = await h.context.newPage();
    await popup.goto(extensionUrl(h.extensionId, "popup.html"), { waitUntil: "load" });
    await classroom.bringToFront();
    await popup.reload({ waitUntil: "load" });
    await expect(popup.locator("#count")).toHaveText("8");
    await expect(popup.locator("#classLine")).toContainText(CLASSROOM_ID);
    await expect(popup.locator(".item")).toHaveCount(8);
    await expect(popup.locator(".topic-zip")).toHaveCount(5);

    await popup.locator("#q").fill("Assignment");
    await expect(popup.locator(".item")).toHaveCount(2);
    await expect(popup.locator(".group")).toHaveCount(1);
    await popup.locator("#q").fill("");
    await expect(popup.locator(".item")).toHaveCount(8);

    const group = popup.locator(".group").filter({ hasText: "6. Assignments" });
    await group.locator(".topic-zip").click();
    const job = await waitDone();
    expect(job.kind).toBe("zip");
    expect(job.ok).toBe(2);
    expect(job.subject).toContain("Discrete Mathematics_6. Assignments");
    expect(job.zipName).toContain("6. Assignments");
    await expect(popup.locator(".hist")).toHaveCount(2);
    await expect(popup.locator("#progressLabel")).toContainText("Saved");
    await expect(popup.locator("#showFolder")).toBeVisible();
  });

  test("options: defaults load, settings persist, history/cache clear and reset work", async () => {
    const opt = await h.context.newPage();
    await opt.goto(extensionUrl(h.extensionId, "options.html"), { waitUntil: "load" });
    await expect(opt.locator("#optionsVersion")).toHaveText("v2.0.1");
    await expect(opt.locator("#dockEnabled")).toBeChecked();
    await expect(opt.locator("#concurrency")).toHaveValue("6");
    await expect(opt.locator("#dispatchGapMs")).toHaveValue("0");
    await expect(opt.locator("#skipDownloaded")).not.toBeChecked();

    await opt.locator("#concurrency").fill("4");
    await opt.locator("#dispatchGapMs").fill("50");
    await opt.locator("#skipDownloaded").check();
    await opt.locator("#saveSettings").click();
    await expect(opt.locator("#settingsStatus")).toHaveText("Settings saved.");
    const saved = await h.serviceWorker.evaluate(async () => (await chrome.storage.local.get("pu_settings")).pu_settings);
    expect(saved.concurrency).toBe(4);
    expect(saved.dispatchGapMs).toBe(50);
    expect(saved.skipDownloaded).toBe(true);

    await opt.reload({ waitUntil: "load" });
    await expect(opt.locator("#concurrency")).toHaveValue("4");
    await expect(opt.locator("#dispatchGapMs")).toHaveValue("50");
    await expect(opt.locator("#skipDownloaded")).toBeChecked();

    await opt.locator("#copyDiagnostics").click();
    await expect(opt.locator("#actionStatus")).toContainText("Diagnostics copied");

    // Create a history entry, then prove the clear-history action removes only history.
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.set({ pu_history: { "http://127.0.0.1:8765/pdf/unit1.pdf": { name: "Unit 1", at: 1 } }, pu_items_stale: [] });
    });
    await opt.locator("#clearHistory").click();
    await expect.poll(async () => h.serviceWorker.evaluate(async () => !!(await chrome.storage.local.get("pu_history")).pu_history)).toBe(false);
    const stillSettings = await h.serviceWorker.evaluate(async () => (await chrome.storage.local.get("pu_settings")).pu_settings || null);
    expect(stillSettings && stillSettings.concurrency).toBe(4);

    await opt.locator("#clearCache").click();
    await expect.poll(async () => h.serviceWorker.evaluate(async () => !!(await chrome.storage.local.get("pu_items_stale")).pu_items_stale)).toBe(false);

    await opt.locator("#resetSettings").click();
    await expect(opt.locator("#concurrency")).toHaveValue("6");
    const reset = await h.serviceWorker.evaluate(async () => (await chrome.storage.local.get("pu_settings")).pu_settings);
    expect(reset).toEqual({ schema: 1, dockEnabled: true, concurrency: 6, dispatchGapMs: 0, skipDownloaded: false });
    await opt.close();
  });

  test("runtime: no unexpected console errors or page exceptions across the run", async () => {
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

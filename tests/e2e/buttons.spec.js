// Interaction audit: every classroom-dock and popup selection control must do
// what its label says, and the floating panel must stay attached to the bottom
// edge on short screens / above page widgets docked at the bottom.
const test = require("@playwright/test");
const { expect } = test;
const { launchExtension, extensionUrl, CLASSROOM_URL } = require("./helpers.js");

const describe = test.describe;
const beforeAll = test.beforeAll;
const afterAll = test.afterAll;
const beforeEach = test.beforeEach;
const afterEach = test.afterEach;

describe("SuperK v2.0.6 button and bottom-layout rules", () => {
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

  afterEach(async () => {
    if (popup && !popup.isClosed()) await popup.close();
    popup = null;
  });

  async function openDock() {
    const dock = classroom.locator("superk-dock");
    await dock.locator('button[aria-label="Expand SuperK download dock"]').click();
    await expect(dock.locator("input[type=search]")).toBeVisible();
    await classroom.waitForTimeout(320);
    return dock;
  }

  async function openPopup() {
    popup = await h.context.newPage();
    await popup.setViewportSize({ width: 392, height: 600 });
    await popup.goto(extensionUrl(h.extensionId, "popup.html"), { waitUntil: "load" });
    await classroom.bringToFront();
    await popup.reload({ waitUntil: "load" });
    await expect(popup.locator("#count")).toHaveText("8");
    return popup;
  }

  async function jobState() {
    return await h.serviceWorker.evaluate(async () => (await chrome.storage.local.get("pu_job")).pu_job || null);
  }

  test("dock Close returns to the floating button, never hides it for the session, and Escape does the same", async () => {
    const dock = classroom.locator("superk-dock");
    await openDock();
    await expect(dock.locator('button[aria-label="Hide SuperK dock for this browser session"]')).toHaveCount(0);
    const close = dock.locator('button[aria-label="Close SuperK download panel"]');
    await expect(close).toBeVisible();
    await expect(dock.locator(".fab")).toHaveCount(0);

    await close.click();
    await expect(dock.locator(".fab")).toBeVisible();
    await expect(dock.locator(".fab")).toBeFocused();
    await expect(dock.locator(".dock")).toHaveCount(0);
    const flag = await h.serviceWorker.evaluate(async () => {
      if (!chrome.storage.session) return null;
      const raw = await chrome.storage.session.get("pu_dock_dismissed");
      return raw.pu_dock_dismissed == null ? null : raw.pu_dock_dismissed;
    });
    expect(flag).toBeNull();

    // Reloading after closing must still show the corner button.
    await classroom.reload({ waitUntil: "load" });
    await expect(dock.locator(".fab-count")).toHaveText("8", { timeout: 25000 });
    await expect(dock.locator(".fab")).toBeVisible();

    // A v2.0.2 user could still have the old session-long hide flag set.
    await h.serviceWorker.evaluate(async () => {
      if (chrome.storage.session) await chrome.storage.session.set({ pu_dock_dismissed: true });
    });
    await classroom.reload({ waitUntil: "load" });
    await expect(dock.locator(".fab-count")).toHaveText("8", { timeout: 25000 });
    await expect(dock.locator(".fab")).toBeVisible();
    await expect.poll(async () => h.serviceWorker.evaluate(async () => {
      if (!chrome.storage.session) return true;
      const raw = await chrome.storage.session.get("pu_dock_dismissed");
      return raw.pu_dock_dismissed == null;
    })).toBe(true);

    await dock.locator(".fab").click();
    await expect(dock.locator("input[type=search]")).toBeVisible();
    await classroom.keyboard.press("Escape");
    await expect(dock.locator(".fab")).toBeFocused();
    await expect(dock.locator("input[type=search]")).toHaveCount(0);
  });

  test("dock panel stays inside the viewport, truly bottom-anchored, and clears a bottom-docked page bar", async () => {
    const dock = classroom.locator("superk-dock");
    await openDock();
    const plain = await dock.evaluate((host) => {
      const r = host.shadowRoot.querySelector(".dock").getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: r.height, vh: window.innerHeight, vw: window.innerWidth };
    });
    expect(plain.top).toBeGreaterThanOrEqual(12);
    expect(plain.bottom).toBeLessThanOrEqual(plain.vh - 10);
    expect(plain.bottom).toBeGreaterThanOrEqual(plain.vh - 24);
    expect(plain.height).toBeLessThanOrEqual(Math.ceil(plain.vh * 0.72) + 1);

    await classroom.keyboard.press("Escape");
    await classroom.evaluate(() => {
      const bar = document.createElement("div");
      bar.id = "fake-fixed-footer";
      bar.textContent = "LMS bottom bar";
      bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:88px;background:#e0d8c1;z-index:1000";
      document.body.appendChild(bar);
      window.dispatchEvent(new Event("resize"));
    });
    await classroom.waitForTimeout(220);
    await openDock();
    const besideBar = await dock.evaluate((host) => {
      const r = host.shadowRoot.querySelector(".dock").getBoundingClientRect();
      const footer = document.querySelector("#fake-fixed-footer").getBoundingClientRect();
      const foot = host.shadowRoot.querySelector(".foot").getBoundingClientRect();
      return {
        top: r.top, bottom: r.bottom, height: r.height, vh: window.innerHeight,
        footerTop: footer.top, lift: parseFloat(getComputedStyle(host).getPropertyValue("--sk-lift")) || 0,
        footBottom: foot.bottom
      };
    });
    expect(besideBar.lift).toBeGreaterThan(60);
    expect(besideBar.top).toBeGreaterThanOrEqual(8);
    expect(besideBar.height).toBeLessThanOrEqual(Math.ceil(besideBar.vh * 0.72) + 1);
    expect(besideBar.bottom).toBeLessThanOrEqual(besideBar.footerTop - 4);
    expect(besideBar.footBottom).toBeLessThanOrEqual(besideBar.bottom + 1);

    // A shorter laptop viewport should still leave every footer action on-screen.
    await classroom.keyboard.press("Escape");
    await classroom.evaluate(() => { document.querySelector("#fake-fixed-footer")?.remove(); });
    await classroom.setViewportSize({ width: 742, height: 500 });
    await classroom.waitForTimeout(250);
    await openDock();
    const short = await dock.evaluate((host) => {
      const root = host.shadowRoot;
      const r = root.querySelector(".dock").getBoundingClientRect();
      const foot = root.querySelector(".foot").getBoundingClientRect();
      const footBtn = root.querySelector("#dock-download-selected").getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: r.height, vh: window.innerHeight, footBottom: foot.bottom, btnBottom: footBtn.bottom };
    });
    expect(short.top).toBeGreaterThanOrEqual(8);
    expect(short.bottom).toBeLessThanOrEqual(short.vh - 8);
    expect(short.footBottom).toBeLessThanOrEqual(short.bottom);
    expect(short.btnBottom).toBeLessThanOrEqual(short.bottom);
    expect(short.height).toBeLessThanOrEqual(Math.ceil(short.vh * 0.72) + 1);
  });

  test("dock checkboxes, Select all and Clear follow the visible result set", async () => {
    const dock = await openDock();
    const rows = dock.locator(".row");
    const cb = rows.first().locator('input[type="checkbox"]');
    const sel = dock.locator(".foot .sel");
    const downloadSel = dock.locator("#dock-download-selected");

    await expect(rows).toHaveCount(8);
    await expect(cb).toBeChecked();
    await expect(sel).toHaveText("8 selected");
    await expect(downloadSel).toBeEnabled();

    await cb.click();
    await expect(cb).not.toBeChecked();
    await expect(sel).toHaveText("7 selected");
    await cb.click();
    await expect(cb).toBeChecked();
    await expect(sel).toHaveText("8 selected");

    await dock.locator('input[type="search"]').fill("Assignments");
    await expect(rows).toHaveCount(2);
    await dock.locator('button[aria-label="Clear selection"]').click();
    await expect(sel).toHaveText("0 selected");
    await expect(downloadSel).toBeDisabled();

    await dock.locator('button[aria-label="Select all matching files"]').click();
    await expect(sel).toHaveText("2 selected");
    await expect(downloadSel).toBeEnabled();

    await dock.locator('input[type="search"]').fill("");
    await expect(rows).toHaveCount(8);
    await expect(sel).toHaveText("2 selected");
    await dock.locator('button[aria-label="Select all matching files"]').click();
    await expect(sel).toHaveText("8 selected");
    await expect(rows.locator('input[type="checkbox"]')).toHaveCount(8);
  });

  test("dock Download selected starts exactly the ticked files and records their completion", async () => {
    const dock = await openDock();
    await dock.locator('button[aria-label="Clear selection"]').click();
    await expect(dock.locator(".foot .sel")).toHaveText("0 selected");
    await dock.locator('input[type="checkbox"][aria-label="Select Lesson Plan.xlsx"]').click();
    await dock.locator('input[type="checkbox"][aria-label="Select Unit 1.pdf"]').click();
    await expect(dock.locator(".foot .sel")).toHaveText("2 selected");
    await dock.locator("#dock-download-selected").click();
    await expect.poll(async () => {
      const j = await jobState();
      return j && j.phase;
    }, { timeout: 45000 }).toBe("done");
    const job = await jobState();
    expect(job.kind).toBe("many");
    expect(job.total).toBe(2);
    expect(job.ok).toBe(2);
    expect(job.fail).toBe(0);
    await expect(dock.locator(".title-row .subject")).toHaveText("Discrete Mathematics");
    await expect(dock.locator(".title-row .count")).toHaveText("8 files");
    await expect(dock.locator(".job-status")).toContainText("Completed 2/2 file(s)");
    const history = await h.serviceWorker.evaluate(async () => (await chrome.storage.local.get("pu_history")).pu_history || {});
    expect(Object.values(history).map((h) => h.name).sort()).toEqual(["Lesson Plan.xlsx", "Unit 1.pdf"]);
  });

  test("dock list actions disable while a job is active and partial failure shows the file, HTTP 403 and Retry failed", async () => {
    const dock = await openDock();
    const fakeActive = {
      id: "zip-active-test", kind: "zip", source: "dock", subject: "Discrete Mathematics",
      phase: "fetch", done: 3, total: 8, ok: 3, fail: 0, bytesDone: 10, bytesTotal: 100, updatedAt: Date.now()
    };
    await h.serviceWorker.evaluate(async (job) => {
      await chrome.storage.local.set({ pu_job: job });
    }, fakeActive);
    await expect(dock.locator("button", { hasText: "Cancel" })).toBeVisible();
    await expect(dock.locator(".ghead .topic-zip").first()).toBeDisabled();
    await expect(dock.locator(".row .row-dl").first()).toBeDisabled();
    await expect(dock.locator("#dock-download-selected")).toBeDisabled();
    await expect(dock.locator('input[type="search"]')).toBeEnabled();
    await expect(dock.locator('button[aria-label="Select all matching files"]')).toBeEnabled();
    await expect(dock.locator('button[aria-label="Clear selection"]')).toBeEnabled();

    const failed = [{
      url: "http://127.0.0.1:8765/files/Assignment1.docx", title: "Assignment 1", display: "Assignment 1.docx",
      topic: "6. Assignments", subject: "Discrete Mathematics", status: "failed", error: "HTTP 403", httpStatus: 403
    }];
    await h.serviceWorker.evaluate(async (item) => {
      await chrome.storage.local.set({
        pu_job: {
          id: "zip-partial-test", kind: "zip", source: "dock", subject: "Discrete Mathematics",
          phase: "done", done: 8, total: 8, ok: 7, fail: 1, zipName: "Parul/Discrete Mathematics.zip",
          downloadId: 4242, updatedAt: Date.now()
        },
        pu_job_items: { jobId: "zip-partial-test", kind: "zip", subject: "Discrete Mathematics", total: 8, failedCount: 1, items: item }
      });
    }, failed);
    const retry = dock.locator("button", { hasText: "Retry failed" });
    await expect(retry).toBeVisible();
    await expect(dock.locator("button", { hasText: "Show folder" })).toBeVisible();
    const failure = dock.locator(".failures");
    await expect(failure.locator(".failures-title")).toHaveText("1 file could not be downloaded");
    await expect(failure.locator(".failure-name")).toHaveText("Assignment 1.docx");
    await expect(failure.locator(".failure-why")).toHaveText("HTTP 403 — access denied");
    // A successful job hides after 8s; a partially failed one must stay so Retry is reachable.
    await classroom.waitForTimeout(8300);
    await expect(retry).toBeVisible();
    await expect(retry).toBeEnabled();
    await expect(failure.locator(".failure-why")).toBeVisible();
  });

  test("popup checkbox, row click, filtered Select all, Clear and Download selected agree", async () => {
    const p = await openPopup();
    const rows = p.locator(".item");
    await expect(rows).toHaveCount(8);
    const first = rows.first();
    const cb = first.locator('input[type="checkbox"]');
    const selCount = p.locator("#selCount");
    const downloadSel = p.locator("#downloadSel");

    await expect(cb).toBeChecked();
    await expect(selCount).toHaveText("8");
    await cb.click();
    await expect(cb).not.toBeChecked();
    await expect(selCount).toHaveText("7");
    await cb.click();
    await expect(cb).toBeChecked();
    await expect(selCount).toHaveText("8");

    await first.locator(".meta").click();
    await expect(cb).not.toBeChecked();
    await expect(selCount).toHaveText("7");
    await first.locator(".meta").click();
    await expect(cb).toBeChecked();
    await expect(selCount).toHaveText("8");

    await p.locator("#q").fill("Assignment");
    await expect(rows).toHaveCount(2);
    await p.locator("#clear").click();
    await expect(selCount).toHaveText("0");
    await expect(downloadSel).toBeDisabled();

    await p.locator("#selectAll").click();
    await expect(selCount).toHaveText("2");
    await expect(downloadSel).toBeEnabled();
    await p.locator("#q").fill("");
    await expect(rows).toHaveCount(8);
    await expect(selCount).toHaveText("2");
    await expect(rows.locator('input[type="checkbox"]:checked')).toHaveCount(2);

    await p.locator("#selectAll").click();
    await expect(selCount).toHaveText("8");
    await expect(rows.locator('input[type="checkbox"]:checked')).toHaveCount(8);
    await p.locator("#clear").click();
    await expect(selCount).toHaveText("0");
    await expect(downloadSel).toBeDisabled();
    await expect(rows.locator('input[type="checkbox"]:checked')).toHaveCount(0);

    // Download buttons disable while a job is active, while selection stays usable.
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.set({ pu_job: { id: "zip-popup-busy", kind: "zip", source: "popup", subject: "Discrete Mathematics", phase: "fetch", done: 1, total: 8, ok: 1, fail: 0, updatedAt: Date.now() } });
    });
    await expect(p.locator("#downloadAll")).toBeDisabled();
    await expect(p.locator(".item .dl").first()).toBeDisabled();
    await expect(p.locator(".topic-zip").first()).toBeDisabled();
    await expect(p.locator(".item input[type=checkbox]").first()).toBeEnabled();
  });

  test("popup failure card shows each failed file with its HTTP 403 or fetch error", async () => {
    const p = await openPopup();
    const failed = [
      { url: "http://127.0.0.1:8765/files/assignment-1.docx", display: "Assignment 1.docx", title: "Assignment 1", topic: "6. Assignments", subject: "Discrete Mathematics", status: "failed", error: "HTTP 403", httpStatus: 403 },
      { url: "http://127.0.0.1:8765/files/assignment-2.docx", display: "Assignment 2.docx", title: "Assignment 2", topic: "6. Assignments", subject: "Discrete Mathematics", status: "failed", error: "Failed to fetch" }
    ];
    await h.serviceWorker.evaluate(async (items) => {
      await chrome.storage.local.set({
        pu_job: {
          id: "zip-popup-failures", kind: "zip", source: "popup", subject: "Discrete Mathematics",
          phase: "done", done: 8, total: 8, ok: 6, fail: 2, zipName: "Parul/Discrete Mathematics.zip",
          downloadId: 4242, updatedAt: Date.now()
        },
        pu_job_items: { jobId: "zip-popup-failures", kind: "zip", subject: "Discrete Mathematics", total: 8, failedCount: 2, items }
      });
    }, failed);
    const box = p.locator("#list .failures");
    await expect(box).toBeVisible();
    await expect(box.locator(".failures-title")).toHaveText("2 files could not be downloaded");
    await expect(box.locator(".failure-name")).toHaveText(["Assignment 1.docx", "Assignment 2.docx"]);
    await expect(box.locator(".failure-why")).toHaveText(["HTTP 403 — access denied", "File was not fetched properly"]);
    await expect(p.locator("#retryFailed")).toBeVisible();
    await expect(p.locator("#retryFailed")).toHaveText("Retry failed (2)");

    // A new job must not inherit the previous job's failure card or Retry count.
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.set({ pu_job: { id: "zip-popup-next", kind: "zip", source: "popup", subject: "Discrete Mathematics", phase: "fetch", done: 1, total: 8, ok: 1, fail: 0, updatedAt: Date.now() } });
    });
    await expect(box).toHaveCount(0);
    await expect(p.locator("#retryFailed")).toBeHidden();
  });

  test("dock Download all shows its skipped-files notice and close/reopen clears it", async () => {
    const dock = await openDock();
    const skipped = await h.serviceWorker.evaluate(async () => {
      const all = await chrome.storage.local.get(null);
      const key = Object.keys(all).find((k) => k.indexOf("pu_items_") === 0);
      const items = key && Array.isArray(all[key]) ? all[key] : [];
      const history = {};
      for (const it of items) {
        const u = new URL(it.url);
        history[u.origin + u.pathname] = { name: String(it.display || it.title || "Document").slice(0, 160), at: Date.now() };
      }
      await chrome.storage.local.set({
        pu_history: history,
        pu_settings: { schema: 1, dockEnabled: true, concurrency: 6, dispatchGapMs: 0, skipDownloaded: true }
      });
      return items.length;
    });
    expect(skipped).toBe(10); // two mock subjects in history: 8 Discrete Mathematics + 2 Operating Systems
    await dock.locator("button", { hasText: "Download all" }).first().click();
    const notice = dock.locator(".notice");
    await expect(notice).toContainText("already marked as downloaded");
    await expect(notice).toBeVisible();

    await dock.locator('button[aria-label="Close SuperK download panel"]').click();
    await expect(dock.locator(".fab")).toBeVisible();
    await dock.locator(".fab").click();
    await expect(dock.locator(".notice")).toHaveCount(0);
  });
});

// UI state reported after v2.0.5: the dock must not borrow the first subject's
// name/count on the classroom subject list, the subject heading must stay
// visible while download status/failure cards are shown, and the popup must
// not show a default subject count or another subject's stale failure.
const test = require("@playwright/test");
const { expect } = test;
const { launchExtension, extensionUrl, CLASSROOM_URL } = require("./helpers.js");
const { SUBJECT, SUBJECT_TWO } = require("../mock-portal/fixtures.js");

const describe = test.describe;
const beforeAll = test.beforeAll;
const afterAll = test.afterAll;
const beforeEach = test.beforeEach;
const afterEach = test.afterEach;

describe("SuperK subject and job state in the dock and popup", () => {
  /** @type {Awaited<ReturnType<typeof launchExtension>>} */
  let h;
  let classroom;
  let popup;
  let pageErrors = [];

  beforeAll(async () => {
    h = await launchExtension();
  });
  afterAll(async () => { try { await h.context.close(); } catch (e) { /* ignore */ } });

  beforeEach(async () => {
    pageErrors = [];
    if (popup && !popup.isClosed()) await popup.close();
    popup = null;
    await h.serviceWorker.evaluate(async () => {
      await chrome.storage.local.clear();
      if (chrome.storage.session) await chrome.storage.session.clear();
    });
    if (!classroom || classroom.isClosed()) {
      classroom = await h.context.newPage();
      classroom.on("pageerror", (e) => pageErrors.push(String(e).slice(0, 300)));
      await classroom.setViewportSize({ width: 1100, height: 760 });
    }
    await classroom.goto(CLASSROOM_URL, { waitUntil: "load" });
    await expect(classroom.locator("superk-dock").locator(".fab-count")).toHaveText("8", { timeout: 25000 });
  });

  afterEach(async () => {
    if (popup && !popup.isClosed()) await popup.close();
    popup = null;
  });

  async function setBreadcrumb(name) {
    await classroom.evaluate((value) => {
      const nav = document.querySelector('nav[aria-label="Breadcrumb"]');
      if (value === null) nav.innerHTML = '<span aria-current="page">Subjects</span>';
      else nav.innerHTML = '<button type="button">Subjects</button><span aria-current="page"></span>';
      if (value !== null) nav.querySelector('[aria-current="page"]').textContent = value;
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, name);
  }

  async function waitStoredCurrent(expected) {
    await expect.poll(async () => h.serviceWorker.evaluate(async () => (await chrome.storage.local.get("pu_current")).pu_current || null), { timeout: 8000 }).toBe(expected);
  }

  async function seedJob(job, items) {
    await h.serviceWorker.evaluate(async ({ jobValue, itemValue }) => {
      const payload = { pu_job: jobValue };
      if (itemValue) payload.pu_job_items = itemValue;
      await chrome.storage.local.set(payload);
    }, { jobValue: job, itemValue: items || null });
  }

  function jobFor(subject, extra) {
    return Object.assign({
      id: "many-ui-test-1", kind: "many", source: "dock", subject: subject,
      phase: "done", done: 2, total: 2, ok: 2, fail: 0, accepted: 2, completed: 2,
      interrupted: 0, rejected: 0, downloading: 0, bytesDone: 0, bytesTotal: 0,
      zipPercent: 0, startedAt: Date.now() - 5000, updatedAt: Date.now(), reason: null,
      error: null, zipName: null, downloadId: null, skipped: 0
    }, extra || {});
  }

  test("dock shows a neutral state on the subject list and the exact count after a subject is chosen", async () => {
    const dock = classroom.locator("superk-dock");
    // Live portal behaviour: the classroom opens on its subject list.
    await setBreadcrumb(null);
    await waitStoredCurrent(null);
    await expect(dock.locator(".fab-count")).toHaveCount(0, { timeout: 5000 });
    await expect(dock.locator(".fab")).toHaveAttribute("title", /choose a subject/i);

    await dock.locator(".fab").click();
    await expect(dock.locator(".title-row .subject")).toHaveText("Choose a subject");
    await expect(dock.locator(".title-row .count")).toHaveText("2 subjects");
    await expect(dock.locator(".row")).toHaveCount(0);
    await expect(dock.locator(".title-row button", { hasText: "Download all" })).toHaveCount(0);
    await expect(dock.locator(".empty")).toContainText("Choose a subject");

    // Opening a subject replaces the neutral prompt with that subject's own
    // name and count (not the first subject's 8).
    await setBreadcrumb(SUBJECT_TWO);
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT_TWO, { timeout: 8000 });
    await expect(dock.locator(".title-row .count")).toHaveText("2 files");
    await expect(dock.locator(".row")).toHaveCount(2);
    await expect(dock.locator(".fab-count")).toHaveCount(0); // expanded panel, not collapsed

    // Returning to the list clears the selection again instead of keeping the
    // previously borrowed subject.
    await setBreadcrumb(null);
    await expect(dock.locator(".title-row .subject")).toHaveText("Choose a subject", { timeout: 8000 });
    await expect(dock.locator(".title-row .count")).toHaveText("2 subjects");
    await expect(dock.locator(".row")).toHaveCount(0);
  });

  test("dock keeps the subject name and count when a finished, failed or legacy-interrupted job is shown", async () => {
    const dock = classroom.locator("superk-dock");
    await dock.locator(".fab").click();
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT);
    await expect(dock.locator(".title-row .count")).toHaveText("8 files");

    // Successful job: status sits in its own banner; the heading stays put.
    await seedJob(jobFor(SUBJECT, { id: "many-ui-done", phase: "done", ok: 8, total: 8, done: 8, completed: 8, accepted: 8 }));
    await expect(dock.locator(".job-status")).toContainText("Completed 8/8 file(s)");
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT);
    await expect(dock.locator(".title-row .count")).toHaveText("8 files");

    // Failed job for this subject: heading stays, failure is in the banner.
    await seedJob(jobFor(SUBJECT, { id: "many-ui-error", phase: "error", reason: "all-failed", error: "USER_CANCELED", ok: 0, completed: 0, fail: 2, interrupted: 2, total: 2, done: 2 }));
    await expect(dock.locator(".job-status.error")).toContainText("All files failed");
    await expect(dock.locator(".job-status.error")).toContainText("Download cancelled");
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT);
    await expect(dock.locator(".title-row .count")).toHaveText("8 files");

    // A legacy interrupted job (stored by an older version) used to replace
    // the heading with "Failed: The download failed".
    await seedJob(jobFor(SUBJECT, { id: "legacy-many-old", phase: "error", reason: "interrupted", error: "SuperK was restarted while this job was running. Please try again.", ok: 0, fail: 22, total: 40, done: 22 }));
    await expect(dock.locator(".job-status.error")).toContainText("Download was interrupted");
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT);
    await expect(dock.locator(".title-row .count")).toHaveText("8 files");

    // Moving to another subject shows that subject's name and files, and the
    // previous subject's failure no longer follows the student there.
    await setBreadcrumb(SUBJECT_TWO);
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT_TWO, { timeout: 8000 });
    await expect(dock.locator(".title-row .count")).toHaveText("2 files");
    await expect(dock.locator(".row")).toHaveCount(2);
    await expect(dock.locator(".job-status")).toHaveCount(0);
    await expect(dock.locator(".failures")).toHaveCount(0);

    // A partial-failure job for the newly selected subject still shows the
    // failure card and Retry failed without losing the heading.
    await seedJob(
      jobFor(SUBJECT_TWO, { id: "zip-ui-partial", kind: "zip", phase: "done", ok: 1, fail: 1, total: 2, done: 2, downloadId: 4242, zipName: "Parul/Operating Systems.zip" }),
      { jobId: "zip-ui-partial", kind: "zip", subject: SUBJECT_TWO, total: 2, failedCount: 1, items: [{ url: "https://x/os2", display: "OS Unit 2.pdf", title: "OS Unit 2", subject: SUBJECT_TWO, topic: "8. PPTs", status: "failed", error: "HTTP 403", httpStatus: 403 }] }
    );
    await expect(dock.locator(".title-row .subject")).toHaveText(SUBJECT_TWO);
    await expect(dock.locator(".title-row .count")).toHaveText("2 files");
    await expect(dock.locator(".job-status")).toContainText("Saved Parul/Operating Systems.zip — 1 file(s), 1 failed");
    await expect(dock.locator(".failures")).toContainText("OS Unit 2.pdf");
    await expect(dock.locator("button", { hasText: "Retry failed" })).toBeVisible();
    await expect(dock.locator("button", { hasText: "Dismiss" })).toBeVisible();
  });

  test("popup has no default subject count on the classroom list and shows each chosen subject's exact count", async () => {
    // The classroom starts on its subject list; no subject is selected.
    await setBreadcrumb(null);
    await waitStoredCurrent(null);
    // A failure left over from another subject must not leak into the popup.
    await seedJob(jobFor(SUBJECT, { id: "popup-old-failure", phase: "error", reason: "interrupted", error: "SuperK was restarted while this job was running. Please try again.", ok: 0, fail: 22, total: 40, done: 22 }));

    popup = await h.context.newPage();
    await popup.setViewportSize({ width: 392, height: 600 });
    await popup.goto(extensionUrl(h.extensionId, "popup.html"), { waitUntil: "load" });
    await classroom.bringToFront();
    await popup.reload({ waitUntil: "load" });

    await expect(popup.locator(".subj")).toHaveCount(2, { timeout: 10000 });
    await expect(popup.locator("#subjects")).toBeVisible();
    await expect(popup.locator("#count")).toHaveText("—");
    await expect(popup.locator(".item")).toHaveCount(0);
    await expect(popup.locator("#list .empty")).toContainText("Pick a subject");
    await expect(popup.locator("#downloadAll")).toBeDisabled();
    await expect(popup.locator("#downloadSel")).toBeDisabled();
    await expect(popup.locator("#progressLabel")).toBeHidden();
    await expect(popup.locator(".failures")).toHaveCount(0);

    // Choosing the second subject shows exactly its 2 files.
    await popup.locator(".subj", { hasText: SUBJECT_TWO }).click();
    await expect(popup.locator("#count")).toHaveText("2");
    await expect(popup.locator(".item")).toHaveCount(2);
    await expect(popup.locator(".group")).toHaveCount(1);
    await expect(popup.locator("#status")).toContainText(`${SUBJECT_TWO} — 2 files`);
    await expect(popup.locator("#downloadAll")).toBeEnabled();
    await expect(popup.locator("#progressLabel")).toBeHidden();
    await expect(popup.locator(".failures")).toHaveCount(0);

    // The first subject shows its 8 files, its own count, and its own failure.
    await popup.locator(".subj", { hasText: SUBJECT }).first().click();
    await expect(popup.locator("#count")).toHaveText("8");
    await expect(popup.locator(".item")).toHaveCount(8);
    await expect(popup.locator("#status")).toContainText(`${SUBJECT} — 8 files`);
    await expect(popup.locator("#progressLabel")).toBeVisible();
    await expect(popup.locator("#progressLabel")).toContainText("Download was interrupted");
    await expect(popup.locator("#retryFailed")).toBeHidden();

    // Back to the other subject: its count stays exact and the old failure
    // is no longer presented as belonging to it.
    await popup.locator(".subj", { hasText: SUBJECT_TWO }).click();
    await expect(popup.locator("#count")).toHaveText("2");
    await expect(popup.locator("#progressLabel")).toBeHidden();
    await expect(popup.locator(".failures")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });
});

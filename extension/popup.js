/* popup.js — SuperK v2.0.6: stale-while-revalidate list, per-topic ZIPs,
   local history marks, real job progress, cancel, retry failed, diagnostics. */
const core = globalThis.SuperKCore;
const schema = globalThis.SuperKSchema;
const $ = (id) => document.getElementById(id);
const PROTOCOL = core.PU_PROTOCOL_VERSION;

let ALL = [];
let sel = new Set();
let ACTIVE = null;
let CURRENT = null;
let CUR_ROOM = "";
let CURRENT_TAB = null;
let HISTORY = Object.create(null);
let JOB = null;
let JOB_ITEMS = null;
let selectionInitialized = false;
let searchTimer = 0;
let scanTimer = 0;

function key(i) { return i.url; }
function isActivePhase(p) { return p === "preflight" || p === "fetch" || p === "zip" || p === "save"; }
function isBusy() { return !!(JOB && isActivePhase(JOB.phase)); }
function setStatus(text) { $("status").textContent = String(text || ""); }

function mk(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

function svgIcon(kind) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", "ic");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", kind === "download" ? "M8 2.5v7.2m0 0 3-3m-3 3-3-3M3 13.2h10" : "M4 6l4 4 4-4");
  svg.appendChild(path);
  return svg;
}

function subjects() {
  const out = [];
  for (const i of ALL) if (!out.includes(i.subject)) out.push(i.subject);
  return out;
}

function activeItems() {
  return ACTIVE ? ALL.filter((i) => i.subject === ACTIVE) : [];
}

function itemMatches(it, q) {
  return !q || `${it.topic || ""} ${it.title || ""} ${it.display || ""}`.toLowerCase().includes(q);
}

function renderChips() {
  const bar = $("subjects");
  bar.textContent = "";
  for (const s of subjects()) {
    const n = ALL.filter((i) => i.subject === s).length;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "subj" + (s === ACTIVE ? " on" : "");
    b.title = s;
    const nm = mk("span", "sn", s);
    const ct = mk("span", "sc", String(n));
    b.append(nm, ct);
    b.onclick = () => {
      ACTIVE = s;
      sel = new Set(activeItems().map(key));
      setStatus(`Subject: ${ACTIVE} — ${activeItems().length} files in subject order.`);
      renderChips();
      renderJobUI();
      render($("q").value);
    };
    bar.appendChild(b);
  }
}

function historyFor(it) {
  try { return schema.hasHistory(HISTORY, it.url); } catch (e) { return false; }
}

function render(filter = "") {
  const list = $("list");
  list.textContent = "";
  const q = filter.trim().toLowerCase();
  const scoped = ACTIVE ? activeItems().slice().sort((a, b) => (a.tOrder - b.tOrder) || (a.cOrder - b.cOrder)) : [];
  const items = scoped.filter((i) => itemMatches(i, q));
  $("count").textContent = ACTIVE ? String(scoped.length) : "—";
  if (!ACTIVE) {
    const empty = mk("div", "empty", ALL.length
      ? "Pick a subject below to see its exact files and download them."
      : "No files in this classroom yet. Open a subject topic page, then Rescan.");
    list.appendChild(empty);
    renderFailureDetails();
    updateFoot();
    return;
  }
  if (!scoped.length) {
    const empty = mk("div", "empty", "No files in this subject yet. Open a subject topic page, then Rescan.");
    list.appendChild(empty);
    renderFailureDetails();
    updateFoot();
    return;
  }
  if (!items.length) {
    list.appendChild(mk("div", "empty", "No files match this filter."));
    renderFailureDetails();
    updateFoot();
    return;
  }
  const groups = new Map();
  for (const it of items) {
    const g = it.topic || "Files";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(it);
  }
  const frag = document.createDocumentFragment();
  for (const [topic, arr] of groups) {
    const gd = mk("div", "group");
    const gh = mk("div", "ghead");
    gh.append(mk("span", "dot"));
    const tt = mk("span", "t");
    const sEl = mk("span", "s", topic);
    sEl.title = topic;
    tt.append(sEl, mk("span", "p", `${arr.length} file${arr.length > 1 ? "s" : ""}`));
    const gtoggle = mk("button", "gtoggle");
    gtoggle.type = "button";
    gtoggle.setAttribute("aria-expanded", "true");
    const arrow = mk("span", "chev");
    arrow.appendChild(svgIcon("chevron"));
    gtoggle.append(arrow, tt);
    const tz = mk("button", "topic-zip", "Topic ZIP");
    tz.type = "button";
    tz.title = "Download this topic as a ZIP";
    tz.addEventListener("click", (event) => {
      event.stopPropagation();
      if (isBusy()) { setStatus("A download is already running."); return; }
      const topicItems = activeItems().filter((i) => (i.topic || "Files") === topic);
      if (topicItems.length) void startZip(topicItems, `${ACTIVE}_${topic}`, "popup");
    });
    gh.append(gtoggle, tz);

    const box = mk("div", "items");
    for (const it of arr) {
      const row = mk("div", "item");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = sel.has(key(it));
      cb.setAttribute("aria-label", "Select " + (it.display || it.title || "file"));
      cb.onchange = () => { if (cb.checked) sel.add(key(it)); else sel.delete(key(it)); updateFoot(); };
      row.onclick = (e) => {
        // The checkbox performs its own native toggle + change event. Only
        // clicks on the rest of the row should toggle it here.
        if (e.target === cb || e.target.closest(".dl")) return;
        cb.checked = !cb.checked;
        if (cb.checked) sel.add(key(it)); else sel.delete(key(it));
        updateFoot();
      };
      const meta = mk("div", "meta");
      const ti = mk("div", "ti", it.display || it.title);
      ti.title = it.display || it.title;
      const to = mk("div", "to", it.topic);
      meta.append(ti, to);
      if (historyFor(it)) {
        const h = mk("span", "hist", "✓ downloaded");
        h.title = "Already in your local download history";
        meta.append(h);
      }
      const dl = mk("button", "dl");
      dl.append(svgIcon("download"), mk("span", "", "Download"));
      dl.type = "button";
      dl.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isBusy()) { setStatus("A download is already running."); return; }
        void startMany([it], "popup");
      });
      row.append(cb, meta, dl);
      box.appendChild(row);
    }
    gtoggle.onclick = () => {
      const open = box.hidden;
      box.hidden = !open;
      gtoggle.setAttribute("aria-expanded", String(open));
    };
    gd.append(gh, box);
    frag.appendChild(gd);
  }
  list.appendChild(frag);
  renderFailureDetails();
  updateFoot();
}

function updateFoot() {
  $("selCount").textContent = String(sel.size);
  const busy = isBusy();
  $("downloadSel").disabled = sel.size === 0 || busy;
  $("downloadAll").disabled = activeItems().length === 0 || busy;
  document.querySelectorAll(".topic-zip").forEach((b) => { b.disabled = busy; });
  document.querySelectorAll(".item .dl").forEach((b) => { b.disabled = busy; });
}

function skeleton() {
  const list = $("list");
  list.textContent = "";
  for (let g = 0; g < 3; g++) {
    const d = mk("div", "group skel");
    for (const w of ["skl w40", "skl", "skl w70", "skl"]) d.appendChild(mk("div", w));
    list.appendChild(d);
  }
  $("subjects").textContent = "";
  $("count").textContent = "…";
  $("downloadSel").disabled = true;
  $("downloadAll").disabled = true;
}

/* ---------- room cache helpers (D-09) ---------- */

function readRoomCache(cid) {
  const keys = [
    "pu_bridge", "pu_v", "pu_items", "pu_classroomId", "pu_current", "pu_fallback", "pu_noAuth",
    "pu_error", "pu_scannedAt", "pu_history", "pu_job", "pu_job_items"
  ];
  if (cid) keys.push("pu_items_" + cid, "pu_meta_" + cid);
  return chrome.storage.local.get(keys).then((v) => {
    if (cid && Array.isArray(v["pu_items_" + cid])) {
      const meta = v["pu_meta_" + cid] || {};
      v.pu_items = v["pu_items_" + cid];
      v.pu_classroomId = meta.classroomId || cid;
      v.pu_current = meta.current || null;
      v.pu_fallback = !!meta.fallback;
      v.pu_noAuth = !!meta.noAuth;
      v.pu_error = meta.error || null;
      v.pu_scannedAt = meta.scannedAt || 0;
      v.pu_bridge = meta.bridge || v.pu_bridge;
      v.pu_v = meta.v;
    } else if (cid && v.pu_classroomId && v.pu_classroomId !== cid) {
      v.pu_items = null;
      v.pu_current = null;
      v.pu_scannedAt = 0;
    }
    if (!v.pu_history || typeof v.pu_history !== "object") v.pu_history = Object.create(null);
    return v;
  });
}

function applyState(v, options) {
  const opts = options || {};
  const oldCurrent = CURRENT;
  ALL = Array.isArray(v.pu_items) ? v.pu_items : [];
  CURRENT = v.pu_current || null;
  CUR_ROOM = v.pu_classroomId || CUR_ROOM;
  const subs = subjects();
  const locked = !!(CURRENT && subs.includes(CURRENT));
  if (locked) ACTIVE = CURRENT;
  else if (oldCurrent && ACTIVE === oldCurrent) ACTIVE = null;
  else if (ACTIVE && !subs.includes(ACTIVE)) ACTIVE = null;
  $("subjects").style.display = locked ? "none" : "";
  const subjectChanged = CURRENT !== oldCurrent;
  if (opts.resetSelection || !selectionInitialized || subjectChanged) {
    sel = new Set(activeItems().map(key));
    selectionInitialized = true;
  } else {
    const allowed = new Set(activeItems().map(key));
    sel = new Set(Array.from(sel).filter((k) => allowed.has(k)));
  }
  $("classLine").textContent = ((CURRENT || ACTIVE) ? (CURRENT || ACTIVE) + " · " : "") + "classroom: " + (v.pu_classroomId || "current view") + " · bridge " + (v.pu_bridge || "?");
  if (v.fallback) {
    const subjectLabel = (CURRENT || ACTIVE) ? `Subject: ${CURRENT || ACTIVE}. ` : "";
    const why = v.pu_error ? ` Portal scan failed: ${core.failureReasonText({ error: v.pu_error })}.` : "";
    setStatus(`${subjectLabel}Viewer-cache list (${ALL.length}).${why} Open its topic page for the full subject, then Rescan.`);
  } else if (ACTIVE) setStatus(`Subject: ${ACTIVE} — ${activeItems().length} files below, in order.` + (locked ? "" : " Pick another subject above if needed."));
  else setStatus("No subject open in the page — pick one below.");
  renderJobUI();
  renderChips();
  render($("q").value);
  updateFoot();
}

function showStaleBridge() {
  $("list").textContent = "";
  $("list").appendChild(mk("div", "empty", "Page bridge is outdated. Press Ctrl+Shift+R (hard refresh) on this classroom tab, then reopen SuperK."));
  setStatus("Extension reloaded but this tab runs old code — press Ctrl+Shift+R (hard refresh).");
  $("count").textContent = "0";
}

async function refreshFromStorage() {
  if (!CUR_ROOM && !CURRENT_TAB) return;
  const v = await readRoomCache(CUR_ROOM);
  HISTORY = v.pu_history || Object.create(null);
  JOB = v.pu_job || null;
  JOB_ITEMS = v.pu_job_items || null;
  renderJobUI();
  if ((v.pu_items && v.pu_items.length) || v.pu_scannedAt) {
    if (v.pu_v !== PROTOCOL) { showStaleBridge(); return; }
    if (scanTimer) { clearTimeout(scanTimer); scanTimer = 0; }
    applyState(v, { resetSelection: false });
  }
}

/* ---------- job progress / actions ---------- */

function reasonMessage(reason) {
  if (reason === "too-big") return "Subject is too large for one ZIP.";
  if (reason === "expired") return "File links expired (server 403/404). Rescan for fresh links, then retry.";
  if (reason === "all-failed") return "Every file failed.";
  if (reason === "cancelled") return "Job cancelled.";
  if (reason === "save") return "Chrome could not save the download.";
  if (reason === "busy") return "A download is already running.";
  if (reason === "interrupted") return "Download was interrupted when the browser or extension restarted.";
  if (reason === "lib" || reason === "generate") return "The ZIP could not be generated.";
  return "The download could not be completed.";
}

/* A finished job only describes the subject it was started for. Moving to
   another subject (or opening the popup on the subject list) must not show a
   previous subject's failure as if it belonged to the current one. */
function jobSubjectMatches() {
  if (!JOB) return false;
  if (isActivePhase(JOB.phase)) return true;
  if (!ACTIVE) return false;
  if (!JOB.subject || JOB.subject === ACTIVE) return true;
  if (JOB.subject.indexOf(ACTIVE + "_") !== 0) return false;
  return !subjects().some((name) => name.length > ACTIVE.length && JOB.subject.indexOf(name + "_") === 0);
}

function jobErrorText() {
  const raw = String((JOB && JOB.error) || "");
  if (JOB.reason === "interrupted") {
    return "Failed: Download was interrupted" + (raw ? ` — ${raw}` : ".");
  }
  const base = reasonMessage(JOB.reason);
  if (!raw) return `Failed: ${base}`;
  const clean = base.replace(/\.$/, "");
  return `Failed: ${clean} — ${core.failureReasonText({ error: raw })}.`;
}

function jobFailureData() {
  if (!JOB || !JOB_ITEMS || JOB_ITEMS.jobId !== JOB.id || !jobSubjectMatches()) return { count: 0, items: [] };
  const count = Number(JOB_ITEMS.failedCount) || 0;
  if (!(count > 0)) return { count: 0, items: [] };
  return { count, items: Array.isArray(JOB_ITEMS.items) ? JOB_ITEMS.items : [] };
}

function failedFileName(f) {
  return String((f && (f.display || f.name || f.title || (f.item && (f.item.display || f.item.title)))) || "File");
}

function renderFailureDetails() {
  const list = $("list");
  const old = list.querySelector(".failures");
  if (old) old.remove();
  if (!JOB || isActivePhase(JOB.phase) || !jobSubjectMatches()) return;
  const data = jobFailureData();
  if (!data.count) return;
  const box = mk("section", "failures");
  box.setAttribute("aria-label", "Files that failed");
  box.append(mk("div", "failures-title", data.count === 1 ? "1 file could not be downloaded" : `${data.count} files could not be downloaded`));
  if (data.items.length) {
    const ul = mk("ul", "failure-list");
    for (const f of data.items.slice(0, 25)) {
      const li = mk("li", "failure");
      li.append(mk("span", "failure-name", failedFileName(f)), mk("span", "failure-why", core.failureReasonText(f)));
      ul.append(li);
    }
    box.append(ul);
  }
  if (data.count > data.items.length) box.append(mk("div", "failures-more", `and ${data.count - data.items.length} more`));
  list.prepend(box);
}

function renderJobUI() {
  const meter = $("progress");
  const label = $("progressLabel");
  const actions = $("jobActions");
  const bar = $("bar");
  if (!JOB || !jobSubjectMatches()) {
    meter.classList.add("hidden");
    label.classList.add("hidden");
    actions.classList.add("hidden");
    renderFailureDetails();
    return;
  }
  const active = isActivePhase(JOB.phase);
  const total = Number(JOB.total) || 0;
  const done = Number(JOB.done) || 0;
  let percent = total ? Math.round((done / total) * 100) : 0;
  let text = "";
  if (JOB.phase === "preflight") text = "Preparing ZIP…";
  else if (JOB.phase === "fetch") text = `Fetching ${done}/${total} — ok ${JOB.ok || 0}, failed ${JOB.fail || 0}`;
  else if (JOB.phase === "zip") { percent = Number(JOB.zipPercent) || 0; text = `Zipping ${Math.round(percent)}%…`; }
  else if (JOB.phase === "save") {
    text = JOB.kind === "many" ? `Downloading through Chrome ${done}/${total}…` : "Saving ZIP through Chrome…";
    if (JOB.kind !== "many") percent = 100;
  } else if (JOB.phase === "done") {
    percent = 100;
    if (JOB.kind === "zip") text = `Saved ${JOB.zipName || "ZIP"} — ${JOB.ok || 0} file(s)` + (JOB.fail ? `, ${JOB.fail} failed` : "");
    else text = `Completed ${JOB.ok || 0}/${total} file(s)` + (JOB.fail ? ` — ${JOB.fail} interrupted` : "");
  } else if (JOB.phase === "cancelled") text = "Job cancelled. No partial ZIP was saved.";
  else if (JOB.phase === "error") text = jobErrorText();
  else text = "Download job";
  if (JOB.skipped) text += ` — ${JOB.skipped} already downloaded skipped`;

  const failureData = jobFailureData();
  const failed = failureData.count > 0;
  const canShow = !active && JOB.phase === "done" && !!JOB.downloadId && JOB.kind === "zip";
  meter.classList.remove("hidden");
  label.classList.remove("hidden");
  actions.classList.toggle("hidden", !active && !failed && !canShow);
  label.textContent = text;
  bar.style.width = Math.max(0, Math.min(100, percent)) + "%";
  meter.setAttribute("aria-hidden", "false");
  meter.setAttribute("role", "progressbar");
  meter.setAttribute("aria-valuemin", "0");
  meter.setAttribute("aria-valuemax", "100");
  meter.setAttribute("aria-valuenow", String(Math.round(percent)));

  $("cancelJob").classList.toggle("hidden", !active);
  $("retryFailed").classList.toggle("hidden", !(!active && failed));
  if (failed) $("retryFailed").textContent = `Retry failed (${failureData.count})`;
  $("showFolder").classList.toggle("hidden", !canShow);
  renderFailureDetails();
}

async function refreshJobFromStorage() {
  try {
    const v = await chrome.storage.local.get(["pu_job", "pu_job_items"]);
    JOB = v.pu_job || null;
    JOB_ITEMS = v.pu_job_items || null;
    renderJobUI();
    updateFoot();
  } catch (e) { /* ignore */ }
}

function runtimeSend(message) {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message || "runtime message failed"));
        else resolve(response);
      });
    } catch (e) { reject(e); }
  });
}

async function startZip(items, subject, source) {
  if (isBusy()) { setStatus("A download is already running."); return; }
    if (!items.length) { setStatus("No files to download."); return; }
  setStatus("Starting ZIP…");
  try {
    const r = await runtimeSend({ type: "PU_DOWNLOAD_ZIP", items, subject, source });
    await refreshJobFromStorage();
    if (!r) return;
    if (r.allSkipped) { setStatus(`All ${r.skipped} files are already marked as downloaded. Clear history in settings to download again.`); return; }
    if (r.ok === false && r.reason === "too-big") {
      const mb = Math.round((r.total || 0) / 1024 / 1024);
      setStatus(`Subject is about ${mb} MB — too big for one ZIP. Downloading files individually…`);
      await startMany(items, source);
      return;
    }
    if (r.ok === false) setStatus(reasonMessage(r.reason) + (r.error ? " " + r.error : ""));
    else setStatus(`ZIP saved — ${r.zipped || 0} file(s)` + (r.failed ? `, ${r.failed} failed. Use Retry failed.` : "."));
  } catch (e) {
    setStatus("Could not start ZIP: " + core.cleanError(e));
  }
}

async function startMany(items, source) {
  if (isBusy()) { setStatus("A download is already running."); return; }
  if (!items.length) return;
  setStatus("Starting downloads…");
  try {
    const r = await runtimeSend({ type: "PU_DOWNLOAD_MANY", items, source });
    await refreshJobFromStorage();
    if (!r) return;
    if (r.allSkipped) { setStatus(`All ${r.skipped} files are already marked as downloaded. Clear history in settings to download again.`); return; }
    if (r.ok === false) setStatus(reasonMessage(r.reason) + (r.error ? " " + r.error : ""));
    else if (r.failed) setStatus(`Finished ${r.completed || 0} file(s); ${r.failed} failed or interrupted. Use Retry failed.`);
    else setStatus(`Completed ${r.completed || 0} file(s).`);
  } catch (e) {
    setStatus("Could not start downloads: " + core.cleanError(e));
  }
}

/* ---------- initial load / rescan ---------- */

async function activeTab() {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  return t;
}

async function load(initial) {
  const t = await activeTab();
  CURRENT_TAB = t;
  const url = t && t.url ? t.url : "";
  if (!/\/classrooms\/[a-f0-9]{16,}/i.test(url)) {
    setStatus("Open a /classrooms/…/student page, then open SuperK.");
    return;
  }
  CUR_ROOM = (url.match(/\/classrooms\/([a-f0-9]{16,})/i) || [])[1] || "";
  if (initial) selectionInitialized = false;
  const v = await readRoomCache(CUR_ROOM);
  HISTORY = v.pu_history || Object.create(null);
  JOB = v.pu_job || null;
  JOB_ITEMS = v.pu_job_items || null;
  renderJobUI();
  if ((v.pu_items && v.pu_items.length) || v.pu_scannedAt) {
    if (v.pu_v !== PROTOCOL) { showStaleBridge(); return; }
    applyState(v, { resetSelection: initial });
  } else {
    skeleton();
    setStatus("Scanning subject…");
  }

  let rescanOk = false;
  try {
    await new Promise((resolve, reject) => {
      chrome.tabs.sendMessage(t.id, { type: "PU_RESCAN" }, () => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message || "tab message failed"));
        else resolve();
      });
    });
    rescanOk = true;
  } catch (e) { /* dead bridge or extension reloaded */ }

  if (!rescanOk) {
    if ((v.pu_items && v.pu_items.length) || v.pu_scannedAt) setStatus("Showing cached list — press Ctrl+Shift+R (hard refresh) on the classroom tab for live updates.");
    else {
      $("list").textContent = "";
      $("list").appendChild(mk("div", "empty", "SuperK can't reach this tab. Press Ctrl+Shift+R (hard refresh) on the classroom tab, then reopen SuperK."));
      setStatus("No live bridge in this tab (extension was reloaded) — press Ctrl+Shift+R (hard refresh).");
    }
    return;
  }
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = setTimeout(async () => {
    scanTimer = 0;
    const nv = await readRoomCache(CUR_ROOM);
    if ((nv.pu_items && nv.pu_items.length) || nv.pu_scannedAt) return;
    $("list").textContent = "";
    $("list").appendChild(mk("div", "empty", "No files yet. Open a subject → PPT / Notes / Previous papers, then Rescan."));
    setStatus("Nothing found. Open a subject topic page, then Rescan.");
  }, 6000);
  if (v.pu_items && v.pu_items.length) setStatus("Refreshing cached list…");
}

/* ---------- controls ---------- */

$("q").oninput = (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => render(e.target.value), 160);
};
(function searchShortcut() {
  const hint = $("searchKbd");
  const mac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "");
  if (hint && !mac) hint.textContent = "Ctrl K";
  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (String(e.key).toLowerCase() !== "k") return;
    const modal = $("aboutModal");
    if (modal && !modal.classList.contains("hidden")) return;
    e.preventDefault();
    $("q").focus();
    $("q").select();
  });
})();
$("rescan").onclick = () => { void load(false); };
$("selectAll").onclick = () => {
  const q = $("q").value.trim().toLowerCase();
  for (const it of activeItems()) if (itemMatches(it, q)) sel.add(key(it));
  render($("q").value);
};
$("clear").onclick = () => { sel.clear(); render($("q").value); };
$("downloadAll").onclick = () => { if (!isBusy()) void startZip(activeItems(), ACTIVE || "Subject", "popup"); };
$("downloadSel").onclick = () => {
  const items = activeItems().filter((i) => sel.has(key(i)));
  if (items.length) void startMany(items, "popup");
};
$("cancelJob").onclick = () => {
  setStatus("Cancelling job…");
  runtimeSend({ type: "PU_CANCEL_JOB" }).catch((e) => setStatus("Could not cancel: " + core.cleanError(e)));
};
$("retryFailed").onclick = () => {
  const list = (JOB_ITEMS && JOB_ITEMS.items) || [];
  const items = list.map((f) => f && (f.item || f)).filter((it) => it && it.url);
  if (!items.length) return;
  if (JOB_ITEMS && JOB_ITEMS.kind === "zip") void startZip(items, (JOB && JOB.subject) || ACTIVE || "Subject", "popup");
  else void startMany(items, "popup");
};
$("showFolder").onclick = () => {
  if (JOB && JOB.downloadId && chrome.downloads && chrome.downloads.show) {
    try { chrome.downloads.show(JOB.downloadId); } catch (e) { setStatus("Could not open folder: " + core.cleanError(e)); }
  }
};

chrome.runtime.onMessage.addListener((m) => {
  if (!m) return;
  if (m.type === "PU_PROGRESS" || m.type === "PU_ZIP_PROGRESS") void refreshJobFromStorage();
  if (m.type === "PU_DONE") void refreshFromStorage();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.pu_history) {
    HISTORY = changes.pu_history.newValue || Object.create(null);
    render($("q").value);
  }
  if (changes.pu_job || changes.pu_job_items || changes.pu_settings) void refreshJobFromStorage();
  const scanKeys = Object.keys(changes).some((k) =>
    k === "pu_scannedAt" || k === "pu_v" || k === "pu_bridge" || k === "pu_items" || k === "pu_classroomId" ||
    k === "pu_current" || k === "pu_fallback" || k === "pu_noAuth" || k === "pu_error" ||
    k.indexOf("pu_items_") === 0 || k.indexOf("pu_meta_") === 0);
  if (scanKeys) void refreshFromStorage();
});

/* ---------- about / diagnostics / settings ---------- */

function diagnosticsText() {
  const manifest = chrome.runtime.getManifest();
  const job = JOB || {};
  return [
    "SuperK diagnostics",
    "version: " + manifest.version,
    "protocol: " + core.PU_PROTOCOL_VERSION,
    "phase: " + (job.phase || "idle"),
    "jobKind: " + (job.kind || "none"),
    "jobCounts: done=" + (job.done || 0) + "/" + (job.total || 0) + " ok=" + (job.ok || 0) + " fail=" + (job.fail || 0),
    "reasonCode: " + (job.reason || "none"),
    "offscreenSupported: " + (typeof chrome.offscreen !== "undefined"),
    "capturedAt: " + new Date().toISOString()
  ].join("\n");
}

async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return; }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

function openSite(url) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.create({ url }, () => resolve());
    } catch (e) { window.open(url, "_blank"); resolve(); }
  });
}

(function about() {
  const modal = $("aboutModal");
  if (!modal) return;
  const manifest = chrome.runtime.getManifest();
  $("aboutVersion").textContent = "v" + manifest.version + " · Created by Kabali Gamer";
  const open = () => modal.classList.remove("hidden");
  const close = () => modal.classList.add("hidden");
  $("openAbout").onclick = open;
  $("closeAbout").onclick = close;
  $("closeAbout2").onclick = close;
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  $("openGuide").onclick = () => openSite("https://superk-official.web.app/");
  $("reportIssue").onclick = () => openSite("https://superk-official.web.app/feedback.html");
  $("openOptions").onclick = () => { if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage(); };
  $("copyDiagnostics").onclick = async () => {
    try {
      await copyText(diagnosticsText());
      setStatus("Diagnostics copied. Nothing was uploaded.");
      close();
    } catch (e) {
      setStatus("Could not copy diagnostics: " + core.cleanError(e));
    }
  };
})();

load(true);

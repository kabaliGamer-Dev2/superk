/* dock.js — SuperK v2.0.6 floating classroom download dock.
   Isolated world content script: Shadow DOM, bundled styles, no external CSS
   or fonts, never edits LMS DOM, and ignores synthetic events. */
(function () {
  "use strict";
  const core = globalThis.SuperKCore;
  const schema = globalThis.SuperKSchema;
  if (!core || !schema) return;
  if (window.__superkDock) return;
  window.__superkDock = true;

  const ROOM_RE = /\/classrooms\/([a-f0-9]{16,})/i;
  const ACTIVE = ["preflight", "fetch", "zip", "save"];
  const HOST_TAG = "superk-dock";

  let host = null;
  let shadow = null;
  let root = null;
  let sheet = null;
  let refreshTimer = 0;
  let renderFrame = 0;
  let liftFrame = 0;
  let routeTimer = 0;
  let cleanup = false;

  // Answer the background worker's activation check. If an updated extension
  // asks an already-open tab for this, an old/stale tab never replies and the
  // worker reloads it so the new content scripts (and this dock) are injected.
  if (chrome.runtime && chrome.runtime.onMessage && chrome.runtime.onMessage.addListener) {
    chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
      if (!msg || msg.type !== "PU_DOCK_PING") return false;
      try {
        sendResponse({
          ok: true,
          dock: !cleanup && !!host,
          version: chrome.runtime.getManifest().version
        });
      } catch (e) { /* port closed */ }
      return false;
    });
  }

  const state = {
    items: [],
    current: null,
    bridge: null,
    protocol: null,
    fallback: false,
    noAuth: false,
    scannedAt: 0,
    room: "",
    history: Object.create(null),
    settings: core.normalizeSettings(null),
    job: null,
    jobItems: null,
    expanded: false,
    notice: "",
    routeOk: false,
    hideJobId: null,
    filter: "",
    selection: new Set(),
    selectionInitialized: false,
    collapsed: new Set(),
    activeSubject: null,
    lastSubjectKey: "",
    error: ""
  };

  const STYLE = `
    :host{all:initial;--sk-edge:16px;--sk-top-gap:16px;--sk-gap:10px;
      --sk-bottom:max(var(--sk-edge),env(safe-area-inset-bottom,0px));
      position:fixed;right:max(var(--sk-edge),env(safe-area-inset-right,0px));
      bottom:calc(var(--sk-bottom) + var(--sk-lift,0px));
      z-index:2147483000;
      font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
      font-size:14px;line-height:1.45;color:#2A2529;color-scheme:light;text-align:left;
      pointer-events:none}
    *,*::before,*::after{box-sizing:border-box}
    button,input{font:inherit}
    button{cursor:pointer}
    .dock{pointer-events:auto;width:min(600px,calc(100vw - var(--sk-edge) - var(--sk-edge)));
      max-height:min(600px,72vh,calc(100vh - var(--sk-bottom) - var(--sk-lift,0px) - var(--sk-top-gap)));
      max-height:min(600px,72dvh,calc(100dvh - var(--sk-bottom) - var(--sk-lift,0px) - var(--sk-top-gap)));
      display:flex;flex-direction:column;overflow:hidden;
      background:linear-gradient(180deg,#FFFDF8 0%,#FBF9F3 58%,#F7F2E7 100%);
      border:1.5px solid #2A2529;border-radius:24px;
      box-shadow:
        0 30px 64px -24px rgba(42,37,41,.58),
        0 16px 32px -18px rgba(42,37,41,.36),
        0 4px 10px rgba(42,37,41,.10),
        inset 0 1px 0 rgba(255,255,255,.92);
      transform-origin:100% 100%;
      animation:sk-rise .24s cubic-bezier(.2,.85,.25,1)}
    @keyframes sk-rise{from{opacity:0;transform:translateY(12px) scale(.975)}to{opacity:1;transform:none}}
    .fab-wrap{pointer-events:auto}
    .fab{position:relative;display:grid;place-items:center;width:48px;height:48px;padding:0;
      border:1.5px solid #211D22;border-radius:50%;color:#F3F0E7;cursor:pointer;
      background:radial-gradient(125% 125% at 30% 18%,#4C424A 0%,#2A2529 48%,#171418 100%);
      box-shadow:
        0 16px 30px -10px rgba(42,37,41,.66),
        0 6px 12px rgba(42,37,41,.28),
        inset 0 1px 0 rgba(255,255,255,.24);
      font-family:inherit;font-weight:800;font-size:20px;line-height:1;
      transition:transform .16s ease-out,box-shadow .16s ease-out,filter .16s ease-out}
    .fab:hover{transform:translateY(-2px) scale(1.03);
      box-shadow:0 22px 34px -12px rgba(42,37,41,.68),0 8px 14px rgba(42,37,41,.28),inset 0 1px 0 rgba(255,255,255,.24)}
    .fab:active{transform:translateY(0) scale(.98);filter:brightness(.96)}
    .fab-mark{display:block;line-height:1}
    .fab-count{position:absolute;top:-5px;right:-5px;min-width:21px;height:21px;padding:0 5px;
      display:grid;place-items:center;border:1.5px solid #2A2529;border-radius:99px;
      background:#FFFDF8;color:#2A2529;font-weight:700;font-size:12px;line-height:1;font-variant-numeric:tabular-nums;
      box-shadow:0 3px 7px rgba(42,37,41,.22)}
    .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;
      clip:rect(0,0,0,0);white-space:nowrap;border:0}
    .bar{display:flex;align-items:center;gap:10px;min-height:54px;padding:8px 10px 8px 16px}
    .brand{font-weight:800;font-size:16px;letter-spacing:-.01em;white-space:nowrap;display:flex;align-items:center;gap:6px}
    .brand .gem{color:#2A2529;font-size:15px}
    .subject{flex:1;min-width:0;font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .count{flex:none;font-size:12.5px;font-weight:600;color:#544D52;white-space:nowrap}
    .pad{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;padding:12px 16px 14px}
    .title-row{flex:none;display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;padding:13px 16px 12px;
      background:linear-gradient(180deg,rgba(255,253,248,.8),rgba(248,243,233,.55));
      border-bottom:1px solid #E7DFCD}
    .title-row .brand{font-size:15px}
    .title-row .subject{font-size:18px;font-weight:700;letter-spacing:-.012em;line-height:1.25}
    .title-row .count{font-size:12.5px;font-weight:600;color:#544D52;background:#F3F0E7;
      border:1px solid #D9D1BC;border-radius:999px;padding:4px 9px;line-height:1.2}
    .title-row .pill{padding:8px 14px}
    .title-row .pill.ink{box-shadow:0 3px 0 #151216}
    .title-row .pill.ink:active{transform:translateY(2px);box-shadow:0 1px 0 #151216}
    .pill{flex:none;border:1.5px solid #2A2529;border-radius:99px;padding:7px 12px;background:#F3F0E7;
      color:#2A2529;font-weight:600;font-size:13px;white-space:nowrap}
    .pill.ink{background:#2A2529;color:#F3F0E7}
    .pill:disabled{opacity:.45;cursor:not-allowed}
    .pill:hover:not(:disabled){background:#fff}
    .pill.ink:hover:not(:disabled){background:#2A2529;filter:brightness(1.12)}
    .pill-icon{width:32px;height:32px;padding:0;display:grid;place-items:center}
    .pill .ic{display:block;width:15px;height:15px}
    .icon-btn{flex:none;width:34px;height:34px;border-radius:50%;border:1.5px solid #2A2529;
      background:#FBF9F3;color:#2A2529;font-size:18px;line-height:1;display:grid;place-items:center;padding:0;
      transition:background .14s,transform .14s}
    .icon-btn:hover{background:#fff;transform:translateY(-1px)}
    .icon-btn .ic{display:block;width:16px;height:16px}
    .bar .subject{display:flex;flex-direction:column;gap:1px}
    .bar .subject small{font-weight:400;font-size:12.5px;color:#544D52}
    .status-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-height:32px}
    .status-line .grow{flex:1;min-width:160px}
    .progress{height:8px;background:#E9E3D1;border:1px solid #2A2529;border-radius:99px;overflow:hidden;margin:10px 0 4px}
    .progress > span{display:block;height:100%;background:#2A2529;border-radius:99px}
    .pad > .toolbar,.pad > .foot,.pad > .fine,.pad > .empty,.pad > .note,.pad > .notice{flex:none}
    .toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px}
    .search{flex:1 1 200px;min-width:150px;display:flex;align-items:center;gap:7px;
      border:1.5px solid #2A2529;border-radius:999px;background:#FFFDF8;padding:7px 12px;
      box-shadow:inset 0 1px 2px rgba(42,37,41,.07);
      transition:border-color .14s,box-shadow .14s}
    .search:focus-within{border-color:#2A2529;box-shadow:inset 0 1px 2px rgba(42,37,41,.07),0 0 0 3px rgba(42,37,41,.15)}
    .search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:#2A2529;font-size:13.5px}
    .search input:focus-visible{outline:0}
    .search input::placeholder{color:#877D82}
    .list{flex:1 1 auto;min-height:96px;overflow:auto;margin:10px -4px 0;padding:0 4px 2px;display:flex;flex-direction:column;gap:8px;
      scrollbar-width:thin;scrollbar-color:#2A2529 transparent}
    .list::-webkit-scrollbar{width:8px}
    .list::-webkit-scrollbar-thumb{background:#2A2529;border-radius:99px;border:2px solid #FBF9F3}
    .list > .group{flex:none}
    .group{border:1.5px solid #2A2529;border-radius:14px;background:linear-gradient(180deg,#FBF8F0,#F3EFE3);overflow:hidden;
      box-shadow:0 3px 8px -5px rgba(42,37,41,.28)}
    .ghead{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:7px;padding:6px 8px;
      background:linear-gradient(180deg,#ECE6D6,#E5DECB);border-bottom:1.5px solid #2A2529}
    .gtoggle{flex:1;min-width:0;display:flex;align-items:center;gap:6px;border:0;background:transparent;
      color:#2A2529;padding:2px 3px;text-align:left;font:inherit;cursor:pointer}
    .gtoggle .chev{flex:none;width:18px;height:18px;display:grid;place-items:center;color:#544D52;
      transition:transform .16s ease-out}
    .gtoggle .chev .ic{display:block;width:16px;height:16px}
    .gtoggle[aria-expanded="false"] .chev{transform:rotate(-90deg)}
    .ghead .gt{flex:1;min-width:0;font-weight:600;font-size:13.5px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ghead .topic-zip{flex:none;border:1.5px solid #2A2529;border-radius:99px;background:#FBF9F3;
      color:#2A2529;font-weight:600;font-size:12px;padding:4px 9px;white-space:nowrap;
      box-shadow:0 1px 0 rgba(42,37,41,.14)}
    .ghead .topic-zip:hover{background:#fff}
    .ghead .topic-zip:disabled,.row .row-dl:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}
    .rows{display:flex;flex-direction:column}
    .rows[hidden]{display:none}
    .row{display:flex;align-items:center;gap:9px;min-height:36px;padding:8px 10px;border-top:1px solid #D9D1BC}
    .row:first-child{border-top:0}
    .row input[type=checkbox]{flex:none;width:18px;height:18px;accent-color:#2A2529;margin:0;cursor:pointer}
    .row .rt{flex:1;min-width:0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .row .rt .downloaded{display:inline-block;margin-left:6px;border-radius:99px;background:#FBF9F3;
      border:1px solid #D9D1BC;color:#544D52;font-weight:500;font-size:11.5px;padding:1px 6px}
    .row .row-dl{flex:none;border:1.5px solid #2A2529;border-radius:10px;background:#FBF9F3;color:#2A2529;
      width:32px;height:30px;padding:0;display:grid;place-items:center;font-weight:700;font-size:15px;
      box-shadow:0 1px 0 rgba(42,37,41,.16);transition:background .12s,transform .12s,box-shadow .12s}
    .row .row-dl .ic{display:block;width:15px;height:15px}
    .row .row-dl:hover{background:#fff}
    .row .row-dl:active{transform:translateY(1px);box-shadow:none}
    .foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;padding-top:10px;border-top:1px solid #D9D1BC}
    .foot .sel{flex:1;min-width:120px;font-size:12.5px;color:#544D52}
    .fine{display:block;margin-top:10px;color:#6B6268;font-size:12px}
    .note{padding:9px 16px;border-top:1px solid #D9D1BC;color:#544D52;font-size:12.5px;background:#FBF9F3}
    .empty{padding:14px 16px;color:#544D52;font-size:13px}
    .notice{margin-top:10px;padding:9px 11px;border:1px solid #D9D1BC;border-radius:10px;background:#FFF4D8;color:#5A4417;font-size:12.5px;line-height:1.4}
    .notice.error{background:#FFF4EC;border-color:#D2B59A;color:#5D2F1C}
    .failures{flex:none;padding:10px 11px;border:1px solid #D2B59A;border-radius:12px;background:#FFF5EC;color:#5D2F1C;font-size:12.5px;line-height:1.38;box-shadow:0 4px 12px -10px rgba(85,45,26,.55)}
    .failures-title{font-weight:600;margin-bottom:4px}
    .failure-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:104px;overflow:auto}
    .failure{display:flex;gap:4px 10px;align-items:baseline;justify-content:space-between;flex-wrap:wrap;min-width:0}
    .failure-name{font-weight:600;overflow-wrap:anywhere}
    .failure-why{color:#7A3920;font-size:12px;overflow-wrap:anywhere}
    .failures-more{margin-top:4px;color:#6B4A38;font-size:12px}
    .job-status{flex:none;margin-top:10px;padding:9px 11px;border:1px solid #D9D1BC;border-radius:12px;background:#FBF9F3;color:#2A2529;font-size:12.5px;line-height:1.4;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .job-status.active{background:#F3F0E7}
    .job-status.error{background:#FFF4EC;border-color:#D2B59A;color:#5D2F1C}
    .job-status .job-line{flex:1 1 190px;min-width:0;font-weight:600;overflow-wrap:anywhere}
    .job-status .pill{padding:5px 10px;font-size:12px}
    .scanning .signal{display:inline-block;width:7px;height:7px;border-radius:50%;background:#2A2529;margin-right:6px;animation:sk-pulse 1s infinite alternate}
    @keyframes sk-pulse{from{opacity:.25}to{opacity:1}}
    .note-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#B07A1E;margin-right:6px}
    .hidden{display:none!important}
    button:focus-visible,input:focus-visible{outline:2px solid #2A2529;outline-offset:2px}
    @media (prefers-reduced-motion:reduce){.dock{animation:none}.scanning .signal{animation:none}.fab,.row .row-dl{transition:none}}
    @media (forced-colors:active){.dock,.group,.ghead,.ghead .topic-zip,.fab,.pill,.icon-btn,.row .row-dl,.search{border-color:ButtonText;forced-color-adjust:auto}}
    @media print{:host{display:none!important}}
    @media (max-width:520px){:host{--sk-edge:10px;--sk-top-gap:10px}.dock{width:calc(100vw - 20px)}
      .title-row{padding:11px 12px 10px}.pad{padding:10px 12px 12px}.fine{font-size:11.5px}}
  `;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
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
    path.setAttribute("d", {
      chevron: "M4 6l4 4 4-4",
      close: "M4 4l8 8M12 4l-8 8",
      download: "M8 2.5v7.2m0 0 3-3m-3 3-3-3M3 13.2h10"
    }[kind] || "M4 6l4 4 4-4");
    svg.appendChild(path);
    return svg;
  }

  function getRoomId() {
    const m = location.pathname.match(ROOM_RE);
    return m ? m[1] : null;
  }

  function isClassroomRoute() {
    return /^\/classrooms\/[a-f0-9]{16,}/i.test(location.pathname);
  }

  function pageCrumbs() {
    try {
      const nav = document.querySelector('nav[aria-label="Breadcrumb"]');
      if (!nav) return null;
      return [...nav.querySelectorAll('button, [aria-current="page"]')]
        .map(function (b) { return b.textContent.replace(/\s+/g, " ").trim(); })
        .filter(Boolean);
    } catch (e) { return null; }
  }

  function pageSubjectName() {
    const bits = pageCrumbs();
    if (!bits || !bits.length) return "";
    if (bits.length === 1) return /^subjects$/i.test(bits[0]) ? "" : bits[0];
    if (/^subjects$/i.test(bits[0])) return bits[1] || "";
    return bits[bits.length - 1] || "";
  }

  /* known: the page has a readable breadcrumb. onList: the breadcrumb shows
     the classroom's subject list, where no single subject is open yet. The
     live LMS keeps subject selection in React state, so the breadcrumb is the
     only reliable signal that the student moved between subjects. */
  function pageSubjectState() {
    const bits = pageCrumbs();
    if (!bits || !bits.length) return { known: false, onList: false, label: "" };
    if (bits.length === 1 && /^subjects$/i.test(bits[0])) return { known: true, onList: true, label: "" };
    if (/^subjects$/i.test(bits[0])) {
      const label = bits[1] || "";
      return { known: true, onList: !label, label: label };
    }
    return { known: true, onList: false, label: bits[bits.length - 1] || "" };
  }

  function matchingSubject(subjects, candidate) {
    const c = String(candidate || "").toLowerCase();
    if (!c) return "";
    for (const name of subjects) {
      const l = String(name).toLowerCase();
      if (l === c || l.includes(c) || c.includes(l)) return name;
    }
    return "";
  }

  function activeItems() {
    return state.items.slice().sort(function (a, b) {
      return (Number(a.tOrder) || 0) - (Number(b.tOrder) || 0) || (Number(a.cOrder) || 0) - (Number(b.cOrder) || 0);
    });
  }

  function subjectNames() {
    const list = [];
    for (const it of activeItems()) if (!list.includes(it.subject)) list.push(it.subject);
    return list;
  }

  function currentSubject() {
    const all = activeItems();
    const subjects = [];
    for (const it of all) if (!subjects.includes(it.subject)) subjects.push(it.subject);
    const page = pageSubjectState();
    let chosen = null;
    if (page.known) {
      if (page.onList) {
        chosen = null;
      } else if (page.label) {
        chosen = matchingSubject(subjects, page.label) || page.label;
      }
    } else if (state.current && subjects.includes(state.current)) {
      chosen = state.current;
    } else if (state.activeSubject && subjects.includes(state.activeSubject)) {
      chosen = state.activeSubject;
    } else {
      chosen = subjects[0] || null;
    }
    state.activeSubject = chosen;
    return chosen;
  }

  function subjectItems() {
    const subject = currentSubject();
    return subject ? activeItems().filter(function (it) { return it.subject === subject; }) : [];
  }

  function visibleItems() {
    const q = state.filter.trim().toLowerCase();
    const list = subjectItems();
    if (!q) return list;
    return list.filter(function (it) {
      return `${it.topic || ""} ${it.title || ""} ${it.display || ""}`.toLowerCase().includes(q);
    });
  }

  function isJobActive(job) { return !!(job && ACTIVE.includes(job.phase)); }
  function hasRetryableFailure(job) {
    return !!(job && state.jobItems && state.jobItems.jobId === job.id && Number(state.jobItems.failedCount) > 0);
  }
  function jobRelevant(job) {
    if (!job) return false;
    if (isJobActive(job)) return true;
    const subject = currentSubject();
    if (!subject) return false;
    if (!job.subject || job.subject === subject) return true;
    if (job.subject.indexOf(subject + "_") !== 0) return false;
    // Topic ZIP jobs are named "<subject>_<topic>". Make sure a longer
    // subject name in this classroom is not the real owner.
    return !subjectNames().some(function (name) {
      return name.length > subject.length && job.subject.indexOf(name + "_") === 0;
    });
  }
  function failedFileName(f) {
    return String((f && (f.display || f.name || f.title || (f.item && (f.item.display || f.item.title)))) || "File");
  }
  function failureBox(job) {
    if (!hasRetryableFailure(job) || isJobActive(job) || !jobRelevant(job) || state.hideJobId === job.id) return null;
    const count = Number(state.jobItems.failedCount) || 0;
    const items = Array.isArray(state.jobItems.items) ? state.jobItems.items : [];
    const box = el("section", "failures");
    box.setAttribute("aria-label", "Files that failed");
    box.append(el("div", "failures-title", count === 1 ? "1 file could not be downloaded" : `${count} files could not be downloaded`));
    if (items.length) {
      const ul = el("ul", "failure-list");
      for (const f of items.slice(0, 25)) {
        const li = el("li", "failure");
        li.append(el("span", "failure-name", failedFileName(f)), el("span", "failure-why", core.failureReasonText(f)));
        ul.append(li);
      }
      box.append(ul);
    }
    if (count > items.length) box.append(el("div", "failures-more", `and ${count - items.length} more`));
    return box;
  }
  function formatBytes(n) {
    const v = Number(n) || 0;
    if (v >= 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + " MB";
    if (v >= 1024) return Math.round(v / 1024) + " KB";
    return v + " B";
  }

  function reasonText(reason) {
    if (reason === "too-big") return "Subject is too large for one ZIP";
    if (reason === "expired") return "Links expired — Rescan for fresh links";
    if (reason === "all-failed") return "All files failed";
    if (reason === "save") return "Chrome could not save the ZIP";
    if (reason === "cancelled") return "Cancelled";
    if (reason === "busy") return "A download is already running";
    if (reason === "interrupted") return "Download was interrupted when the browser or extension restarted";
    if (reason === "generate" || reason === "lib") return "The ZIP could not be generated";
    return "The download could not be completed";
  }

  function jobErrorText(job) {
    const raw = String((job && job.error) || "");
    if (job.reason === "interrupted") {
      return raw ? "Download was interrupted: " + raw : "Download was interrupted when the browser or extension restarted";
    }
    const base = reasonText(job.reason);
    if (!raw) return base;
    return base + " — " + core.failureReasonText({ error: raw });
  }

  function jobText(job) {
    if (!job) return "";
    if (job.phase === "preflight") return "Preparing ZIP…";
    if (job.phase === "fetch") {
      const size = job.bytesDone ? " — " + formatBytes(job.bytesDone) + (job.bytesTotal ? " / " + formatBytes(job.bytesTotal) : "") : "";
      return `Fetching ${job.done || 0}/${job.total || 0}${size}`;
    }
    if (job.phase === "zip") return `Zipping ${Math.round(Number(job.zipPercent) || 0)}%…`;
    if (job.phase === "save") return job.kind === "many" ? `Downloading ${job.done || 0}/${job.total || 0}…` : "Saving ZIP…";
    if (job.phase === "done") {
      if (job.kind === "zip") return `Saved ${job.zipName || "ZIP"} — ${job.ok || 0} file(s)` + (job.fail ? `, ${job.fail} failed` : "");
      return `Completed ${job.ok || 0}/${job.total || 0} file(s)` + (job.fail ? ` — ${job.fail} failed` : "");
    }
    if (job.phase === "cancelled") return "Job cancelled. No partial ZIP was saved.";
    if (job.phase === "error") return "Failed: " + jobErrorText(job);
    return "";
  }

  function jobBanner(job) {
    if (!job || !jobRelevant(job)) return null;
    const active = isJobActive(job);
    if (!active && state.hideJobId === job.id) return null;
    const bad = job.phase === "error" || job.phase === "cancelled";
    const box = el("section", "job-status" + (active ? " active" : "") + (bad ? " error" : ""));
    box.setAttribute("role", "status");
    box.setAttribute("aria-label", "Download status");
    box.dataset.jobId = job.id || "";
    box.dataset.phase = job.phase || "";
    box.append(el("span", "job-line", jobText(job)));
    if (active) {
      box.append(click(el("button", "pill", "Cancel"), function () { void send({ type: "PU_CANCEL_JOB" }); }));
    }
    if (!active && job.phase === "done" && job.downloadId && job.kind === "zip") {
      box.append(click(el("button", "pill", "Show folder"), showFolder));
    }
    if (!active && hasRetryableFailure(job)) {
      box.append(click(el("button", "pill", "Retry failed"), retryFailed));
    }
    if (!active) {
      box.append(click(el("button", "pill", "Dismiss"), function () { state.hideJobId = job.id; scheduleRender(); }));
    }
    return box;
  }

  function jobPercent(job) {
    if (!job) return 0;
    if (job.phase === "zip") return Math.round(Number(job.zipPercent) || 0);
    if (job.phase === "save" || job.phase === "done") return 100;
    if (!job.total) return 0;
    return Math.min(100, Math.round(((Number(job.done) || 0) / Number(job.total)) * 100));
  }

  function guard(fn) {
    return function (event) {
      if (!event || event.isTrusted !== true) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (path.indexOf(shadow) === -1) return;
      fn(event);
    };
  }

  function click(el, fn) {
    el.addEventListener("click", guard(fn));
    return el;
  }

  function send(msg) {
    try { return Promise.resolve(chrome.runtime.sendMessage(msg)); }
    catch (e) { return Promise.reject(e); }
  }

  async function startZip(items, subject) {
    if (isJobActive(state.job)) return;
    state.notice = "";
    try {
      const r = await send({ type: "PU_DOWNLOAD_ZIP", items: items, subject: subject, source: "dock" });
      if (r && r.ok === false && r.reason === "too-big") {
        await startMany(items);
      } else if (r && r.allSkipped) {
        state.notice = "All files are already marked as downloaded.";
        scheduleRender();
      } else if (r && r.ok === false) {
        state.notice = reasonText(r.reason);
        scheduleRender();
      }
    } catch (e) { state.notice = "Could not start download."; scheduleRender(); }
  }

  async function startMany(items) {
    if (isJobActive(state.job)) return;
    state.notice = "";
    try {
      const r = await send({ type: "PU_DOWNLOAD_MANY", items: items, source: "dock" });
      if (r && r.allSkipped) {
        state.notice = "All files are already marked as downloaded.";
        scheduleRender();
      } else if (r && r.ok === false) {
        state.notice = reasonText(r.reason);
        scheduleRender();
      }
    } catch (e) { state.notice = "Could not start download."; scheduleRender(); }
  }

  function retryFailed() {
    const items = ((state.jobItems && state.jobItems.items) || []).map(function (f) { return f && (f.item || f); }).filter(function (i) { return i && i.url; });
    if (!items.length) return;
    if (state.jobItems.kind === "zip") void startZip(items, (state.job && state.job.subject) || currentSubject() || "Subject");
    else void startMany(items);
  }

  function showFolder() {
    const id = state.job && state.job.downloadId;
    if (id) void send({ type: "PU_SHOW_DOWNLOAD", id: id }).catch(function () {});
  }

  function closePanel(event) {
    if (event) event.stopPropagation();
    state.expanded = false;
    render();
    try {
      const target = shadow.querySelector(".fab");
      if (target) target.focus();
    } catch (e) { /* focus is optional */ }
  }

  async function rescan() {
    // injected.js listens for this same-world message (the bridge's scanner).
    window.postMessage({ type: "PU_SCAN" }, "*");
  }

  function toggleExpanded(event) {
    if (event) event.stopPropagation();
    state.expanded = !state.expanded;
    if (state.expanded) state.notice = "";
    render();
    try {
      const target = state.expanded
        ? shadow.querySelector('[data-focus-id="dock-search"]')
        : shadow.querySelector('button[aria-label="Expand SuperK download dock"]');
      if (target) target.focus();
    } catch (e) { /* focus is optional */ }
  }

  function addHead(parent, compact) {
    const bar = el("div", compact ? "bar" : "title-row");
    bar.append(el("span", "brand", "◈ SuperK"));
    const items = subjectItems();
    const subject = currentSubject();
    const page = pageSubjectState();
    const busy = isJobActive(state.job);
    function addRescan() {
      bar.append(click(el("button", "pill", "Rescan"), function () { void rescan(); }));
    }
    if (state.noAuth) {
      bar.append(el("span", "subject", "Sign in to the portal, then Rescan"));
      addRescan();
      return bar;
    }
    if (state.protocol !== core.PU_PROTOCOL_VERSION && state.items.length) {
      bar.append(el("span", "subject", "Press Ctrl+Shift+R to reconnect SuperK"));
      return bar;
    }
    if (!state.scannedAt && !state.items.length) {
      bar.classList.add("scanning");
      const sub = el("span", "subject");
      const label = subject || "";
      sub.append(el("span", "signal"), document.createTextNode(label ? `${label} — scanning classroom…` : "Scanning classroom…"));
      bar.append(sub);
      return bar;
    }
    if (!subject) {
      const subjects = subjectNames();
      if (page.known && page.onList && subjects.length) {
        // The live classroom opens on its subject list. Nothing is selected
        // yet, so never borrow the first subject's name or file count.
        bar.append(el("span", "subject", "Choose a subject"));
        bar.append(el("span", "count", `${subjects.length} subject${subjects.length === 1 ? "" : "s"}`));
        return bar;
      }
      if (page.known && page.onList) {
        bar.append(el("span", "subject", "No downloadable files found"));
        bar.append(el("span", "count", "0 files"));
        addRescan();
        return bar;
      }
      bar.append(el("span", "subject", "No files found yet"));
      addRescan();
      return bar;
    }
    const subjEl = el("span", "subject", subject);
    subjEl.title = subject;
    if (state.fallback) { const d = el("span", "note-dot"); subjEl.prepend(d); }
    bar.append(subjEl);
    if (!items.length) {
      bar.append(el("span", "count", "0 files"));
      addRescan();
      return bar;
    }
    const count = el("span", "count", state.fallback ? `Viewer cache · ${items.length} files` : `${items.length} files`);
    const download = click(el("button", "pill ink", "Download all"), function () { void startZip(subjectItems(), currentSubject() || "Subject"); });
    download.type = "button";
    download.disabled = busy;
    download.title = busy ? "A download is already running" : `Download all ${items.length} files in ${subject}`;
    bar.append(count, download);
    return bar;
  }

  function makeCheckbox(checked, onChange) {
    const cb = el("input");
    cb.type = "checkbox";
    cb.checked = checked;
    cb.addEventListener("change", guard(onChange));
    return cb;
  }

  function renderCollapsed() {
    const wrap = el("div", "fab-wrap");
    const toggle = click(el("button", "fab"), toggleExpanded);
    toggle.type = "button";
    toggle.setAttribute("aria-label", "Expand SuperK download dock");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-describedby", "superk-fab-status");
    const subject = currentSubject();
    const count = subject ? subjectItems().length : 0;
    toggle.title = subject
      ? (count ? `SuperK — ${subject}: ${count} file${count === 1 ? "" : "s"}` : `SuperK — ${subject}: no downloadable files`)
      : "SuperK — open to choose a subject";
    const mark = el("span", "fab-mark", "K");
    mark.setAttribute("aria-hidden", "true");
    toggle.append(mark);
    if (count > 0) {
      const badge = el("span", "fab-count", String(count));
      badge.setAttribute("aria-hidden", "true");
      toggle.append(badge);
    }
    const status = el("span", "sr-only",
      subject
        ? (count ? `${count} file${count === 1 ? "" : "s"} in ${subject}. Expand SuperK download dock.` : `${subject}: no downloadable files. Expand SuperK download dock.`)
        : "No subject selected. Expand SuperK download dock.");
    status.id = "superk-fab-status";
    toggle.append(status);
    wrap.append(toggle);
    return wrap;
  }

  function appendProgress(panel, job) {
    if (!job) return;
    if ((job.phase === "save" && job.kind === "zip") || job.phase === "zip") {
      const p = el("div", "progress"); const span = el("span"); span.style.width = jobPercent(job) + "%"; p.append(span);
      p.setAttribute("role", "progressbar"); p.setAttribute("aria-valuemin", "0"); p.setAttribute("aria-valuemax", "100"); p.setAttribute("aria-valuenow", String(jobPercent(job)));
      panel.append(p);
    }
    if (job.kind === "many" && isJobActive(job)) {
      const p = el("div", "progress"); const span = el("span"); span.style.width = jobPercent(job) + "%"; p.append(span);
      p.setAttribute("role", "progressbar"); p.setAttribute("aria-valuemin", "0"); p.setAttribute("aria-valuemax", "100"); p.setAttribute("aria-valuenow", String(jobPercent(job)));
      panel.append(p);
    }
  }

  function renderExpanded(panel) {
    if (!panel) panel = el("div", "dock");
    const head = addHead(null, false);
    const close = click(el("button", "icon-btn"), closePanel);
    close.type = "button";
    close.append(svgIcon("close"));
    close.setAttribute("aria-label", "Close SuperK download panel");
    close.title = "Close panel";
    head.append(close);
    panel.append(head);

    const body = el("div", "pad");
    const subject = currentSubject();
    const page = pageSubjectState();
    const busy = isJobActive(state.job);
    const job = state.job;

    if (state.notice) body.append(el("div", "notice", state.notice));
    if (state.fallback && state.error) {
      body.append(el("div", "notice error", `Could not load the full subject list: ${core.failureReasonText({ error: state.error })}. Showing files already seen on this page.`));
    }
    const banner = jobBanner(job);
    if (banner) body.append(banner);

    // The classroom's subject list: no subject has been chosen yet, so show
    // a neutral prompt instead of guessing the first subject's files.
    if (!subject) {
      const toolbar = el("div", "toolbar");
      toolbar.append(click(el("button", "pill", "Rescan"), function () { void rescan(); }));
      body.append(toolbar);
      let message = "Choose a subject in the classroom to see its files and download them.";
      if (!state.items.length && !state.scannedAt) message = "Scanning classroom files…";
      else if (!state.items.length && !(page.known && page.onList)) message = "No downloadable files found in this classroom yet.";
      body.append(el("div", "empty", message));
      body.append(el("span", "fine", "Independent student tool · Personal study use"));
      panel.append(body);
      appendProgress(panel, job);
      return panel;
    }

    const toolbar = el("div", "toolbar");
    const search = el("label", "search");
    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = "Search · topic · title";
    input.setAttribute("aria-label", "Search classroom files");
    input.value = state.filter;
    input.dataset.focusId = "dock-search";
    input.addEventListener("input", guard(function (event) { state.filter = event.target.value; scheduleRender(); }));
    search.append(input);
    toolbar.append(search);
    toolbar.append(click(el("button", "pill", "Rescan"), function () { void rescan(); }));

    const items = visibleItems();
    const selectAll = click(el("button", "pill", "Select all"), function () {
      for (const it of items) state.selection.add(it.url);
      render();
    });
    selectAll.type = "button";
    selectAll.dataset.focusId = "dock-select-all";
    selectAll.setAttribute("aria-label", "Select all matching files");
    toolbar.append(selectAll);
    const clearSel = click(el("button", "pill pill-icon"), function () { state.selection.clear(); render(); });
    clearSel.type = "button";
    clearSel.dataset.focusId = "dock-clear-selection";
    clearSel.append(svgIcon("close"));
    clearSel.setAttribute("aria-label", "Clear selection");
    clearSel.title = "Clear selection";
    toolbar.append(clearSel);
    body.append(toolbar);

    const failedBox = failureBox(job);

    if (!state.items.length) {
      if (failedBox) body.append(failedBox);
      body.append(el("div", "empty", "No files found in this subject yet."));
    } else if (!items.length) {
      if (failedBox) body.append(failedBox);
      body.append(el("div", "empty", "No files match this search."));
    } else {
      const list = el("div", "list");
      if (failedBox) list.append(failedBox);
      const groups = new Map();
      for (const it of items) {
        const k = it.topic || "Files";
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(it);
      }
      for (const [topic, arr] of groups) {
        const group = el("div", "group");
        const gh = el("div", "ghead");
        const folded = state.collapsed.has(topic);
        const rows = el("div", "rows");
        rows.hidden = folded;
        const gtoggle = click(el("button", "gtoggle"), function () {
          const opening = state.collapsed.has(topic);
          if (opening) state.collapsed.delete(topic);
          else state.collapsed.add(topic);
          gtoggle.setAttribute("aria-expanded", String(opening));
          rows.hidden = !opening;
        });
        gtoggle.type = "button";
        gtoggle.setAttribute("aria-expanded", String(!folded));
        const chev = el("span", "chev");
        chev.setAttribute("aria-hidden", "true");
        chev.append(svgIcon("chevron"));
        const gt = el("span", "gt", `${topic} · ${arr.length} file${arr.length > 1 ? "s" : ""}`);
        gt.title = topic;
        gtoggle.append(chev, gt);
        const tz = click(el("button", "topic-zip", "Topic ZIP"), function () {
          const listItems = subjectItems().filter(function (it) { return (it.topic || "Files") === topic; });
          void startZip(listItems, `${currentSubject() || "Subject"}_${topic}`);
        });
        tz.type = "button";
        tz.disabled = busy;
        tz.title = `Download ${topic} as a ZIP`;
        tz.setAttribute("aria-label", `Topic ZIP: download ${topic}`);
        gh.append(gtoggle, tz);
        for (const it of arr) {
          const row = el("div", "row");
          const cb = makeCheckbox(state.selection.has(it.url), function (ev) {
            if (ev.target.checked) state.selection.add(it.url); else state.selection.delete(it.url);
            updateSelectionText();
          });
          cb.setAttribute("aria-label", "Select " + (it.display || it.title || "file"));
          const rt = el("span", "rt", it.display || it.title || "Document");
          rt.title = it.display || it.title || "Document";
          try { if (schema.hasHistory(state.history, it.url)) rt.append(el("span", "downloaded", "downloaded")); } catch (e) { /* ignore */ }
          const dl = click(el("button", "row-dl"), function () { void startMany([it]); });
          dl.append(svgIcon("download"));
          dl.disabled = busy;
          dl.setAttribute("aria-label", "Download " + (it.display || it.title || "file"));
          dl.title = "Download this file";
          row.append(cb, rt, dl);
          rows.append(row);
        }
        group.append(gh, rows);
        list.append(group);
      }
      body.append(list);
    }

    const foot = el("div", "foot");
    foot.append(el("span", "sel", `${state.selection.size} selected`));
    const dlSel = click(el("button", "pill ink", "Download selected"), function () {
      const picked = subjectItems().filter(function (it) { return state.selection.has(it.url); });
      if (picked.length) void startMany(picked);
    });
    dlSel.type = "button";
    dlSel.id = "dock-download-selected";
    foot.append(dlSel);
    body.append(foot);
    body.append(el("span", "fine", "Independent student tool · Personal study use"));
    panel.append(body);

    appendProgress(panel, job);
    return panel;
  }

  function render() {
    if (!shadow || !root) return;
    if (!state.routeOk || !state.settings.dockEnabled) {
      host.style.display = "none";
      return;
    }
    host.style.display = "";
    const activeEl = shadow.activeElement;
    const focusId = activeEl && activeEl.dataset ? activeEl.dataset.focusId : "";
    const activeFab = !!(activeEl && activeEl.classList && activeEl.classList.contains("fab"));
    const caret = activeEl && typeof activeEl.selectionStart === "number" ? activeEl.selectionStart : null;
    const panel = el("div", "dock");
    const node = state.expanded ? renderExpanded(panel) : renderCollapsed();
    node.setAttribute("role", "region");
    node.setAttribute("aria-label", "SuperK download dock");
    root.textContent = "";
    root.append(node);
    if (focusId) {
      const el2 = shadow.querySelector('[data-focus-id="' + focusId + '"]');
      if (el2) {
        try {
          el2.focus();
          if (caret != null && typeof el2.setSelectionRange === "function") el2.setSelectionRange(caret, caret);
        } catch (e) { /* focus not critical */ }
      }
    }
    if (activeFab) {
      const fab = shadow.querySelector(".fab");
      if (fab) {
        try { fab.focus(); } catch (e) { /* focus not critical */ }
      }
    }
    updateSelectionText();
    requestLift();
  }

  function updateSelectionText() {
    try {
      const sel = shadow.querySelector(".foot .sel");
      if (sel) sel.textContent = `${state.selection.size} selected`;
      const btn = shadow.querySelector("#dock-download-selected");
      if (btn) btn.disabled = state.selection.size === 0 || isJobActive(state.job);
    } catch (e) { /* ignore */ }
  }

  function scheduleRender() {
    if (renderFrame) return;
    renderFrame = requestAnimationFrame(function () { renderFrame = 0; render(); });
  }

  function requestLift() {
    if (liftFrame) return;
    liftFrame = requestAnimationFrame(function () { liftFrame = 0; computeLift(); });
  }

  function computeLift() {
    try {
      const vh = window.innerHeight;
      let minTop = vh;
      let found = false;
      const probes = [0.15, 0.5, 0.85, Math.max(0, window.innerWidth - 24)];
      for (const x of probes) {
        let node = document.elementFromPoint(Math.round(x), vh - 2);
        for (let level = 0; node && level < 8; level++, node = node.parentElement) {
          if (node === host || node === shadow) continue;
          const cs = getComputedStyle(node);
          if (cs.position === "fixed" || cs.position === "sticky") {
            const r = node.getBoundingClientRect();
            if (r.height > 0 && r.bottom > vh - 2 && r.top < vh) {
              found = true;
              minTop = Math.min(minTop, r.top);
            }
          }
        }
      }
      // Only lift when a bottom-docked page element is actually in the way.
      // With no obstruction the dock sits at the true bottom edge; a lift is
      // capped so the panel still has room for its title + actions on short screens.
      const maxLift = Math.min(160, Math.max(0, Math.round(vh * 0.25)));
      const lift = found ? Math.max(0, Math.min(maxLift, vh - minTop + 10)) : 0;
      host.style.setProperty("--sk-lift", lift + "px");
    } catch (e) { /* ignore */ }
  }

  async function refreshAll() {
    if (cleanup) return;
    try {
      if (!chrome.runtime || !chrome.runtime.id) { teardown(); return; }
      state.routeOk = isClassroomRoute();
      state.room = getRoomId() || "";
      if (!state.routeOk) { cleanupPanel(); scheduleRender(); return; }
      state.settings = await schema.readSettings(chrome.storage.local);
      if (!state.settings.dockEnabled) { scheduleRender(); return; }
      state.history = await schema.readHistory(chrome.storage.local);
      const cache = await schema.readClassroomCache(chrome.storage.local, state.room);
      const oldKey = state.lastSubjectKey;
      state.items = cache.items || [];
      state.current = cache.current || null;
      state.bridge = cache.bridge || null;
      state.protocol = cache.v == null ? null : cache.v;
      state.fallback = !!cache.fallback;
      state.error = cache.error || "";
      state.noAuth = !!cache.noAuth;
      state.scannedAt = cache.scannedAt || 0;

      const got = await chrome.storage.local.get(["pu_job", "pu_job_items"]);
      state.job = got.pu_job || null;
      state.jobItems = got.pu_job_items || null;
      // Include whether files have arrived yet: on a fresh classroom the dock
      // can mount while the page breadcrumb is already known and the scan is
      // still empty. The first real file list must initialise the selection
      // for that subject instead of keeping the empty pre-scan selection.
      const activeKey = (currentSubject() || "") + "|" + (state.room || "") + "|" + (state.items.length ? "files" : "none");
      if (state.lastSubjectKey !== activeKey) {
        state.selectionInitialized = false;
        state.lastSubjectKey = activeKey;
        state.collapsed.clear();
        state.notice = "";
      }
      if (!state.selectionInitialized) {
        state.selection = new Set(subjectItems().map(function (it) { return it.url; }));
        state.selectionInitialized = true;
      } else {
        const allowed = new Set(subjectItems().map(function (it) { return it.url; }));
        state.selection = new Set(Array.from(state.selection).filter(function (u) { return allowed.has(u); }));
      }
      if (state.job && state.job.phase === "done" && !hasRetryableFailure(state.job) && state.hideJobId !== state.job.id) {
        const id = state.job.id;
        setTimeout(function () {
          if (state.job && state.job.id === id && state.job.phase === "done") { state.hideJobId = id; scheduleRender(); }
        }, 8000);
      }
      if (oldKey !== activeKey) state.expanded = state.expanded && (!!state.items.length || !!state.error || state.fallback || state.noAuth);
      scheduleRender();
    } catch (e) { /* fail closed for UI, leave LMS usable */ }
  }

  function cleanupPanel() {
    state.items = [];
    state.job = null;
    state.expanded = false;
    state.error = "";
  }

  function scheduleRefresh() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(function () { refreshTimer = 0; void refreshAll(); }, 60);
  }

  function teardown() {
    cleanup = true;
    try { if (routeTimer) clearInterval(routeTimer); } catch (e) { /* ignore */ }
    try { chrome.storage.onChanged.removeListener(onStorage); } catch (e) { /* ignore */ }
    try { window.removeEventListener("resize", onResize); } catch (e) { /* ignore */ }
    try { window.removeEventListener("popstate", scheduleRefresh); } catch (e) { /* ignore */ }
    try { if (host && host.parentNode) host.parentNode.removeChild(host); } catch (e) { /* ignore */ }
    host = shadow = root = null;
  }

  function onStorage(changes, area) {
    if (area !== "local") return;
    const keys = Object.keys(changes);
    if (!keys.length) return;
    scheduleRefresh();
  }

  function onResize() { requestLift(); }

  function buildHost() {
    if (host) return;
    host = document.createElement(HOST_TAG);
    shadow = host.attachShadow({ mode: "open" });
    try {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLE);
      shadow.adoptedStyleSheets = [sheet];
    } catch (e) {
      const st = document.createElement("style");
      st.textContent = STYLE;
      shadow.appendChild(st);
    }
    root = document.createElement("div");
    root.className = "dock-root";
    shadow.appendChild(root);
    document.documentElement.appendChild(host);
  }

  function boot() {
    if (typeof document === "undefined" || !document.documentElement) return;
    try {
      buildHost();
    } catch (e) { return; }
    if (!state.settings.dockEnabled) { /* listener may still enable later */ }
    chrome.storage.onChanged.addListener(onStorage);
    try {
      if (chrome.storage.session && chrome.storage.session.remove) {
    // Early releases could hide the dock for the whole browser session with no
        // visible way back. Ignore and clear that legacy flag on upgrade.
        chrome.storage.session.remove("pu_dock_dismissed", function () { /* ignore */ });
      }
    } catch (e) { /* session storage is optional */ }
    shadow.addEventListener("keydown", guard(function (event) {
      if (event.key === "Escape" && state.expanded) {
        event.preventDefault();
        closePanel(event);
      }
    }));
    window.addEventListener("resize", onResize);
    window.addEventListener("popstate", scheduleRefresh);
    let watchedSubject = pageSubjectName();
    routeTimer = setInterval(function () {
      if (cleanup) return;
      try {
        if (!chrome.runtime || !chrome.runtime.id) { teardown(); return; }
      } catch (e) { teardown(); return; }
      const route = isClassroomRoute();
      if (route !== state.routeOk) {
        state.routeOk = route;
        state.expanded = false;
        watchedSubject = pageSubjectName();
        scheduleRefresh();
      }
      else if (route) {
        const pageSubject = pageSubjectName();
        if (pageSubject !== watchedSubject) { watchedSubject = pageSubject; scheduleRefresh(); }
      }
    }, 1500);
    document.addEventListener("fullscreenchange", function () {
      if (document.fullscreenElement) { state.routeOk = false; scheduleRender(); }
      else { state.routeOk = isClassroomRoute(); scheduleRefresh(); }
    });
    void refreshAll();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();

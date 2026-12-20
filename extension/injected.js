/* injected.js — runs in page MAIN world, can read localStorage + call platform API */
(function () {
  const API = "https://platform-api.edorer.com/api";
  const MSG = "PU_PDFS";
  const PU_PROTOCOL_VERSION = 3;

  function classroomId() {
    const m = location.href.match(/\/classrooms\/([a-f0-9]{16,})/i);
    return m ? m[1] : null;
  }

  function session() {
    try {
      const s = JSON.parse(localStorage.getItem("edorer.auth.session") || "{}");
      if (!s.accessToken || !s.token) return null;
      return s;
    } catch {
      return null;
    }
  }

  /* The live portal's `/subjects` body is not plain JSON: it is
     `{response:"<iv>.<ciphertext>", z:1}` (AES-GCM, then gzip). This mirrors
     the public portal client's aes-gcm-v2+gzip decoder. The key is a
     client-side constant shipped in the portal bundle, not a user secret. */
  const API_CIPHER_PASSPHRASE = "edor3rPlatfm:Ex@Mn8q!CipherEnvel0pe-2026";

  function b64UrlBytes(value) {
    const t = String(value).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(value).length + 3) % 4);
    const bin = atob(t);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  let apiCipherKey = null;
  function getApiCipherKey() {
    if (!apiCipherKey) {
      apiCipherKey = crypto.subtle.digest("SHA-256", new TextEncoder().encode(API_CIPHER_PASSPHRASE)).then(function (raw) {
        return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
      });
    }
    return apiCipherKey;
  }

  async function decodeSubjectsEnvelope(body) {
    if (body && Array.isArray(body.items)) return body;
    if (!body || typeof body.response !== "string") throw new Error("subjects response is not a recognizable envelope");
    if (!globalThis.crypto || !crypto.subtle) throw new Error("crypto.subtle is unavailable");
    const sep = body.response.indexOf(".");
    if (sep <= 0) throw new Error("cipher: malformed envelope");
    const iv = b64UrlBytes(body.response.slice(0, sep));
    const encrypted = b64UrlBytes(body.response.slice(sep + 1));
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, await getApiCipherKey(), encrypted));
    let bytes = plain;
    if (body.z === 1 || body.z === "1") {
      if (typeof DecompressionStream !== "function") throw new Error("DecompressionStream is unavailable");
      const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function fileExtFromUrl(url) {
    try {
      const path = decodeURIComponent(new URL(url, "https://elearning.paruluniversity.ac.in/").pathname);
      const m = path.slice(path.lastIndexOf("/") + 1).match(/\.([a-z0-9]{1,8})$/i);
      return m ? m[1].toLowerCase() : "";
    } catch {
      return "";
    }
  }

  function downloadableUrl(url) {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return false;
    const ext = fileExtFromUrl(url);
    if (!ext) return false;
    return !/^(html?|php|jsp|aspx?|cgi)$/i.test(ext);
  }

  function fileNameFromUrl(url) {
    try {
      const path = decodeURIComponent(new URL(url).pathname);
      return path.slice(path.lastIndexOf("/") + 1).replace(/\.[a-z0-9]{1,8}$/i, "");
    } catch {
      return "";
    }
  }

  // Subject detection: breadcrumb is [Subjects] on root, and
  // [Subjects] > current span deeper. On the live site the current subject is
  // a span[aria-current=page], NOT a button, so include it explicitly.
  function crumbCandidate() {
    try {
      const nav = document.querySelector('nav[aria-label="Breadcrumb"]');
      if (!nav) return null;
      const bits = [...nav.querySelectorAll('button, [aria-current="page"]')]
        .map((b) => b.textContent.replace(/\s+/g, " ").trim()).filter(Boolean);
      if (!bits.length) return null;
      if (bits.length === 1) return /^subjects$/i.test(bits[0]) ? null : bits[0];
      if (/^subjects$/i.test(bits[0])) return bits[1];
      return bits[bits.length - 1];
    } catch {
      return null;
    }
  }
  function fuzzy(names, cand) {
    if (!cand) return null;
    const c = cand.toLowerCase();
    for (const n of names || []) {
      const l = String(n).toLowerCase();
      if (l === c || l.includes(c) || c.includes(l)) return n;
    }
    return cand;
  }
  function post(d) {
    d.v = PU_PROTOCOL_VERSION;
    d.currentSubject = fuzzy(d.names, crumbCandidate());
    delete d.names;
    window.postMessage(d, "*");
  }
  const VIEWER_FILE_EXTS = new Set(["pdf", "pptx", "ppt", "docx", "doc", "xlsx", "xls", "mp4", "webm", "mov", "m4v"]);
  function perfFiles() {
    try {
      return performance
        .getEntriesByType("resource")
        .map((r) => r.name)
        .filter((u) => downloadableUrl(u) && VIEWER_FILE_EXTS.has(fileExtFromUrl(u)))
        .filter((u, i, a) => a.indexOf(u) === i)
        .map((url) => {
          const ext = fileExtFromUrl(url) || "pdf";
          const title = titleCase(slugName(url) || fileNameFromUrl(url));
          return { subject: "Current view", topic: "Viewer cache", title, display: title, url, kind: ext, ext };
        });
    } catch {
      return [];
    }
  }
  function fallbackFiles() {
    const subject = crumbCandidate() || "Current view";
    return perfFiles().map(function (it) { return Object.assign({}, it, { subject: subject }); });
  }

  let busy = false;
  let pendingScan = false;
  // Component-name resolution: faculty often title every file "PPT" / "Assignments".
  // The real unit name lives in the file-URL slug (…-unit-1.pdf). Prefer it when
  // the API title is generic, and number the leftovers so names stay unique.
  function norm(s) {
    return String(s || "").toLowerCase().replace(/^[0-9.\s]+/, "").replace(/s$/, "").trim();
  }
  function slugName(url) {
    try {
      let f = fileNameFromUrl(url);
      f = f.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-?/i, "");
      f = f.replace(/^\d+-?/, "");
      return f.replace(/[-_.]+/g, " ").trim();
    } catch {
      return "";
    }
  }
  function titleCase(s) {
    return String(s).split(" ").filter(Boolean).map((w) =>
      (w.length <= 3 && /\d/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))
    ).join(" ");
  }
  // Compact duplicate base: "PPTs" -> "PPT", "Assignments" -> "Assignment".
  // Single alpha words number tightly (PPT1); years/phrases keep a space.
  function compactBase(title) {
    let b = String(title || "").trim();
    if (/s$/i.test(b) && b.length > 3 && !/\s/.test(b)) b = b.slice(0, -1);
    return b;
  }
  function resolveNames(items) {
    const byTopic = new Map();
    for (const it of items) {
      const k = it.subject + "\u0000" + it.topic;
      if (!byTopic.has(k)) byTopic.set(k, []);
      byTopic.get(k).push(it);
    }
    for (const arr of byTopic.values()) {
      const counts = Object.create(null);
      for (const it of arr) counts[it.title] = (counts[it.title] || 0) + 1;
      const used = Object.create(null);
      for (const it of arr) {
        const generic = norm(it.title) === norm(it.topic) || (counts[it.title] || 0) > 1;
        const cand = slugName(it.url);
        let name = (generic && cand) ? titleCase(cand) : it.title;
        if (!name) name = it.title;
        if (generic && !cand) {
          const n = arr.filter((x) => x.title === it.title).indexOf(it) + 1;
          const base = compactBase(it.title);
          name = /^[A-Za-z]+$/.test(base) ? `${base}${n}` : `${it.title} ${n}`;
        }
        if (used[name]) {
          used[name] += 1;
          name = `${name} ${used[name]}`;
        } else {
          used[name] = 1;
        }
        const ext = it.ext || fileExtFromUrl(it.url) || "pdf";
        if (ext && !new RegExp("\\." + ext + "$", "i").test(name)) name += "." + ext;
        it.display = name;
      }
    }
    return items;
  }

  async function scan() {
    // A breadcrumb/route change can arrive while the API request for the
    // previous scan is still in flight. Remember it and run once more with a
    // fresh breadcrumb instead of dropping the navigation entirely.
    if (busy) { pendingScan = true; return; }
    busy = true;
    try {
    const cid = classroomId();
    // Content scripts now load on the whole portal host so a login/list page
    // can SPA-navigate into a classroom without a full refresh. Never scan
    // or fall back to viewer-cache files outside an actual classroom route.
    if (!cid) return;
    post({ type: MSG, status: "scanning", classroomId: cid }, "*");
    const sess = session();
    if (!sess) {
      const fb = fallbackFiles();
      post({ type: MSG, status: "done", classroomId: cid, items: fb, fallback: true, noAuth: true }, "*");
      return;
    }
    try {
      const r = await fetch(`${API}/classrooms/${cid}/subjects`, {
        headers: {
          authorization: "Bearer " + sess.accessToken,
          authorizationtoken: sess.token,
          accept: "application/json"
        }
      });
      if (!r.ok) throw new Error("subjects HTTP " + r.status);
      const j = await decodeSubjectsEnvelope(await r.json());
      if (!j || !Array.isArray(j.items)) throw new Error("subjects response has no items array");
      const subjects = j.items;
      const items = [];
      let skipped = 0;
      for (const subj of subjects) {
        for (const t of subj.topics || []) {
          for (const c of t.content || []) {
            if (!downloadableUrl(c.url)) { skipped++; continue; }
            const ext = fileExtFromUrl(c.url) || "pdf";
            items.push({
              subject: subj.name || "Subject",
              topic: t.label || "Topic",
              title: c.title || fileNameFromUrl(c.url) || "Document",
              url: c.url,
              kind: ext,
              ext: ext,
              tOrder: typeof t.order === "number" ? t.order : 0,
              cOrder: typeof c.order === "number" ? c.order : 0
            });
          }
        }
      }
      // Merge viewer-cache files not already in the API (dedup by URL).
      const seen = new Set(items.map((i) => i.url));
      const crumbSubject = fuzzy(subjects.map((s) => s.name), crumbCandidate());
      for (const p of perfFiles()) if (!seen.has(p.url)) items.push(Object.assign({}, p, { subject: crumbSubject || p.subject }));
      resolveNames(items);
      post({ type: MSG, status: "done", classroomId: cid, items, fallback: false, skipped, names: subjects.map((s) => s.name) }, "*");
    } catch (e) {
      const fb = fallbackFiles();
      post({ type: MSG, status: "done", classroomId: cid, items: fb, fallback: true, error: String(e).slice(0, 300) }, "*");
    }
  } finally {
    busy = false;
    if (pendingScan) {
      pendingScan = false;
      setTimeout(scan, 0);
    }
  }
  }

  window.addEventListener("message", (ev) => {
    if (ev.source !== window) return;
    if (ev.data && ev.data.type === "PU_SCAN") scan();
  });
  // auto-scan on SPA navigation: the URL often changes only the breadcrumb —
  // watch it with a MutationObserver and keep a 5 s safety interval (P-11).
  let last = location.href;
  let lastCrumb = "";
  function crumbSig() {
    try {
      const nav = document.querySelector('nav[aria-label="Breadcrumb"]');
      return nav ? nav.textContent.replace(/\s+/g, " ").trim() : "";
    } catch {
      return "";
    }
  }
  function checkNow() {
    let rescanned = false;
    if (location.href !== last) {
      last = location.href;
      lastCrumb = crumbSig();
      scan();
      rescanned = true;
    }
    if (!rescanned) {
      const sig = crumbSig();
      if (sig && sig !== lastCrumb) {
        lastCrumb = sig;
        scan();
      }
    }
  }

  let crumbObserver = null;
  let observedNav = null;
  function observeCrumb() {
    let nav = null;
    try { nav = document.querySelector('nav[aria-label="Breadcrumb"]'); } catch (e) { nav = null; }
    if (nav === observedNav) return;
    if (crumbObserver) crumbObserver.disconnect();
    observedNav = nav;
    if (nav && typeof MutationObserver === "function") {
      crumbObserver = new MutationObserver(checkNow);
      crumbObserver.observe(nav, { childList: true, subtree: true, characterData: true });
    }
  }

  window.addEventListener("popstate", checkNow);
  window.addEventListener("hashchange", checkNow);
  try {
    if (window.navigation && typeof window.navigation.addEventListener === "function") {
      window.navigation.addEventListener("navigate", function () { setTimeout(checkNow, 0); });
    }
  } catch (e) { /* Navigation API is optional */ }
  observeCrumb();
  lastCrumb = crumbSig();
  scan();
  const safetyTimer = setInterval(function () { observeCrumb(); checkNow(); }, 5000);
  void safetyTimer;
})();

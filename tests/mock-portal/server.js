// Tiny local classroom fixture server. Never contacts the real LMS.
const http = require("http");
const { PORT, CLASSROOM_ID } = require("./fixtures.js");

function pdf(label) {
  return Buffer.from("%PDF-1.7\n% SuperK mock " + label + "\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "utf8");
}

function send(res, status, headers, body) {
  res.writeHead(status, Object.assign({ "Cache-Control": "no-store" }, headers || {}));
  res.end(res.omitBody ? undefined : body);
}

function page(cid) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Mock classroom — ${cid}</title>
<style>
body{margin:0;padding:24px;background:#f3f0e7;color:#2a2529;font:16px/1.5 system-ui,sans-serif}
main{max-width:700px;margin:0 auto} h1{font-size:30px;line-height:1.1}
.card{padding:20px;background:#fbf9f3;border:1px solid #2a2529;border-radius:16px;margin:14px 0}
nav{display:flex;gap:8px;flex-wrap:wrap} nav button{padding:8px 12px;background:#fbf9f3;border:1px solid #2a2529;border-radius:99px}
</style></head>
<body><main>
<nav aria-label="Breadcrumb"><button type="button">Subjects</button><span aria-current="page">Discrete Mathematics</span></nav>
<h1>Classroom</h1>
<div class="card">Synthetic classroom for SuperK automated tests. This page is not Parul University.</div>
<div class="card">Unit 1 · Unit 2 · Assignment 1 · Assignment 2</div>
</main></body></html>`;
}

function portalShell() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Mock portal SPA</title>
<style>body{margin:0;padding:24px;background:#f3f0e7;color:#2a2529;font:16px/1.5 system-ui,sans-serif}</style>
</head><body><main>
<h1>Portal</h1><p>SPA shell: no classroom route yet.</p>
<button id="open-classroom" type="button">Open classroom without reloading</button>
</main><script>
document.getElementById("open-classroom").addEventListener("click", function () {
  history.pushState({}, "", "/classrooms/${CLASSROOM_ID}/student");
  window.dispatchEvent(new PopStateEvent("popstate"));
});
</script></body></html>`;
}

const server = http.createServer(function (req, res) {
  const url = new URL(req.url, "http://127.0.0.1");
  const pathname = url.pathname;
  const get = req.method === "GET" || req.method === "HEAD";
  res.omitBody = req.method === "HEAD";
  if (get && pathname === "/classrooms") {
    return send(res, 200, { "Content-Type": "text/html; charset=utf-8" }, portalShell());
  }
  if (get && /^\/classrooms\/[a-f0-9]{16,}\/student$/i.test(pathname)) {
    const m = pathname.match(/\/classrooms\/([a-f0-9]{16,})\/student/i);
    return send(res, 200, { "Content-Type": "text/html; charset=utf-8" }, page(m[1]));
  }
  if (get && pathname === "/health") return send(res, 200, { "Content-Type": "text/plain" }, "ok");
  if (get && pathname === "/favicon.ico") return send(res, 204, {}, "");
  if (get && pathname === "/pdf/missing.pdf") return send(res, 404, { "Content-Type": "text/plain" }, "not found");
  if (get && pathname === "/pdf/denied.pdf") return send(res, 403, { "Content-Type": "text/plain" }, "denied");
  if (get && pathname === "/pdf/html.pdf") {
    return send(res, 200, { "Content-Type": "text/html" }, "<html><body>session expired</body></html>");
  }
  if (get && /^\/(pdf|files)\/[a-z0-9_-]+\.(pdf|pptx|docx|xlsx|mp4)$/i.test(pathname)) {
    const name = pathname.split("/").pop();
    const ext = name.split(".").pop().toLowerCase();
    let body;
    let type;
    if (ext === "pdf") { body = pdf(name); type = "application/pdf"; }
    else if (ext === "mp4") {
      body = Buffer.alloc(32);
      body.writeUInt32BE(24, 0);
      body.write("ftypisom", 4, "ascii");
      type = "video/mp4";
    } else {
      body = Buffer.concat([Buffer.from("PK\x03\x04", "binary"), Buffer.from(" SuperK mock " + name + "\n", "utf8")]);
      type = ext === "pptx" ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        : ext === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    }
    return send(res, 200, { "Content-Type": type, "Content-Length": String(body.length) }, body);
  }
  return send(res, 404, { "Content-Type": "text/plain" }, "not found");
});

server.listen(PORT, "127.0.0.1", function () {
  console.log("SuperK mock portal: http://127.0.0.1:" + PORT + "/classrooms/" + CLASSROOM_ID + "/student");
});

function shutdown() { try { server.close(); } catch (e) { /* ignore */ } }
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

// G-07 / P-19 filename and safe-map edge cases.
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../../extension/lib/download-core.js");

test("legacy duplicate numbering stays deterministic and collision-safe", () => {
  const plan = core.planZipEntries([
    { topic: "8.    PPTs", display: "Unit 1", url: "https://x/1" },
    { topic: "8.    PPTs", display: "Unit 1", url: "https://x/2" },
    { topic: "6.    Assignments", display: "Assignment1", url: "https://x/3" },
    { topic: "6.    Assignments", display: "Unit 1 2", url: "https://x/4" },
    { topic: "8.    PPTs", display: "Unit 1", url: "https://x/5" }
  ]);
  assert.deepEqual(plan.map((x) => x.zipPath), [
    "8. PPTs/Unit 1.pdf",
    "8. PPTs/Unit 1 2.pdf",
    "6. Assignments/Assignment1.pdf",
    "6. Assignments/Unit 1 2.pdf",
    "8. PPTs/Unit 1 3.pdf"
  ]);
});

test("Windows reserved device names and trailing dots/spaces are neutralised", () => {
  for (const name of ["CON", "prn", "AUX.", "NUL ", "COM1", "lpt9", "CON.pdf"]) {
    const out = core.sanitize(name);
    assert.equal(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(out), false, name + " -> " + out);
    assert.equal(/[. ]$/.test(out), false);
  }
  assert.equal(core.sanitize("..."), "file");
  assert.equal(core.sanitize("   "), "file");
});

test("path separators, traversal and illegal characters are removed", () => {
  const plan = core.planZipEntries([
    { topic: "../../etc", display: "..\\..\\passwd", url: "u1" },
    { topic: "A/B", display: "x:y*z?w", url: "u2" }
  ]);
  for (const e of plan) {
    assert.equal(/[\\:*?"<>|]/.test(e.zipPath), false);
    const segments = e.zipPath.split("/");
    assert.equal(segments.length, 2);
    assert.equal(segments.includes(".."), false);
    assert.equal(segments.includes("."), false);
  }
});

test("__proto__, constructor and colliding names are safe Map/Set keys", () => {
  const items = [
    { topic: "__proto__", display: "constructor", url: "https://x/a" },
    { topic: "constructor", display: "__proto__", url: "https://x/b" },
    { topic: "toString", display: "hasOwnProperty", url: "https://x/c" }
  ];
  const plan = core.planZipEntries(items);
  assert.equal(plan.length, 3);
  assert.equal(new Set(plan.map((p) => p.zipPath)).size, 3);
  assert.ok(plan.every((p) => p.zipPath && p.zipTopic));
});

test("sanitize is deterministic and capped at 80 characters", () => {
  const long = "a".repeat(300) + ".pdf";
  assert.ok(core.sanitize(long).length <= 80);
  assert.equal(core.sanitize("  hello   world  "), "hello world");
  assert.equal(core.sanitize("#%&{}$!'@+=`~"), "file");
});

test("mixed file types preserve extension and a title extension is not doubled", () => {
  const plan = core.planZipEntries([
    { topic: "PPTs", display: "Unit 1.pptx", url: "https://x/a.pptx" },
    { topic: "PPTs", display: "Unit 1", url: "https://x/b.pptx" },
    { topic: "PPTs", display: "Same", url: "https://x/same.pdf" },
    { topic: "PPTs", display: "Same", url: "https://x/same.pptx" },
    { topic: "Docs", display: "Assignment", url: "https://x/a.docx" },
    { topic: "Docs", display: "Lesson Plan", url: "https://x/a.xlsx" },
    { topic: "Videos", display: "Intro", url: "https://x/intro.mp4" },
    { topic: "Notes", display: "Unit 1.2", url: "https://x/n.pdf" }
  ]);
  assert.deepEqual(plan.map((x) => x.zipPath), [
    "PPTs/Unit 1.pptx",
    "PPTs/Unit 1 2.pptx",
    "PPTs/Same.pdf",
    "PPTs/Same.pptx",
    "Docs/Assignment.docx",
    "Docs/Lesson Plan.xlsx",
    "Videos/Intro.mp4",
    "Notes/Unit 1.2.pdf"
  ]);
});

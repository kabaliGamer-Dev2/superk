// The live subject breadcrumb ends with a span[aria-current="page"], not a
// button. This was a real scanner regression caught in the v2.0.4 live audit.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const src = fs.readFileSync(path.join(__dirname, "..", "..", "extension", "injected.js"), "utf8");
const start = src.indexOf("function crumbCandidate()");
const end = src.indexOf("function fuzzy(");
if (start < 0 || end < 0 || start > end) throw new Error("crumbCandidate block missing");
const candidate = new Function("document", src.slice(start, end) + "\nreturn crumbCandidate();");

function fakeDocument(texts) {
  const nav = {
    querySelectorAll(selector) {
      assert.match(selector, /aria-current="page"/);
      return texts.map((text) => ({ textContent: text }));
    }
  };
  return { querySelector(selector) { return selector === 'nav[aria-label="Breadcrumb"]' ? nav : null; } };
}

test("live breadcrumb span is detected; root Subjects returns null", () => {
  assert.equal(candidate(fakeDocument(["Subjects"])), null);
  assert.equal(candidate(fakeDocument(["Subjects", "4A20_PPFD"])), "4A20_PPFD");
  assert.equal(candidate(fakeDocument([" Subjects ", "\n  03019103 Discrete Mathematics  "])), "03019103 Discrete Mathematics");
});

test("missing breadcrumb returns null instead of crashing", () => {
  assert.equal(candidate({ querySelector() { return null; } }), null);
});

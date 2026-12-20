// Failure records must become useful, specific messages — not just "failed".
const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../../extension/lib/download-core.js");

test("ZIP fetch HTTP statuses are shown as the status and what it means", () => {
  assert.equal(core.failureReasonText({ httpStatus: 403, error: "HTTP 403" }), "HTTP 403 — access denied");
  assert.equal(core.failureReasonText({ error: "HTTP 403" }), "HTTP 403 — access denied");
  assert.equal(core.failureReasonText({ status: 404 }), "HTTP 404 — file not found");
  assert.equal(core.failureReasonText({ httpStatus: 401 }), "HTTP 401 — sign-in required");
  assert.equal(core.failureReasonText({ status: 503 }), "HTTP 503 — server error");
  assert.equal(core.failureReasonText({ status: 418 }), "HTTP 418 — request failed");
});

test("Chrome native download codes are mapped to the same useful wording", () => {
  assert.equal(core.failureReasonText({ error: "SERVER_FORBIDDEN" }), "HTTP 403 — access denied");
  assert.equal(core.failureReasonText({ error: "SERVER_UNAUTHORIZED" }), "HTTP 401 — sign-in required");
  assert.equal(core.failureReasonText({ error: "NETWORK_FAILED" }), "File was not fetched properly");
  assert.equal(core.failureReasonText({ error: "NETWORK_TIMEOUT" }), "File was not fetched properly");
  assert.equal(core.failureReasonText({ error: "SERVER_BAD_CONTENT" }), "File was not fetched properly");
  assert.equal(core.failureReasonText({ error: "FILE_NO_SPACE" }), "Not enough disk space");
  assert.equal(core.failureReasonText({ error: "FILE_NAME_TOO_LONG" }), "Filename is too long for Chrome");
});

test("fetch/validation errors with no HTTP code get the plain fetched-properly message", () => {
  for (const error of [
    "Failed to fetch",
    "NetworkError when attempting to fetch resource.",
    "Response was not the expected file (empty, HTML or corrupt body)",
    "download timed out",
    "",
    "interrupted"
  ]) {
    assert.equal(core.failureReasonText({ error }), "File was not fetched properly", error || "(empty)");
  }
  assert.equal(core.failureReasonText(null), "File was not fetched properly");
});

test("an unknown specific error is preserved instead of being hidden", () => {
  assert.equal(core.failureReasonText({ error: "Unexpected token in server reply" }), "Unexpected token in server reply");
});

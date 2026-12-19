const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./tests/e2e",
  timeout: 90000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  webServer: {
    command: "node tests/mock-portal/server.js",
    url: "http://127.0.0.1:8765/health",
    reuseExistingServer: true,
    timeout: 30000
  },
  use: { trace: "retain-on-failure" }
});

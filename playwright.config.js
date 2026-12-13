import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:4187";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.js",
  workers: 1,
  retries: 0,
  use: { baseURL, trace: "retain-on-failure" },
  webServer: {
    command: "node lab/server.js",
    env: { PORT: "4187" },
    url: baseURL,
    reuseExistingServer: false,
  },
});

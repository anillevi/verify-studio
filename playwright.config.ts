import { defineConfig } from "@playwright/test";

/**
 * E2E smoke tests. Uses the locally installed Google Chrome (channel "chrome")
 * so no browser download is required. Start the app with `npm run dev` first,
 * or let Playwright start it (reuseExistingServer).
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:10100",
    channel: process.env.PW_CHANNEL ?? "chrome",
    headless: true,
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:10100",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});

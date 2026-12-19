import { defineConfig } from "@playwright/test";

/**
 * E2E smoke tests. Uses the locally installed Google Chrome (channel "chrome")
 * so no browser download is required. Start the app with `npm run dev` first,
 * or let Playwright start it (reuseExistingServer).
 */
export default defineConfig({
  testDir: "e2e",
  // The live-tenant suite has its own config (playwright.live.config.ts).
  testIgnore: ["live/**"],
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:10100",
    channel: process.env.PW_CHANNEL ?? "chrome",
    headless: true,
    screenshot: "only-on-failure",
  },
  // security, safe-mode-ui and learning share server-side state (Safe Mode
  // unlocks, the practice tenant), so they run one after another. Smoke tests
  // are read-only and run in parallel with them.
  projects: [
    { name: "security", testMatch: /security\.spec\.ts/ },
    { name: "safe-mode-ui", testMatch: /safe-mode-ui\.spec\.ts/, dependencies: ["security"] },
    { name: "learning", testMatch: /learning\.spec\.ts/, dependencies: ["safe-mode-ui"] },
    { name: "learning-attrfn", testMatch: /learning-attrfn\.spec\.ts/, dependencies: ["learning"] },
    { name: "learning-themes", testMatch: /learning-themes\.spec\.ts/, dependencies: ["learning-attrfn"] },
    { name: "learning-modern-auth", testMatch: /learning-modern-auth\.spec\.ts/, dependencies: ["learning-themes"] },
    { name: "learning-agents", testMatch: /learning-agents\.spec\.ts/, dependencies: ["learning-modern-auth"] },
    { name: "learning-policies", testMatch: /learning-policies\.spec\.ts/, dependencies: ["learning-agents"] },
    { name: "learning-idsources", testMatch: /learning-idsources\.spec\.ts/, dependencies: ["learning-policies"] },
    { name: "learning-lifecycle", testMatch: /learning-lifecycle\.spec\.ts/, dependencies: ["learning-idsources"] },
    { name: "learning-privacy", testMatch: /learning-privacy\.spec\.ts/, dependencies: ["learning-lifecycle"] },
    { name: "learning-events", testMatch: /learning-events\.spec\.ts/, dependencies: ["learning-privacy"] },
    { name: "learning-live", testMatch: /learning-live\.spec\.ts/, dependencies: ["learning-events"] },
    { name: "posture-governance", testMatch: /posture-governance\.spec\.ts/, dependencies: ["learning-live"] },
    { name: "smoke", testMatch: /(smoke|a11y)\.spec\.ts/ },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:10100",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});

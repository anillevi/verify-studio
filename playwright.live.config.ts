import { defineConfig } from "@playwright/test";

/**
 * Live-tenant suite (`npm run test:live`). Runs the API-level specs in e2e/live against a
 * saved tenant (VS_LIVE_TENANT) and writes one HTML report with every Verify call.
 *
 * It starts its own Verify Studio on port 10101 with the call log on
 * (VERIFY_STUDIO_CALL_LOG=1), so your normal dev server on 10100 is untouched and never
 * records anything. Point VS_LIVE_BASE_URL elsewhere only if that server also has the
 * call log on.
 */
const base = process.env.VS_LIVE_BASE_URL ?? "http://127.0.0.1:10101";
const port = new URL(base).port || "10101";

export default defineConfig({
  testDir: "e2e/live",
  timeout: 180_000,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  reporter: [["list"], ["./e2e/live/html-reporter.ts"], ["html", { outputFolder: "live-report/playwright", open: "never" }]],
  use: { baseURL: base },
  projects: [
    { name: "live-read", testMatch: /read\.spec\.ts/ },
    { name: "live-write", testMatch: /write(-labs)?\.spec\.ts/, dependencies: ["live-read"] },
  ],
  webServer: {
    command: `VERIFY_STUDIO_CALL_LOG=1 VS_NEXT_DIST_DIR=.next-live npx next dev --turbopack -H 127.0.0.1 -p ${port}`,
    url: base,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});

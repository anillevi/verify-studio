import { expect, test } from "@playwright/test";

/**
 * Posture feeds from the Phase 7 modules: a scenario's problem shows in the Posture Auditor's
 * Identity & governance pillar, linking to the module that teaches the fix.
 * Runs after learning-events: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

test("posture: privacy scenario raises governance findings that link to /privacy", async ({ page, request }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("verify-studio:demo-mode", "true");
    } catch {
      /* sandboxed frames */
    }
  });
  const res = await request.post("/api/sandbox", { data: { scenarioId: "marketing-consent-bypass" }, headers: { Origin: "http://127.0.0.1:10100" } });
  expect(res.ok()).toBe(true);
  await page.goto("/posture");
  await expect(page.getByTestId("pillar-governance")).not.toHaveText("100");
  const finding = page.locator('[data-testid^="finding-PRIV-RULE-SHADOWED:"]').first();
  await expect(finding).toContainText("Privacy Policy");
  await finding.getByRole("button").click();
  await expect(finding.getByTestId("finding-console-path")).toContainText("Data privacy & consent");
  await finding.getByTestId("finding-studio-link").click();
  await expect(page).toHaveURL(/\/privacy$/);
});

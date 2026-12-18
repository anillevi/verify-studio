import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Accessibility: no serious or critical axe violations (WCAG 2.1 A/AA) on
 * modules that have been through the Module Upgrade Checklist.
 */
const UPGRADED = ["/", "/learn", "/wizard", "/xray", "/directory", "/mfa-rescue", "/har", "/posture", "/sync", "/flows", "/attribute-functions", "/themes", "/passkey", "/mcp", "/policies", "/identity-sources", "/lifecycle", "/privacy", "/events"];

for (const href of UPGRADED) {
  test(`a11y ${href}`, async ({ page }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem("verify-studio:demo-mode", "true");
      } catch {
        /* sandboxed frames */
      }
    });
    await page.goto(href);
    await page.getByRole("main").waitFor();
    await page.waitForLoadState("networkidle").catch(() => {});
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    const summary = bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× ${v.nodes[0]?.target.join(" ")} — ${v.help}`);
    expect(summary, summary.join("\n")).toEqual([]);
  });
}

test("a11y /flows with a flow open (graph, findings, editor)", async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("verify-studio:demo-mode", "true");
    } catch {
      /* sandboxed frames */
    }
  });
  await page.goto("/flows");
  await page.getByTestId("flow-open-partner_login").click();
  await page.getByTestId("flow-graph").waitFor();
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const summary = bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× ${v.nodes[0]?.target.join(" ")} — ${v.help}`);
  expect(summary, summary.join("\n")).toEqual([]);
});

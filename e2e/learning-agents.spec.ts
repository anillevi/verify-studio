import { expect, test, type Page } from "@playwright/test";

/**
 * "Securing AI agents" path (Phase 6.2) played through the real UI on the practice tenant.
 * Runs after learning-modern-auth: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=ai-agents";
const AGENT = "Support Copilot (MCP)";

async function openItem(page: Page, itemId: string) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("verify-studio:demo-mode", "true");
    } catch {
      /* sandboxed frames */
    }
  });
  await page.goto(`/learn${PATH}`);
  await page.getByTestId(`learning-nav-${itemId}`).click();
  await page.getByTestId("learning-start").click();
  await expect(page.getByTestId("learning-check")).toBeEnabled();
}

async function expectCheck(page: Page, itemId: string, passed: boolean) {
  await page.goto(`/learn${PATH}`);
  await page.getByTestId(`learning-nav-${itemId}`).click();
  await page.getByTestId("learning-check").click();
  if (passed) await expect(page.getByTestId("learning-passed")).toBeVisible();
  else await expect(page.getByTestId("learning-passed")).toHaveCount(0);
}

async function runTool(page: Page, tool: string, args: Record<string, unknown>) {
  await page.locator(`[data-tool="${tool}"]`).click();
  await page.getByTestId("mcp-args").fill(JSON.stringify(args));
  await page.getByTestId("mcp-run").click();
  await expect(page.getByTestId("mcp-response")).toContainText('"jsonrpc"');
}

test("MCP page: tools list, a refused call is audited", async ({ page }) => {
  await openItem(page, "lab-agent-client");
  await page.goto("/mcp");
  await expect(page.getByTestId("mcp-tools").locator("[data-tool]")).toHaveCount(7);
  await runTool(page, "verify_list_attributes", { tenantId: "__demo__" });
  await expect(page.getByTestId("mcp-response")).toContainText('"isError": false');
  await runTool(page, "verify_list_attributes", { tenantId: "not-enabled-tenant" });
  await expect(page.getByTestId("mcp-response")).toContainText("VS_MCP_TENANT_NOT_ENABLED");
  await expect(page.getByTestId("mcp-audit").locator('[data-code="VS_MCP_TENANT_NOT_ENABLED"]').first()).toBeVisible();
  await runTool(page, "verify_list_attributes", { tenantId: "__demo__", extra: 1 });
  await expect(page.getByTestId("mcp-response")).toContainText("Unknown argument 'extra'");
});

test("AI agents lab: an over-fix fails, the right fix passes", async ({ page }) => {
  await openItem(page, "lab-agent-client");
  await page.goto("/");
  const panel = page.getByTestId("api-clients-panel");
  await panel.getByRole("button", { name: `Edit entitlements of ${AGENT}` }).click();
  await panel.getByTestId("edit-entitlements-input").fill("readAttributes");
  await panel.getByTestId("edit-ip-allow-input").fill("127.0.0.1/32");
  await panel.getByTestId("edit-entitlements-save").click();
  await expect(panel.locator(`[data-api-client="${AGENT}"]`)).toContainText("IP allow: 1");
  await expectCheck(page, "lab-agent-client", false);

  await page.goto("/");
  await panel.getByRole("button", { name: `Edit entitlements of ${AGENT}` }).click();
  await panel.getByTestId("edit-entitlements-input").fill("readAttributes, readReports");
  await panel.getByTestId("edit-entitlements-save").click();
  await expect(panel.locator(`[data-api-client="${AGENT}"]`)).toContainText("readReports");

  await page.goto("/mcp");
  await runTool(page, "verify_query_audit_events", { tenantId: "not-enabled-tenant" });
  await expectCheck(page, "lab-agent-client", true);
});

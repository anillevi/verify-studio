import { expect, test, type Page } from "@playwright/test";

/**
 * "Access policies" path (Phase 7) played through the real UI on the practice tenant.
 * Runs after learning-agents: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=access-policies";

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

async function pick(page: Page, preset: string) {
  await page.getByTestId(`ps-preset-${preset}`).click();
  return page.getByTestId("ps-decision");
}

test("simulator: first match decides, the trace shows why", async ({ page }) => {
  await openItem(page, "m-policy-simulator");
  await page.goto("/policies");
  await page.getByTestId("ps-policy").selectOption({ label: "Allow access from desktops and compliant mobile devices; block otherwise (IBM preset)" });
  await expect(await pick(page, "phone")).toHaveText("Block");
  await expect(page.locator('[data-rule="deny_otherwise"]')).toHaveAttribute("data-status", "matched");
  await page.getByTestId("ps-mdm").uncheck();
  await expect(page.getByTestId("ps-decision")).toHaveText("MFA (policy skipped)");
});

test("lab: an over-fix fails, the right fix passes", async ({ page }) => {
  await openItem(page, "lab-policy-order");
  await page.goto("/policies");
  await expect(page.getByTestId("ps-policy")).toHaveValue("pol-workforce");
  await expect(await pick(page, "admin")).toHaveText("Allow");
  await expect(page.locator('[data-rule="allow_employees"]')).toHaveAttribute("data-status", "matched");

  // Over-fix: only reorder; contractors in the office are still blocked.
  await page.getByRole("button", { name: "Move mfa_admins up" }).click();
  await expect(page.getByTestId("ps-decision")).toHaveText("MFA always");
  await page.getByTestId("ps-save").click();
  await expect(page.getByTestId("ps-msg")).toContainText("Saved");
  await expectCheck(page, "lab-policy-order", false);

  await page.goto("/policies");
  await page.getByRole("button", { name: "Move allow_employees down" }).click();
  await page.getByLabel("IP operator in block_contractors_offsite").selectOption("NOMATCH");
  await expect(await pick(page, "contractor-office")).toHaveText("MFA per session");
  await expect(await pick(page, "contractor-away")).toHaveText("Block");
  await expect(await pick(page, "employee")).toHaveText("Allow");
  await page.getByTestId("ps-save").click();
  await expect(page.getByTestId("ps-msg")).toContainText("Saved");
  await expectCheck(page, "lab-policy-order", true);
});

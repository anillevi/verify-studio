import { expect, test, type Page } from "@playwright/test";

/**
 * "Lifecycle" path (Phase 7.3) played through the real UI on the practice tenant.
 * Runs after learning-idsources: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=lifecycle";
const CRM = "app-salesforce";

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

test("map: no app provisions, so leavers keep accounts everywhere", async ({ page }) => {
  await openItem(page, "m-leaver-map");
  await page.goto("/lifecycle");
  const outcomes = page.getByTestId("lc-outcomes").locator("[data-outcome]");
  await expect(outcomes.first()).toBeVisible();
  await expect(page.getByTestId("lc-outcomes").locator('[data-outcome="kept"]')).toHaveCount(await outcomes.count());
  await page.getByTestId("lc-event-user-disabled").check();
  await expect(page.getByTestId("lc-findings")).toContainText("No findings");
});

test("lab: deprovision, adopt, sync, and stop the review approving by default", async ({ page }) => {
  await openItem(page, "lab-leaver-keeps-access");
  await page.goto("/lifecycle");
  const card = page.getByTestId(`lc-app-${CRM}`);
  await expect(page.locator('[data-finding="LC-DEPROV-OFF"]')).toBeVisible();
  await expect(page.locator('[data-finding="CERT-APPROVE-ALL"]')).toBeVisible();
  await expect(page.locator(`[data-app="${CRM}"]`)).toHaveAttribute("data-outcome", "kept");
  await expectCheck(page, "lab-leaver-keeps-access", false);

  await page.goto("/lifecycle");
  await card.getByRole("button", { name: "Enable deprovisioning" }).click();
  await expect(card.getByTestId("lc-deprov")).toHaveText("enabled");
  await card.getByRole("button", { name: "Set adoption rule" }).click();
  await expect(card.getByTestId("lc-adoption")).toContainText("attr-email = Email");
  await card.getByTestId("lc-sync").click();
  await expect(page.getByTestId("lc-msg")).toContainText("Account sync finished");
  await expect(card.locator('[data-account="david.park@partner-vendor.io"]')).toHaveAttribute("data-status", "SUSPENDED");
  await expect(card.locator('[data-account="marcus.chen@acme-corp.com"]')).toHaveAttribute("data-status", "ACTIVE");
  await page.getByTestId("lc-end-action").selectOption("doNothing");
  await expect(page.getByTestId("lc-msg")).toContainText("Saved");
  await expect(page.locator('[data-finding="CERT-APPROVE-ALL"]')).toHaveCount(0);
  await expectCheck(page, "lab-leaver-keeps-access", true);
});

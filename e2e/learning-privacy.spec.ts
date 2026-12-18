import { expect, test, type Page } from "@playwright/test";

/**
 * "Privacy" path (Phase 7.4) played through the real UI on the practice tenant.
 * Runs after learning-lifecycle: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=privacy";
const EU = "rule-eu-marketing";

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

test("mission: trace marketing and shipping approvals", async ({ page }) => {
  await openItem(page, "m-dua-trace");
  await page.goto("/privacy");
  const result = page.getByTestId("priv-sim-result");
  await page.getByTestId("priv-sim-purpose").selectOption("marketing");
  await expect(result).toHaveAttribute("data-outcome", "consent-required");
  await expect(result).toHaveAttribute("data-rule", EU);
  await page.getByTestId("priv-sim-consent").selectOption("3");
  await expect(result).toHaveAttribute("data-outcome", "approved");
  await page.getByTestId("priv-sim-consent").selectOption("4");
  await expect(result).toHaveAttribute("data-outcome", "denied");
  await page.getByTestId("priv-sim-purpose").selectOption("shipping");
  await page.getByTestId("priv-sim-consent").selectOption("none");
  await expect(result).toHaveAttribute("data-outcome", "approved");
  await expect(page.getByTestId("priv-findings")).toContainText("No findings");
});

test("lab: reorder the policy and make the EU rule ask", async ({ page }) => {
  await openItem(page, "lab-marketing-consent");
  await page.goto("/privacy");
  await expect(page.locator('[data-finding="PRIV-RULE-SHADOWED"]')).toBeVisible();
  await expect(page.locator('[data-finding="PRIV-ALLOW-IGNORES-CONSENT"]')).toBeVisible();
  await page.getByTestId("priv-sim-purpose").selectOption("marketing");
  await expect(page.getByTestId("priv-sim-result")).toHaveAttribute("data-outcome", "approved");
  await expectCheck(page, "lab-marketing-consent", false);

  await page.goto("/privacy");
  await page.getByRole("button", { name: "Move General notice down" }).click();
  await page.getByRole("button", { name: "Move General notice down" }).click();
  await page.getByTestId("priv-save-order").click();
  await expect(page.getByTestId("priv-msg")).toContainText("Saved the policy order");
  await expect(page.locator('[data-finding="PRIV-RULE-SHADOWED"]')).toHaveCount(0);
  await page.getByTestId(`priv-dec-${EU}`).selectOption("ASSENT_EXPLICIT");
  await expect(page.locator('[data-finding="PRIV-ALLOW-IGNORES-CONSENT"]')).toHaveCount(0);
  await page.getByTestId(`priv-default-${EU}`).click();
  await expect(page.locator('[data-finding="PRIV-PRECHECKED"]')).toHaveCount(0);
  await page.getByTestId("priv-sim-purpose").selectOption("marketing");
  await expect(page.getByTestId("priv-sim-result")).toHaveAttribute("data-outcome", "consent-required");
  await expectCheck(page, "lab-marketing-consent", true);
});

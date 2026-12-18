import { expect, test, type Page } from "@playwright/test";

/**
 * Modern-auth path (Phase 6.1) played through the real UI on the practice tenant.
 * Runs after learning-themes: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=modern-auth";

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

async function openPayments(page: Page) {
  await page.goto("/passkey");
  await expect(page.getByTestId("pr-features").locator("[data-feature]")).toHaveCount(10);
  await page.getByTestId("pr-app").selectOption("demo-app-payments");
  await expect(page.getByTestId("pr-checklist")).toBeVisible();
}

test("readiness compares both endpoints and explains RAR", async ({ page }) => {
  await openItem(page, "lab-fapi-payments");
  await page.goto("/passkey");
  const dpop = page.getByTestId("pr-features").locator('[data-feature="dpop"]');
  await expect(dpop.locator("td").nth(1)).toContainText("Yes");
  await expect(dpop.locator("td").nth(2)).toContainText("No");
  await page.getByTestId("mx-rar").locator("summary").click();
  await expect(page.getByTestId("mx-rar-status")).toContainText("doesn't advertise RAR");
});

test("FAPI lab: a partial fix doesn't pass, the full fix does", async ({ page }) => {
  await openItem(page, "lab-fapi-payments");
  await openPayments(page);
  await expect(page.locator('[data-check="no-ropc"]')).toHaveAttribute("data-status", "fail");
  await page.locator('[data-fix="no-implicit"]').check();
  await page.locator('[data-fix="no-ropc"]').check();
  await page.getByTestId("pr-apply").click();
  await expect(page.getByTestId("pr-msg")).toContainText("Applied 2 changes");
  await expect(page.locator('[data-check="no-ropc"]')).toHaveAttribute("data-status", "pass");
  await expectCheck(page, "lab-fapi-payments", false);

  await openPayments(page);
  await page.getByRole("button", { name: "Select all fixes" }).click();
  await page.getByTestId("pr-apply").click();
  await expect(page.getByTestId("pr-msg")).toContainText("Applied 6 changes");
  await expect(page.getByTestId("pr-checklist").locator('[data-status="fail"]')).toHaveCount(0);
  await expectCheck(page, "lab-fapi-payments", true);
});

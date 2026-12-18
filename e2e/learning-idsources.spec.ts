import { expect, test, type Page } from "@playwright/test";

/**
 * "Identity sources" path (Phase 7.2) played through the real UI on the practice tenant.
 * Runs after learning-policies: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=identity-sources";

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

const userPage = (page: Page) => page.getByTestId("ids-preview-user");
const adminPage = (page: Page) => page.getByTestId("ids-preview-admin");

test("map: previews per audience, no secret values on the page", async ({ page }) => {
  await openItem(page, "m-signin-map");
  await page.goto("/identity-sources");
  await expect(userPage(page).locator("[data-option]")).toHaveCount(2);
  await expect(userPage(page)).toContainText("Acme Entra ID");
  await expect(adminPage(page)).toContainText("Cloud Directory");
  await expect(page.getByTestId("ids-findings")).toContainText("No findings");
  await expect(page.getByTestId("ids-table")).toContainText("masked");
});

test("lab: hide public GitHub, keep it enabled, give admins a fallback", async ({ page }) => {
  await openItem(page, "lab-idp-public-signup");
  await page.goto("/identity-sources");
  await expect(userPage(page)).toContainText("GitHub");
  await expect(adminPage(page)).not.toContainText("Cloud Directory");
  await expect(page.locator('[data-finding="IDS-SOCIAL-JIT"]')).toBeVisible();
  await expect(page.locator('[data-finding="IDS-SECRET-READABLE"]')).toBeVisible();
  await expect(page.locator("body")).not.toContainText("practice-not-a-real-secret");
  await expectCheck(page, "lab-idp-public-signup", false);

  await page.goto("/identity-sources");
  await page.getByLabel("Show to users: GitHub").click();
  await expect(page.getByTestId("ids-msg")).toContainText("Saved GitHub");
  await expect(userPage(page)).not.toContainText("GitHub");
  await page.getByLabel("Show to administrators: Cloud Directory").click();
  await expect(adminPage(page)).toContainText("Cloud Directory");
  await expectCheck(page, "lab-idp-public-signup", true);
});

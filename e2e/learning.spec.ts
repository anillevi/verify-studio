import { expect, test, type Page } from "@playwright/test";

/**
 * Admin 101 played end to end through the real UI on the practice tenant.
 * Each test starts its item (which resets the practice tenant), does the work
 * in the actual module, then runs the server-side auto-check.
 */

test.describe.configure({ mode: "serial" });

async function openItem(page: Page, itemId: string) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("verify-studio:demo-mode", "true");
    } catch {
      /* sandboxed frames */
    }
  });
  await page.goto(`/learn${pathQuery(itemId)}`);
  await page.getByTestId(`learning-nav-${itemId}`).click();
  await page.getByTestId("learning-start").click();
  await expect(page.getByTestId("learning-check")).toBeEnabled();
}

const GOVERNANCE_ITEMS = ["lab-missing-entitlement", "m-least-privilege-client", "quiz-api-clients"];
function pathQuery(itemId: string) {
  return GOVERNANCE_ITEMS.includes(itemId) ? "?path=governance-security" : "";
}

async function expectCheck(page: Page, itemId: string, passed: boolean) {
  await page.goto(`/learn${pathQuery(itemId)}`);
  await page.getByTestId(`learning-nav-${itemId}`).click();
  await page.getByTestId("learning-check").click();
  if (passed) await expect(page.getByTestId("learning-passed")).toBeVisible();
  else await expect(page.locator('[data-passed="false"]').first()).toBeVisible();
}

async function verifyCaller(page: Page, name: string) {
  await page.goto("/mfa-rescue");
  await page.getByRole("button", { name: new RegExp(name) }).first().click();
  // Wait for the caller's profile and authenticators to load before ticking the identity checks.
  await expect(page.getByText(`Verify caller identity — ${name}`)).toBeVisible();
  await expect(page.getByText(/Enrolled MFA authenticators \(\d+\)/)).toBeVisible();
  const boxes = page.locator('input[type="checkbox"]');
  await expect(boxes).toHaveCount(3);
  for (const cb of await boxes.all()) await cb.check();
}

test("mission: first OIDC app via the App Wizard", async ({ page }) => {
  await openItem(page, "m-first-oidc-app");
  await page.getByTestId("learning-check").click();
  await expect(page.locator('[data-check-id="app-created"][data-passed="false"]')).toBeVisible();

  await page.goto("/wizard");
  await page.getByRole("button", { name: "Continue to Sign-On Config" }).click();
  await page.getByRole("button", { name: /Continue to Claims/ }).click();
  await page.getByRole("button", { name: "Review & Provision", exact: true }).click();
  await page.getByRole("button", { name: "Create on practice tenant" }).click();
  await expect(page.getByText(/client ?id/i).first()).toBeVisible();

  await expectCheck(page, "m-first-oidc-app", true);
});

test("mission: look a user up in the Directory", async ({ page }) => {
  await openItem(page, "m-explore-directory");
  await page.goto("/directory");
  await page.getByText("Priya Nair").first().click();
  await expect(page.getByText("priya.nair@acme-corp.com").first()).toBeVisible();
  await expectCheck(page, "m-explore-directory", true);
});

test("lab: locked-out user is unlocked in MFA Rescue", async ({ page }) => {
  await openItem(page, "lab-locked-out");
  await expectCheck(page, "lab-locked-out", false);
  await verifyCaller(page, "Marcus Chen");
  await page.getByRole("button", { name: "Unlock account" }).click();
  await expect(page.getByText("Account unlocked").first()).toBeVisible();
  await expectCheck(page, "lab-locked-out", true);
});

test("lab: lost device — only the lost TOTP is removed", async ({ page }) => {
  await openItem(page, "lab-lost-device");
  await verifyCaller(page, "Marcus Chen");
  const row = page.locator("div", { hasText: /^Lost iPhone 15 Pro/ }).filter({ has: page.getByRole("button", { name: "Reset factor" }) }).last();
  await row.getByRole("button", { name: "Reset factor" }).click();
  await expect(page.getByText("Lost iPhone 15 Pro")).toHaveCount(0);
  await expectCheck(page, "lab-lost-device", true);
});

test("lab: legacy ROPC app is removed from the hub", async ({ page }) => {
  await openItem(page, "lab-ropc-app");
  await page.goto("/");
  await page.getByRole("button", { name: "Delete Legacy Mobile ROPC Client" }).click();
  await page.getByRole("button", { name: "Delete application" }).click();
  await expect(page.getByRole("button", { name: "Delete Legacy Mobile ROPC Client" })).toHaveCount(0);
  await expectCheck(page, "lab-ropc-app", true);
});

test("quiz: missed concept lands in the review queue", async ({ page }) => {
  await page.goto("/learn");
  await page.evaluate(() => localStorage.removeItem("verify-studio:learning-progress"));
  await page.reload();
  await page.getByTestId("learning-nav-quiz-admin-101").click();
  const answers: Record<string, string> = { "q-spa-secret": "a", "q-redirect": "a", "q-lockout": "b", "q-stolen": "a", "q-safe-mode": "b" };
  for (const [q, a] of Object.entries(answers)) await page.locator(`input[name="${q}"][value="${a}"]`).check();
  await page.getByTestId("quiz-submit").click();
  await expect(page.getByTestId("quiz-result")).toContainText("4/5");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("verify-studio:learning-progress") ?? "{}"));
  expect(stored.reviews.pkce.intervalDays).toBe(1);
  expect(stored.reviews.pkce.repetitions).toBe(0);
  expect(stored.items["quiz-admin-101"].status).toBe("completed");
});

async function radixTab(page: Page, name: RegExp | string) {
  await page.getByRole("tab", { name }).click();
}

test("lab: 403 — add the missing entitlement to the helpdesk bot", async ({ page }) => {
  await openItem(page, "lab-missing-entitlement");
  await page.goto("/");
  const panel = page.getByTestId("api-clients-panel");
  await radixTab(page, "Why 403?");
  await panel.getByTestId("gap-client").selectOption({ label: "Helpdesk Unlock Bot" });
  await expect(panel.locator('[data-gap-endpoint="scimUserPatch"][data-ok="false"]')).toContainText("403");

  await radixTab(page, /Inventory/);
  await panel.getByRole("button", { name: "Edit entitlements of Helpdesk Unlock Bot" }).click();
  await panel.getByTestId("edit-entitlements-input").fill("readUsers, updateAnyUser");
  await panel.getByTestId("edit-entitlements-save").click();
  await expect(panel.locator('[data-api-client="Helpdesk Unlock Bot"]')).toContainText("updateAnyUser");

  await radixTab(page, "Why 403?");
  await panel.getByTestId("gap-client").selectOption({ label: "Helpdesk Unlock Bot" });
  await expect(panel.locator('[data-gap-endpoint="scimUserPatch"]')).toHaveAttribute("data-ok", "true");
  await expectCheck(page, "lab-missing-entitlement", true);
});

test("mission: least-privilege API client via the builder", async ({ page }) => {
  await openItem(page, "m-least-privilege-client");
  await page.goto("/");
  const panel = page.getByTestId("api-clients-panel");
  await radixTab(page, "Least-privilege builder");
  await panel.getByTestId("lp-name").fill("Reporting Reader");
  await panel.getByTestId("lp-task-directory-read").check();
  await expect(panel.getByTestId("lp-entitlements")).toContainText("readUserGroups");
  await panel.getByTestId("lp-ips").fill("203.0.113.0/24");
  await panel.getByTestId("lp-create").click();
  await expect(panel.getByTestId("api-client-created")).toContainText("Client secret");
  await expectCheck(page, "m-least-privilege-client", true);
});

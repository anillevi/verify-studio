import { expect, test, type Page } from "@playwright/test";

/**
 * "Events" path (Phase 7.5) played through the real UI on the practice tenant.
 * Runs after learning-privacy: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=events";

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

test("mission: default types, then the API call with a type filter", async ({ page }) => {
  await openItem(page, "m-event-types");
  await page.goto("/events");
  await expect(page.getByTestId("ev-call")).toContainText("GET /v1.0/events?");
  await expect(page.getByTestId("ev-call")).not.toContainText("event_type");
  await page.getByTestId("ev-type-sso").check();
  await expect(page.getByTestId("ev-call")).toContainText('event_type="sso"');
  await expect(page.getByTestId("ev-list").locator("[data-type]").first()).toHaveAttribute("data-type", "sso");
  await expect(page.getByTestId("ev-lab")).toHaveCount(0);
});

test("lab: filter management events and name who revoked access", async ({ page }) => {
  await openItem(page, "lab-who-removed-access");
  await expectCheck(page, "lab-who-removed-access", false);
  await page.goto("/events");
  await page.getByTestId("ev-hours").selectOption("48");
  await page.getByTestId("ev-failures").check();
  await expect(page.getByTestId("ev-list")).toContainText("marcus.chen@acme-corp.com was sent to Salesforce CRM");
  await page.getByTestId("ev-failures").uncheck();
  await page.getByTestId("ev-type-management").check();
  await page.getByTestId("ev-resource").selectOption("entitlement");
  await expect(page.getByTestId("ev-call")).toContainText('resource="entitlement"');
  const revoke = page.locator('[data-event="evt-lab-revoke"]');
  await expect(revoke).toContainText('An API client (hr-sync-job) revoked entitlement "marcus.chen@acme-corp.com"');
  await revoke.getByRole("button", { name: "What this means" }).click();
  await expect(revoke.getByTestId("ev-actor")).toContainText("api");
  await page.getByTestId("ev-ans-actor").selectOption("api-hr-sync");
  await page.getByTestId("ev-ans-change").selectOption("entitlement-revoked");
  await page.getByTestId("ev-ans-save").click();
  await expect(page.getByTestId("ev-ans-msg")).toContainText("Answer recorded");
  await expectCheck(page, "lab-who-removed-access", true);
});

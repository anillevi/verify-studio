import { expect, test } from "@playwright/test";

/**
 * UI flow for server-authoritative Safe Mode on a live tenant:
 * shows Read-only by default → unlock dialog requires a reason → re-lock.
 * Does NOT perform any write against the tenant.
 */
test("Safe Mode unlock dialog and re-lock", async ({ page, request }) => {
  const tenants = (await (await request.get("/api/tenants")).json()).tenants as { id: string; environment: string }[];
  const tenant = tenants.find((t) => t.environment !== "Prod");
  test.skip(!tenant, "Needs a non-Prod live tenant");

  await page.addInitScript((id) => {
    localStorage.setItem("verify-studio:demo-mode", "false");
    localStorage.setItem("verify-studio:active-tenant-id", id);
  }, tenant!.id);
  await page.goto("/");

  const label = page.getByTestId("safe-mode-label");
  await expect(label).toHaveText("Read-only");

  // Open the unlock dialog from the top-bar toggle.
  await label.click();
  const dialog = page.getByTestId("safe-mode-unlock-dialog");
  await expect(dialog).toBeVisible();
  const submit = dialog.getByRole("button", { name: /Unlock for/ });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel(/Reason/).fill("E2E test — no writes");
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(label).toContainText("Write OK");

  const status = await (await request.get(`/api/safe-mode?tenantId=${tenant!.id}`)).json();
  expect(status.readOnly).toBe(false);
  expect(status.unlock.reason).toBe("E2E test — no writes");

  // Re-lock immediately.
  await label.click();
  await expect(label).toHaveText("Read-only");
  const after = await (await request.get(`/api/safe-mode?tenantId=${tenant!.id}`)).json();
  expect(after.readOnly).toBe(true);
});

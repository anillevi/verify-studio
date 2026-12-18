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

test("Safe Mode: turn off read-only until locked again", async ({ page, request }) => {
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
  await label.click();
  const dialog = page.getByTestId("safe-mode-unlock-dialog");
  await dialog.getByLabel(/Unlock for/).selectOption("always");
  await expect(dialog.getByTestId("safe-mode-always-warning")).toBeVisible();
  await dialog.getByLabel(/Reason/).fill("E2E standing unlock — no writes");
  await dialog.getByRole("button", { name: "Turn off read-only" }).click();

  // From the click on, always re-lock, even if an assertion fails.
  try {
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(label).toHaveText("Write OK · until locked");
    const status = await (await request.get(`/api/safe-mode?tenantId=${tenant!.id}`)).json();
    expect(status.readOnly).toBe(false);
    expect(status.unlock.persistent).toBe(true);
    expect(status.unlock.expiresAt).toBeUndefined();
    // Survives a reload.
    await page.reload();
    await expect(label).toHaveText("Write OK · until locked");
  } finally {
    // Always re-lock: never leave a live tenant writable. The request guard needs the Origin.
    const lock = await request.post("/api/safe-mode", {
      headers: { Origin: "http://127.0.0.1:10100" },
      data: { tenantId: tenant!.id, action: "lock" },
    });
    expect(lock.ok()).toBe(true);
    expect((await lock.json()).readOnly).toBe(true);
  }
  await page.reload();
  await expect(label).toHaveText("Read-only");
});

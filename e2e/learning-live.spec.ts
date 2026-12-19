import { expect, test, type Page } from "@playwright/test";

/**
 * Live mode of the learning runner, driven through the UI. /api/tenants and the
 * live /api/learning calls are mocked, so CI never needs a real tenant; the live
 * suite (e2e/live/read.spec.ts) covers the same flow against a real one.
 */

const TENANT = {
  id: "t-live-1",
  label: "Acme Prod",
  environment: "Prod",
  tenantUrl: "https://acme.verify.ibm.com",
  clientId: "cid",
  hasClientSecret: true,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

async function mock(page: Page, opts: { seeded?: { kind: string; id: string; name: string }[] } = {}) {
  const log: Record<string, unknown>[] = [];
  let checks = 0;
  await page.addInitScript(() => {
    try {
      localStorage.setItem("verify-studio:demo-mode", "true");
      localStorage.removeItem("verify-studio:learning-progress");
    } catch {
      /* sandboxed frames */
    }
  });
  await page.route("**/api/tenants", (r) =>
    r.request().method() === "GET" ? r.fulfill({ json: { tenants: [TENANT] } }) : r.continue()
  );
  await page.route("**/api/learning", async (r) => {
    const body = r.request().postDataJSON() as Record<string, unknown>;
    if (body.mode !== "live") return r.continue();
    log.push(body);
    const seeded = opts.seeded ?? [];
    switch (body.action) {
      case "preflight":
        return r.fulfill({
          json: {
            itemId: body.itemId,
            liveReady: true,
            tenantLabel: TENANT.label,
            environment: "Prod",
            needsTypedConfirm: true,
            writes: seeded.length > 0,
            writable: true,
            creates: seeded.length ? ["An OIDC application"] : [],
            entitlements: [{ endpoint: "scimUsers", method: "GET", path: "/v2.0/Users", ok: true, anyOf: [] }],
            checks: [{ id: "viewed-directory", label: "You opened a user's profile in your tenant's Directory" }],
          },
        });
      case "start":
        return body.confirm === TENANT.label
          ? r.fulfill({ json: { ok: true, sessionId: "s1", seeded } })
          : r.fulfill({ status: 428, json: { messageId: "VS_LEARN_PROD_CONFIRM", messageDescription: "Type its name" } });
      case "check":
        checks += 1;
        return r.fulfill({
          json: {
            passed: checks > 1,
            scenarioMatches: true,
            tenantLabel: TENANT.label,
            results: [{ id: "viewed-directory", label: "x", passed: checks > 1, detail: checks > 1 ? "You opened 1 profile(s)" : "Open a profile" }],
          },
        });
      case "finish":
        return r.fulfill({ json: { ok: true, removed: seeded.filter((s) => (body.remove as string[]).includes(s.id)), kept: [], failed: [] } });
    }
    return r.fulfill({ status: 400, json: {} });
  });
  return log;
}

async function openLive(page: Page) {
  await page.goto("/learn");
  await page.getByTestId("learning-nav-m-explore-directory").click();
  await page.getByTestId("mode-live").check();
  await expect(page.getByTestId("live-preflight")).toBeVisible();
}

test("practice stays the default and runs on the practice tenant", async ({ page }) => {
  await mock(page);
  await page.goto("/learn");
  await page.getByTestId("learning-nav-m-explore-directory").click();
  await expect(page.getByTestId("mode-practice")).toBeChecked();
  await expect(page.getByTestId("learning-start")).toBeVisible();
  await expect(page.getByTestId("live-panel")).toHaveCount(0);
});

test("Prod tenant: start needs the tenant name typed; a live pass earns the real-tenant badge", async ({ page }) => {
  const log = await mock(page);
  await openLive(page);
  await expect(page.getByTestId("live-creates-none")).toBeVisible();
  await expect(page.getByTestId("live-start")).toBeDisabled();
  await page.getByTestId("live-prod-confirm").getByRole("textbox").fill("acme prod");
  await expect(page.getByTestId("live-start")).toBeDisabled();
  await page.getByTestId("live-prod-confirm").getByRole("textbox").fill("Acme Prod");
  await page.getByTestId("live-start").click();
  await expect(page.getByTestId("live-check")).toBeEnabled();
  expect(log.find((b) => b.action === "start")?.confirm).toBe("Acme Prod");

  await page.getByTestId("live-check").click();
  await expect(page.locator('[data-check-id="viewed-directory"]')).toHaveAttribute("data-passed", "false");
  await page.getByTestId("live-check").click();
  await expect(page.getByTestId("live-passed")).toBeVisible();
  await expect(page.getByTestId("live-done-badge")).toBeVisible();
  // A live pass doesn't complete the practice item.
  await expect(page.getByTestId("learning-item-m-explore-directory").getByText("Completed", { exact: true })).toHaveCount(0);
});

test("finish asks what to clean up, every time, with everything ticked", async ({ page }) => {
  const seeded = [
    { kind: "application", id: "a1", name: "vs-learn-x-1" },
    { kind: "apiClient", id: "c1", name: "vs-learn-x-2" },
  ];
  const log = await mock(page, { seeded });
  await openLive(page);
  await page.getByTestId("live-prod-confirm").getByRole("textbox").fill("Acme Prod");
  await page.getByTestId("live-start").click();
  await page.getByTestId("live-finish").click();
  const dialog = page.getByTestId("live-cleanup-dialog");
  await expect(dialog.getByTestId("cleanup-a1")).toBeChecked();
  await expect(dialog.getByTestId("cleanup-c1")).toBeChecked();
  await dialog.getByTestId("cleanup-c1").uncheck();
  await dialog.getByTestId("cleanup-delete").click();
  await expect(page.getByTestId("live-finished")).toContainText("Removed 1");
  expect(log.find((b) => b.action === "finish")?.remove).toEqual(["a1"]);
});

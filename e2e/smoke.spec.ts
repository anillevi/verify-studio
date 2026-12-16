import { expect, test } from "@playwright/test";
import { STUDIO_MODULES } from "../src/lib/modules";

/**
 * Smoke: every module route renders in Demo Mode without uncaught page errors.
 */
for (const mod of [{ href: "/", name: "Workbench Hub" }, { href: "/learn", name: "Learn" }, ...STUDIO_MODULES.filter((m) => m.status === "active")]) {
  test(`renders ${mod.name} (${mod.href})`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      try {
        localStorage.setItem("verify-studio:demo-mode", "true");
      } catch {
        // sandboxed iframes (e.g. Theme Studio preview) have no storage access
      }
    });
    const res = await page.goto(mod.href, { waitUntil: "domcontentloaded" });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("main")).toBeVisible();
    await page.waitForLoadState("networkidle").catch(() => {});
    expect(errors, errors.join("\n")).toEqual([]);
  });
}

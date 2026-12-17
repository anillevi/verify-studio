import { expect, test, type Page } from "@playwright/test";

/**
 * Attribute-functions path (Phase 5.1) played through the real UI on the practice
 * tenant. Runs after the learning project: both share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=attribute-functions";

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

async function openPlayground(page: Page) {
  await page.goto("/attribute-functions");
  await expect(page.getByTestId("af-attribute").locator("option")).toHaveCount(3);
}

test("attribute functions: first expression on the practice tenant", async ({ page }) => {
  await openItem(page, "m-first-expression");
  await openPlayground(page);
  await expect(page.getByTestId("af-local-ok")).toContainText('"Elena Rostova"');
  await page.getByTestId("af-expression").fill("user.emails.size()");
  await expect(page.getByTestId("af-local-ok")).toContainText('"1.0"');
  await page.getByTestId("af-run-tenant").click();
  await expect(page.getByTestId("af-tenant-ok")).toContainText('"1.0"');
  await expectCheck(page, "m-first-expression", true);
});

test("attribute functions lab: the HR portal gets no department", async ({ page }) => {
  await openItem(page, "lab-attrfn-claim");
  await openPlayground(page);
  await page.getByTestId("af-attribute").selectOption({ label: "department_code (string)" });
  await page.getByTestId("af-user").selectOption({ label: "Priya Nair — IAM & Zero Trust" });
  await page.getByTestId("af-run-tenant").click();
  await expect(page.getByTestId("af-tenant-error")).toContainText("undeclared reference to 'replace'");
  await expectCheck(page, "lab-attrfn-claim", false);

  await openPlayground(page);
  await page.getByTestId("af-attribute").selectOption({ label: "department_code (string)" });
  await page
    .getByTestId("af-expression")
    .fill('user["urn:ietf:params:scim:schemas:extension:enterprise:2.0:User"].department.toUpper().matchAndReplaceAll("[^A-Z]+", "_")');
  await page.getByTestId("af-user").selectOption({ label: "Priya Nair — IAM & Zero Trust" });
  await expect(page.getByTestId("af-local-ok")).toContainText('"IAM_ZERO_TRUST"');
  await page.getByTestId("af-save").click();
  await expect(page.getByTestId("af-saved")).toHaveText("Saved to the attribute.");
  await expectCheck(page, "lab-attrfn-claim", true);
});

test("attribute functions lab: roles fail for a new hire", async ({ page }) => {
  await openItem(page, "lab-attrfn-missing");
  await openPlayground(page);
  await page.getByTestId("af-attribute").selectOption({ label: "app_roles (string[])" });
  await page.getByTestId("af-user").selectOption({ label: "Sam Okafor — Enterprise Sales" });
  await expect(page.getByTestId("af-local-error")).toContainText("no such key: groups");
  const ta = page.getByTestId("af-expression");
  const broken = await ta.inputValue();
  await ta.fill(`has(user.groups) ? ${broken} : []`);
  await expect(page.getByTestId("af-local-ok")).toContainText("[]");
  await page.getByTestId("af-user").selectOption({ label: "Marcus Chen — Enterprise Sales" });
  await expect(page.getByTestId("af-local-ok")).toContainText('["crm_users"]');
  await page.getByTestId("af-save").click();
  await expect(page.getByTestId("af-saved")).toHaveText("Saved to the attribute.");
  await expectCheck(page, "lab-attrfn-missing", true);
});

test("attribute functions: exercises are graded on a full and a sparse user", async ({ page }) => {
  await openItem(page, "m-first-expression");
  await page.goto("/attribute-functions");
  const card = page.getByTestId("af-exercise-ex-group-count");
  await card.getByRole("button", { name: "Check Number of APP_ groups" }).click();
  await expect(card.getByRole("status")).toContainText("Not yet.");
  await card.getByRole("textbox").fill('has(user.groups) ? user.groups.filter(g, g.displayName.startsWith("APP_")).size() : 0');
  await card.getByRole("button", { name: "Check Number of APP_ groups" }).click();
  await expect(card.getByRole("status")).toContainText("All cases pass.");
});

import { expect, test, type Page } from "@playwright/test";

/**
 * Branding path (Phase 5.2) played through the real UI on the practice tenant.
 * Runs after learning-attrfn: they share the one sandbox.
 */
test.describe.configure({ mode: "serial" });

const PATH = "?path=branding-themes";
const LOGIN = "authentication/login/cloud_directory/user_login/default/cloud_directory_login.html";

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

async function openFile(page: Page, theme: string, file: string) {
  await page.goto("/themes");
  await expect(page.getByTestId("th-theme").locator("option")).toHaveCount(2);
  await page.getByTestId("th-theme").selectOption(theme);
  await page.getByTestId("th-file").selectOption(file);
  await expect(page.getByTestId("th-api-path")).toContainText(`${theme}/${file}`);
  await expect(page.getByTestId("th-text")).not.toHaveValue("");
}

test("branding: contrast lab", async ({ page }) => {
  await openItem(page, "lab-theme-contrast");
  await openFile(page, "theme-partner-portal", "common/page_components/default/page_style.css");
  await expect(page.locator('[data-testid=th-findings] [data-rule="THEME-A01"]')).toBeVisible();
  // The server refuses to save a file that still fails contrast.
  await page.getByTestId("th-text").fill(".login-main button { background-color: #7fb3ff; color: #ffffff; }");
  await page.getByTestId("th-save").click();
  await expect(page.getByTestId("th-blocked")).toContainText("THEME-A01");
  await page.getByTestId("th-text").fill(".login-main button { background-color: #0f62fe; color: #ffffff; }");
  await expect(page.locator("[data-testid=th-findings] [data-rule]")).toHaveCount(0);
  await page.getByTestId("th-save").click();
  await expect(page.getByTestId("th-saved")).toBeVisible();
  await expectCheck(page, "lab-theme-contrast", true);
});

test("branding: broken login lab", async ({ page }) => {
  await openItem(page, "lab-theme-login");
  await openFile(page, "default", LOGIN);
  await expect(page.locator('[data-testid=th-findings] [data-rule="THEME-S01"]')).toBeVisible();
  const iframe = page.getByTestId("th-preview");
  await expect(iframe).toHaveAttribute("sandbox", "");
  expect(await iframe.getAttribute("srcdoc")).not.toMatch(/<script/i);
  await page.getByTestId("th-compare").click();
  await expect(page.getByTestId("th-diff")).toContainText("basicldapuser_login.js");
  const text = await page.getByTestId("th-text").inputValue();
  const fixed = text
    .replace(/\s*<!-- ChatAssist[\s\S]*?<\/script>/, "")
    .replace('<meta name="username"', '<meta name="errorMessage" content="@ERROR_MESSAGE@">\n<meta name="username"')
    .replace("</body>", '    <script type="text/javascript" src="/authsvc/mtfim/sps/static/v1/basicldapuser_login.js"></script>\n</body>');
  await page.getByTestId("th-text").fill(fixed);
  await expect(page.locator("[data-testid=th-findings] [data-rule]")).toHaveCount(0);
  await page.getByTestId("th-save").click();
  await expect(page.getByTestId("th-saved")).toBeVisible();
  await expectCheck(page, "lab-theme-login", true);
});

test("branding: package linter reads the practice theme offline", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("verify-studio:demo-mode", "true"));
  await page.goto("/themes");
  await expect(page.getByTestId("th-theme").locator("option")).toHaveCount(2);
  await page.getByTestId("th-pkg-full").click();
  await expect(page.getByTestId("th-pkg-report")).toContainText("files");
  await page.getByTestId("th-pkg-input").setInputFiles({ name: "junk.zip", mimeType: "application/zip", buffer: Buffer.from("not a zip") });
  await expect(page.getByTestId("th-pkg-error")).toBeVisible();
});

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
const SSO_ITEMS = ["lab-redirect-mismatch", "lab-not-entitled", "lab-wrong-nameid", "quiz-sso"];
function pathQuery(itemId: string) {
  if (itemId.startsWith("lab-xray-") || itemId === "quiz-tokens") return "?path=debugging-tokens";
  if (itemId === "lab-scim-filters" || itemId === "quiz-scim") return "?path=directory-scim";
  if (["lab-vishing-drills", "lab-passkey-stolen", "quiz-helpdesk"].includes(itemId)) return "?path=helpdesk-rescue";
  if (itemId.startsWith("lab-har-") || itemId === "quiz-har") return "?path=har-reading";
  if (itemId === "lab-nhi-ci-client" || itemId === "quiz-nhi") return "?path=nhi-hygiene";
  if (itemId.includes("sync") || itemId === "m-promote-first-app" || itemId === "quiz-change") return "?path=change-management";
  if (itemId.startsWith("lab-flow-") || itemId === "m-read-a-flow" || itemId === "quiz-flows") return "?path=orchestration-basics";
  if (GOVERNANCE_ITEMS.includes(itemId)) return "?path=governance-security";
  return SSO_ITEMS.includes(itemId) ? "?path=sso-engineer" : "";
}

async function expectCheck(page: Page, itemId: string, passed: boolean) {
  await page.goto(`/learn${pathQuery(itemId)}`);
  await page.getByTestId(`learning-nav-${itemId}`).click();
  await page.getByTestId("learning-check").click();
  if (passed) await expect(page.getByTestId("learning-passed")).toBeVisible();
  else await expect(page.locator('[data-passed="false"]').first()).toBeVisible();
}

async function verifyCaller(page: Page, name: string, ticket = "INC-1043") {
  await page.goto("/mfa-rescue");
  await page.getByRole("button", { name: new RegExp(name) }).first().click();
  // Wait for the caller's profile and authenticators to load before recording verification.
  await expect(page.getByText(`Verify caller identity — ${name}`)).toBeVisible();
  await expect(page.getByText(/Enrolled MFA authenticators \(\d+\)/)).toBeVisible();
  await page.getByLabel(/Called back on the number in the HR record/).check();
  await page.getByTestId("verification-ticket").fill(ticket);
  await page.getByLabel("The caller confirmed which device is lost or broken").check();
  await expect(page.getByTestId("caller-verification")).toHaveAttribute("data-verified", "true");
}

/** Two-step confirmation: the dialog shows the request, then Confirm runs it. */
async function confirmRescue(page: Page, typedUserName?: string) {
  const dialog = page.getByTestId("rescue-confirm");
  await expect(dialog).toBeVisible();
  if (typedUserName) await dialog.getByTestId("rescue-typed-name").fill(typedUserName);
  await dialog.getByTestId("rescue-confirm-button").click();
  await expect(dialog).toHaveCount(0);
}

test("mission: first OIDC app via the App Wizard", async ({ page }) => {
  await openItem(page, "m-first-oidc-app");
  await page.getByTestId("learning-check").click();
  await expect(page.locator('[data-check-id="app-created"][data-passed="false"]')).toBeVisible();

  await page.goto("/wizard");
  await page.getByRole("button", { name: "Continue to Sign-On Config" }).click();
  await page.getByRole("button", { name: /Continue to Claims/ }).click();
  await page.getByRole("button", { name: "Review & Provision", exact: true }).click();
  await expect(page.getByTestId("wizard-dry-run")).toHaveAttribute("data-can-create", "true");
  await expect(page.getByTestId("wizard-dry-run")).toContainText("POST /v1.0/applications");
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
  await expect(page.getByTestId("rescue-request")).toContainText("PATCH /v2.0/Users/");
  await confirmRescue(page);
  await expect(page.getByText("Account unlocked").first()).toBeVisible();
  await expectCheck(page, "lab-locked-out", true);
});

test("lab: lost device — only the lost TOTP is removed", async ({ page }) => {
  await openItem(page, "lab-lost-device");
  await verifyCaller(page, "Marcus Chen");
  await page.getByRole("button", { name: "Reset factor: Lost iPhone 15 Pro (TOTP)" }).click();
  await expect(page.getByTestId("rescue-request")).toContainText("DELETE /v2.0/factors/totp/fac-marcus-totp");
  // Only SMS and email would remain: high risk, so the username must be typed.
  await expect(page.getByTestId("rescue-confirm")).toHaveAttribute("data-risk", "high");
  await expect(page.getByTestId("rescue-confirm")).toContainText("only fallback methods");
  await confirmRescue(page, "marcus.chen@acme-corp.com");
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

async function openEdit(page: Page, appName: string) {
  await page.goto("/");
  await page.getByRole("button", { name: `Edit ${appName}` }).click();
  return page.getByTestId("edit-app-dialog");
}

test("lab: redirect URI mismatch after a domain move", async ({ page }) => {
  await openItem(page, "lab-redirect-mismatch");
  const dlg = await openEdit(page, "Expense Portal");
  await expect(dlg.getByTestId("edit-redirects")).toHaveValue("https://expenses.acme-corp.com/callback/");
  await dlg.getByTestId("edit-redirects").fill("https://expenses.acme.com/auth/callback");
  await dlg.getByTestId("edit-redirects-save").click();
  await expect(dlg.getByTestId("edit-app-message")).toContainText("saved");
  await expectCheck(page, "lab-redirect-mismatch", true);
});

test("lab: user not entitled — entitle the sales group, not everyone", async ({ page }) => {
  await openItem(page, "lab-not-entitled");
  const dlg = await openEdit(page, "Sales CRM");
  await expect(dlg.getByTestId("access-list")).toContainText("Verify-Admins");
  await dlg.getByTestId("access-birthright").check();
  await expect(dlg.getByTestId("access-birthright")).toBeChecked();
  await expectCheck(page, "lab-not-entitled", false);

  const dlg2 = await openEdit(page, "Sales CRM");
  await dlg2.getByTestId("access-birthright").uncheck();
  await expect(dlg2.getByTestId("access-birthright")).not.toBeChecked();
  await dlg2.getByTestId("access-add-group").selectOption({ label: "APP_CRM_USERS" });
  await dlg2.getByTestId("access-add-group-save").click();
  await expect(dlg2.locator('[data-entitled="grp-sales"]')).toBeVisible();
  await expectCheck(page, "lab-not-entitled", true);
});

test("lab: SAML 'user not found' — fix the NameID", async ({ page }) => {
  await openItem(page, "lab-wrong-nameid");
  const dlg = await openEdit(page, "Payroll SaaS");
  await expect(dlg.getByTestId("edit-nameid-source")).toHaveValue("attr-uid");
  await dlg.getByTestId("edit-nameid-format").selectOption("urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress");
  await dlg.getByTestId("edit-nameid-source").selectOption("attr-email");
  await dlg.getByTestId("edit-nameid-save").click();
  await expect(dlg.getByTestId("edit-app-message")).toContainText("saved");
  await expectCheck(page, "lab-wrong-nameid", true);
});

test("wizard dry run blocks a public client without PKCE", async ({ page }) => {
  await page.goto("/wizard");
  await page.getByRole("button", { name: "Continue to Sign-On Config" }).click();
  await page.getByRole("switch", { name: "Require PKCE (S256)" }).click();
  await page.getByRole("button", { name: /Continue to Claims/ }).click();
  await page.getByRole("button", { name: "Review & Provision", exact: true }).click();
  const dry = page.getByTestId("wizard-dry-run");
  await expect(dry).toHaveAttribute("data-can-create", "false");
  await expect(dry.locator('[data-finding="no-pkce"][data-severity="blocker"]')).toBeVisible();
  await expect(page.getByTestId("wizard-provision")).toBeDisabled();
});

const XRAY_CASES: [string, string, string][] = [
  ["nonce-replay", "replay", "Nonce doesn't match"],
  ["unknown-kid", "refetch", "isn't in the issuer's JWKS"],
  ["clock-skew", "ntp", "Clock Skew"],
  ["missing-scope", "scope", 'Claim "email" is missing'],
];
for (const [caseId, answer, diagnostic] of XRAY_CASES) {
  test(`lab: token case file ${caseId}`, async ({ page }) => {
    await openItem(page, `lab-xray-${caseId}`);
    await page.goto(`/xray?case=${caseId}`);
    await expect(page.getByTestId("xray-case-active")).toHaveAttribute("data-case", caseId);
    await expect(page.getByText(diagnostic).first()).toBeVisible();
    const wrong = await page.locator('[data-testid^="xray-answer-"]').evaluateAll(
      (els, a) => els.map((e) => e.getAttribute("data-testid")!).find((id) => id !== `xray-answer-${a}`)!,
      answer
    );
    await page.getByTestId(wrong).check();
    await page.getByTestId("xray-diagnose").click();
    await expect(page.getByTestId("xray-verdict")).toHaveAttribute("data-correct", "false");
    await expectCheck(page, `lab-xray-${caseId}`, false);
    await page.goto(`/xray?case=${caseId}`);
    await page.getByTestId(`xray-answer-${answer}`).check();
    await page.getByTestId("xray-diagnose").click();
    await expect(page.getByTestId("xray-verdict")).toHaveAttribute("data-correct", "true");
    await expectCheck(page, `lab-xray-${caseId}`, true);
  });
}

test("lab: answer audit questions with SCIM filters in the tutor", async ({ page }) => {
  await openItem(page, "lab-scim-filters");
  await page.goto("/directory");
  await radixTab(page, "Filter tutor");
  const tutor = page.getByTestId("scim-filter-tutor");

  // A typo is explained before anything is sent.
  await tutor.getByTestId("scim-filter-text").fill('userName = "x"');
  await expect(tutor.getByTestId("scim-feedback")).toHaveAttribute("data-ok", "false");
  await expect(tutor.getByTestId("scim-run")).toBeDisabled();

  const run = async (filter: string, total: number) => {
    await tutor.getByTestId("scim-filter-text").fill(filter);
    await expect(tutor.getByTestId("scim-feedback")).toHaveAttribute("data-ok", "true");
    await tutor.getByTestId("scim-run").click();
    await expect(tutor.getByTestId("scim-result")).toHaveAttribute("data-total", String(total));
  };
  await run('not (emails ew "@acme-corp.com")', 1);
  await run('urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department sw "Enterprise Sales" and active eq "true"', 1);
  await expectCheck(page, "lab-scim-filters", false); // 2 of 3

  await page.goto("/directory");
  await radixTab(page, "Filter tutor");
  await run('memberOf eq "grp-admins"', 2);
  await expectCheck(page, "lab-scim-filters", true);
});

test("filter tutor: rows build the filter and its plain-English meaning", async ({ page }) => {
  await page.goto("/directory");
  await radixTab(page, "Filter tutor");
  const tutor = page.getByTestId("scim-filter-tutor");
  await tutor.getByTestId("scim-add-row").click();
  await tutor.getByTestId("scim-attr-1").selectOption("active");
  await tutor.getByTestId("scim-op-1").selectOption("eq");
  await tutor.getByTestId("scim-value-1").fill("true");
  await expect(tutor.getByTestId("scim-filter-text")).toHaveValue('emails ew "@acme-corp.com" and active eq "true"');
  await expect(tutor.getByTestId("scim-feedback")).toContainText("emails ends with");
  await expect(tutor.getByTestId("scim-request")).toContainText("/v2.0/Users?filter=");
});

test("lab: vishing drills — wrong answers get a hint, safe ones pass", async ({ page }) => {
  await openItem(page, "lab-vishing-drills");
  await page.goto("/mfa-rescue");
  const decide = async (id: string, label: RegExp, correct: boolean) => {
    const drill = page.getByTestId(`drill-${id}`);
    await drill.getByLabel(label).check();
    await drill.getByTestId(`drill-submit-${id}`).click();
    await expect(drill.getByTestId(`drill-verdict-${id}`)).toHaveAttribute("data-correct", String(correct));
  };
  await decide("urgent-exec", /go ahead with the reset/, false);
  await expect(page.getByTestId("drill-verdict-urgent-exec")).not.toContainText("call back");
  await decide("urgent-exec", /call back on the number in the HR record/, true);
  await decide("second-call", /Refuse the reset and escalate/, true);
  await decide("verified-callback", /go ahead with the reset/, true);
  await expectCheck(page, "lab-vishing-drills", true);
});

test("lab: stolen passkey — preview, type the username, and it's logged", async ({ page }) => {
  await openItem(page, "lab-passkey-stolen");
  await page.goto("/mfa-rescue");
  // The server refuses without verification, even though buttons are disabled in the UI.
  const refused = await page.evaluate(async () => {
    const r = await fetch("/api/verify/mfa/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ demoMode: true, action: "delete_factor", userId: "demo-u-elena", factorId: "fac-elena-fido2" }),
    });
    return (await r.json()).messageId;
  });
  expect(refused).toBe("VS_CALLER_NOT_VERIFIED");

  await verifyCaller(page, "Elena Rostova", "INC-1187");
  await page.getByRole("button", { name: /Reset factor: Stolen MacBook Pro/ }).click();
  const dialog = page.getByTestId("rescue-confirm");
  await expect(dialog).toHaveAttribute("data-risk", "high");
  await expect(dialog.getByTestId("rescue-request")).toContainText("DELETE /v2.0/factors/fido2/registrations/fac-elena-fido2");
  await expect(dialog.getByTestId("rescue-confirm-button")).toBeDisabled();
  await confirmRescue(page, "elena.rostova@acme-corp.com");
  await expect(page.getByTestId("rescue-notice")).toContainText("INC-1187");
  await expect(page.getByTestId("factor-fac-elena-totp")).toBeVisible();
  await expect(page.getByTestId("helpdesk-audit").locator('[data-phase="executed"]')).toContainText("INC-1187");
  await expectCheck(page, "lab-passkey-stolen", true);
});

test("lab: HAR case — open the customer HAR, wrong cause gets a hint, right one passes", async ({ page }) => {
  await openItem(page, "lab-har-redirect");
  await page.goto("/har");
  const card = page.getByTestId("har-case-redirect");
  await card.getByTestId("har-case-open-redirect").click();
  await expect(page.getByTestId("har-findings").locator('[data-diag-id="har-redirect-mismatch"]')).toBeVisible();
  await card.getByTestId("har-case-redirect-opt-pkce").check();
  await card.getByTestId("har-case-submit-redirect").click();
  await expect(card.getByTestId("har-case-verdict-redirect")).toHaveAttribute("data-correct", "false");
  await expectCheck(page, "lab-har-redirect", false);
  await page.goto("/har");
  await page.getByTestId("har-case-open-redirect").click();
  await page.getByTestId("har-case-redirect-opt-redirect").check();
  await page.getByTestId("har-case-submit-redirect").click();
  await expect(page.getByTestId("har-case-verdict-redirect")).toHaveAttribute("data-correct", "true");
  await expectCheck(page, "lab-har-redirect", true);
});

test("HAR autopsy is zero-upload: no request carries HAR content, export is redacted", async ({ page }) => {
  const bodies: string[] = [];
  page.on("request", (r) => {
    const b = r.postData();
    bodies.push(`${r.method()} ${r.url()} ${b ?? ""}`);
  });
  await page.goto("/har");
  await page.getByTestId("har-case-open-redirect").click();
  await expect(page.getByTestId("har-zero-upload")).toBeAttached();
  await expect(page.getByTestId("har-findings")).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByTestId("har-export-redacted").click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8"));
  await expect(page.getByTestId("har-redaction-summary")).toBeVisible();
  expect(file.suggestedFilename()).toMatch(/\.redacted\.har$/);
  expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\.eyJ/);
  expect(text).toContain("[REDACTED]");

  const leaked = bodies.filter((b) => /secret-session-cookie-value|"log"\s*:|SAMLResponse|PD-S-SESSION-ID|\/api\/har\/decode-saml/.test(b));
  expect(leaked).toEqual([]);
});

test("HAR autopsy decodes a SAMLResponse in the browser, with no request to the server", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") posts.push(r.url());
  });
  await page.goto("/har");
  await page.getByRole("combobox", { name: "Load a sample customer HAR" }).click();
  await page.getByRole("option", { name: /SAML 2\.0 AWS/ }).click();
  await page.locator('[data-testid^="har-hop-"][data-path*="acs"], [data-testid^="har-hop-"][data-path*="saml"]').last().click();
  const before = posts.length;
  await page.getByTestId("har-decode-saml").click();
  await expect(page.getByTestId("har-saml-xml")).toContainText("Assertion");
  expect(posts.slice(before)).toEqual([]);
});

test("lab: NHI hygiene — posture finding explains, fix the CI client, rescan shows it fixed", async ({ page }) => {
  await openItem(page, "lab-nhi-ci-client");
  await page.goto("/posture");
  const finding = page.locator('[data-testid^="finding-NHI-001:"]').first();
  await expect(finding).toContainText("CI/CD Super Admin Automation");
  await finding.getByRole("button").click();
  await expect(finding.getByTestId("finding-console-path")).toContainText("Security → API access");
  await expect(finding).toContainText("manageAPIClients");
  await expect(page.getByTestId("posture-score")).toBeVisible();
  const before = Number((await page.getByTestId("posture-score").innerText()).split("/")[0]);
  expect(before).toBeLessThan(70); // a critical finding caps the score

  await page.goto("/");
  const panel = page.getByTestId("api-clients-panel");
  await panel.getByRole("button", { name: "Edit entitlements of CI/CD Super Admin Automation" }).click();
  await panel.getByTestId("edit-entitlements-input").fill("manageAppAccessAdmin");
  await panel.getByTestId("edit-ip-allow-input").fill("10.20.0.0/16");
  await panel.getByTestId("edit-entitlements-save").click();
  await expect(panel.locator('[data-api-client="CI/CD Super Admin Automation"]')).toContainText("IP allow: 1");

  await page.goto("/posture");
  await expect(page.getByTestId("posture-fixed")).toContainText("NHI-001");
  await expect(page.locator('[data-testid^="finding-NHI-001:"]')).toHaveCount(0);
  const after = Number((await page.getByTestId("posture-score").innerText()).split("/")[0]);
  expect(after).toBeGreaterThan(before);
  await expectCheck(page, "lab-nhi-ci-client", true);
});

test("posture: rules tab lists every rule with version and result; client entitlements coloured", async ({ page }) => {
  await page.goto("/posture");
  await radixTab(page, "Rules");
  await expect(page.getByTestId("rule-NHI-001")).toHaveAttribute("data-status", /failed|passed/);
  await expect(page.getByTestId("rule-OIDC-002")).toContainText("v2");
  await radixTab(page, "API clients");
  await expect(page.getByTestId("posture-api-clients")).toContainText("not in IBM's table");
});

async function syncPlan(page: Page) {
  await page.goto("/sync");
  await page.getByTestId("sync-load-practice").click();
  await expect(page.getByTestId("sync-source-loaded")).toContainText("Acme Dev");
  await page.getByTestId("sync-build-plan").click();
  await expect(page.getByTestId("sync-summary")).toBeVisible();
}

async function syncApply(page: Page) {
  await page.getByTestId("sync-confirm-target").fill("Practice Tenant");
  await page.getByTestId("sync-apply-button").click();
}

test("mission: promote a new app Dev → Prod with a host mapping", async ({ page }) => {
  await openItem(page, "m-promote-first-app");
  await page.goto("/sync");
  const download = page.waitForEvent("download");
  await page.getByTestId("sync-export").click();
  expect((await download).suggestedFilename()).toMatch(/\.snapshot\.json$/);
  await syncPlan(page);
  await expect(page.getByTestId("sync-step-applications:Orders Portal")).toHaveAttribute("data-action", "create");
  // Pre-selection leaves out every weaker step.
  await expect(page.getByTestId("sync-select-applications:Invoice Viewer")).not.toBeChecked();
  await page.getByTestId("sync-select-apiClients:Nightly Report Job").uncheck().catch(() => undefined);
  await syncApply(page);
  await expect(page.getByTestId("sync-result-applications:Orders Portal")).toContainText("applied");
  await expect(page.getByTestId("sync-audit")).toContainText("POST /v1.0/applications");
  await expectCheck(page, "m-promote-first-app", true);
});

test("lab: ROPC shortcut stays in Dev; weaker steps need explicit acceptance", async ({ page }) => {
  await openItem(page, "lab-sync-ropc");
  await syncPlan(page);
  const inv = page.getByTestId("sync-step-applications:Invoice Viewer");
  await expect(inv).toHaveAttribute("data-weaker", "true");
  await expect(inv).toContainText("grantTypes.ropc");
  await page.getByTestId("sync-select-apiClients:Nightly Report Job").check();
  await page.getByTestId("sync-confirm-target").fill("Practice Tenant");
  await expect(page.getByTestId("sync-apply-button")).toBeDisabled(); // weaker step not yet accepted
  await page.getByTestId("sync-accept-apiClients:Nightly Report Job").check();
  await page.getByTestId("sync-apply-button").click();
  await expect(page.getByTestId("sync-result-apiClients:Nightly Report Job")).toContainText("applied");
  await expectCheck(page, "lab-sync-ropc", true);
});

test("lab: prod hotfix — plan shows the URI that would be lost; a stale plan is refused", async ({ page, request }) => {
  await openItem(page, "lab-sync-hotfix");
  await syncPlan(page);
  await expect(page.getByTestId("sync-step-applications:Invoice Viewer")).toContainText("callback-v2");
  // Change the target behind the plan's back: apply must refuse.
  await request.post("/api/verify/applications/app-sync-invoice/edit", {
    data: { demoMode: true, edit: { kind: "redirectUris", redirectUris: ["https://portal.acme.example/invoices/callback", "https://portal.acme.example/invoices/callback-v2", "https://portal.acme.example/x"] } },
    headers: { Origin: "http://127.0.0.1:10100" },
  });
  await syncApply(page);
  await expect(page.getByTestId("sync-error")).toContainText("VS_SYNC_STALE_PLAN");
  await page.getByTestId("sync-build-plan").click();
  await syncApply(page);
  await expect(page.getByTestId("sync-result-applications:Orders Portal")).toContainText("applied");
  await expectCheck(page, "lab-sync-hotfix", true);
});

/** Replace the model in the Flow Linter editor (a controlled textarea). */
interface E2eTask {
  id: string;
  taskType: string;
  next?: { node?: string };
  branches?: { next?: { node?: string } }[];
  input: Record<string, unknown>;
}
async function editFlow(page: Page, fix: (model: { model: E2eTask[] }) => void) {
  const ta = page.getByTestId("flow-editor");
  const d = JSON.parse(await ta.inputValue());
  fix(d);
  await ta.fill(JSON.stringify(d, null, 2));
}

test("lab: a flow that won't publish — fix the blockers and publish", async ({ page }) => {
  await openItem(page, "lab-flow-publish");
  await page.goto("/flows");
  await page.getByTestId("flow-open-self_registration").click();
  await expect(page.getByTestId("flow-publish-ready")).toHaveAttribute("data-ready", "false");
  await expect(page.getByTestId("flow-finding-FLOW-P03")).toBeVisible();
  await expect(page.getByTestId("flow-server-errors")).toBeVisible();
  await expect(page.getByTestId("flow-edge-dangling")).toBeVisible();
  // Publishing as-is is refused by the (practice) tenant.
  await page.getByTestId("flow-publish").click();
  await expect(page.getByTestId("flow-publish-result")).toHaveAttribute("data-ok", "false");
  await editFlow(page, (d) => {
    for (const t of d.model) {
      for (const b of t.branches ?? []) if (b.next?.node === "isv_page_error_v1") b.next.node = "isv_page_reg_error";
      if (t.id === "isv_page_reg_error") t.next = { node: "Event_end_reg" };
    }
  });
  await expect(page.getByTestId("flow-publish-ready")).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("flow-diff")).toContainText("Fixed");
  await page.getByTestId("flow-publish").click();
  await expect(page.getByTestId("flow-publish-result")).toHaveAttribute("data-ok", "true");
  await expectCheck(page, "lab-flow-publish", true);
});

test("lab: partner login review — open redirect and debug call", async ({ page }) => {
  await openItem(page, "lab-flow-redirect");
  await page.goto("/flows");
  await page.getByTestId("flow-open-partner_login").click();
  await expect(page.getByTestId("flow-finding-FLOW-S04")).toBeVisible();
  await expect(page.getByTestId("flow-node-isv_redirect_partner")).toHaveAttribute("data-severity", "high");
  // Graph is keyboard reachable.
  await page.getByTestId("flow-node-isv_function_idp").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("flow-task-inspector")).toContainText("webhook.site");
  await expectCheck(page, "lab-flow-redirect", false);
  await page.goto("/flows");
  await page.getByTestId("flow-open-partner_login").click();
  await editFlow(page, (d) => {
    for (const t of d.model) {
      if (t.taskType === "Redirect") t.input.redirectUrl = "@context.loginUrl@";
      if (t.taskType === "Function") t.input.inputData = String(t.input.inputData).replace(/- context: >\n {4}dbg := [^\n]+\n/, "");
    }
  });
  await expect(page.locator('[data-testid^="flow-finding-FLOW-S"]')).toHaveCount(0);
  await page.getByTestId("flow-publish").click();
  await expect(page.getByTestId("flow-publish-result")).toHaveAttribute("data-ok", "true");
  await expectCheck(page, "lab-flow-redirect", true);
});

test("flow linter: an exported file is linted locally and BPMN is refused", async ({ page }) => {
  await openItem(page, "m-read-a-flow");
  await page.goto("/flows");
  const file = { reference: "x", propertiesSchemaVersion: 1, model: [{ id: "s", taskType: "Start", next: { node: "p" } }, { id: "p", name: "Page", taskType: "Page" }] };
  await page.getByTestId("flow-file-input").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByTestId("flow-finding-FLOW-P02")).toBeVisible();
  await expect(page.getByTestId("flow-publish")).toHaveCount(0); // files are never published
  await page.getByTestId("flow-file-input").setInputFiles({ name: "x.bpmn", mimeType: "application/json", buffer: Buffer.from("<bpmn/>") });
  await expect(page.getByTestId("flow-error")).toContainText("BPMN");
});

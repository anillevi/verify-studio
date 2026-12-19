/**
 * L4 live labs: attribute functions and themes (docs/LIVE-LEARNING-PLAN.md §2 Group C).
 *
 * Start plants a broken `vs-learn-` attribute (POST /v1.0/attributes) or a broken
 * `vs-learn-` theme (POST /v1.0/branding/themes, a .zip with one template). The
 * theme is registered but assigned to no application, so nobody signs in with it;
 * the tenant's default theme is never touched. Checks read the planted resource
 * back and run the **same checks as practice** on it: the attribute's saved
 * function goes through the offline engine for the practice users, and the theme
 * file through the Theme Linter. Finish asks before deleting.
 */
import type { LiveCheckContext, LiveItem, LiveSeedContext } from "@/lib/server/learning/live-engine";
import { evidenceList } from "@/lib/server/learning/session";
import { ATTRFN_LAB_CHECKS } from "@/lib/server/learning/attrfn-checks";
import { THEME_LAB_CHECKS } from "@/lib/server/learning/theme-checks";
import { buildScenario, type SandboxScenarioId, type SandboxState } from "@/lib/server/sandbox/state";
import { DEPT_ATTR, ROLES_ATTR, deptAttr, rolesAttr } from "@/lib/server/sandbox/attrfn-lab";
import { BROKEN_LOGIN, LOGIN_PAGE, LOW_CONTRAST_CSS, PARTNER_THEME, STYLE_PAGE } from "@/lib/server/sandbox/themes";
import { recentThemeAudit, themeFilePath } from "@/lib/server/themes";
import { verifyApiGetBytes } from "@/lib/server/verify-client";
import { writeZip } from "@/lib/themes/zip";
import { VERIFY_API } from "@/lib/verify-api/manifest";
import type { AttrDatatype } from "@/lib/attrfn/run";

type Json = Record<string, unknown>;
type Result = { passed: boolean; detail?: string };
type PracticeCheck = (s: SandboxState) => Result;
const ENT = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";
const idFrom = (data: unknown, location?: string) =>
  String((data as Json | undefined)?.id ?? "") || (location ?? "").split("/").pop() || "";

// ---------- Attribute functions ----------

/**
 * Verified live: the tenant rejects the practice lab's `.replace(" ", "_")` at create time
 * (CSIBE2753E: undeclared reference to 'replace'), so on live the planted function is one the
 * tenant accepts but computes wrongly: "IAM & Zero Trust" becomes "IAM_&_ZERO_TRUST".
 */
export const LIVE_BROKEN_DEPT = `user["${ENT}"].department.toUpper().matchAndReplaceAll(" ", "_")`;

async function plantAttribute(ctx: LiveSeedContext, role: string, datatype: AttrDatatype, custom: string, description: string) {
  const name = ctx.name();
  const res = await ctx.send<Json>("POST", VERIFY_API.attributeCreate.path, {
    name,
    description: `${description} (Verify Studio live lab; safe to delete)`,
    scope: "tenant",
    sourceType: "static",
    datatype,
    value: "",
    tags: [],
    function: { custom },
  });
  const id = idFrom(res.data, res.location);
  if (!id) throw new Error("The tenant created the attribute but didn't return its id.");
  ctx.track({ kind: "attribute", id, name, role });
}

/** The practice state for the scenario, with the practice attribute replaced by the live one. */
async function attrState(ctx: LiveCheckContext, scenario: SandboxScenarioId, practiceId: string): Promise<SandboxState | Result> {
  const planted = ctx.session.seeded.find((r) => r.kind === "attribute");
  if (!planted) return { passed: false, detail: "Start the lab first." };
  const a = await ctx.get<Json>(VERIFY_API.attributeDetails.path.replace("{attrId}", encodeURIComponent(planted.id)));
  const s = buildScenario(scenario);
  const base = practiceId === DEPT_ATTR ? deptAttr(false) : rolesAttr(false);
  const fn = (a.function as Json | undefined)?.custom;
  s.attributes = [
    ...s.attributes.filter((x) => x.id !== practiceId),
    { ...base, datatype: String(a.datatype ?? base.datatype) as AttrDatatype, value: String(a.value ?? ""), function: { custom: typeof fn === "string" ? fn : "" } },
  ];
  s.attrFn.saves = evidenceList(ctx.session, "attrfn-saved").filter((id) => id === planted.id).length;
  return s;
}

const viaPractice = (scenario: SandboxScenarioId, practiceId: string, check: PracticeCheck) => async (ctx: LiveCheckContext) => {
  const s = await attrState(ctx, scenario, practiceId);
  return "passed" in s ? s : check(s);
};

function attrLab(o: { scenario: SandboxScenarioId; practiceId: string; checkIds: string[]; creates: string; ticket: string; datatype: AttrDatatype; broken: string; role: string; what: string }): LiveItem {
  return {
    endpoints: ["attributeCreate", "attributeDetails", "attributeUpdate", "attributeDelete", "attributePreview"],
    creates: [o.creates],
    ticket: o.ticket,
    steps: [
      { text: "Open Attribute functions and pick the vs-learn-… attribute from the list.", href: "/attribute-functions" },
      { text: "Run it for the practice users (Test locally), then on your tenant: which user gets the wrong value, and why?" },
      { text: "Fix the expression. Keep it to the user's own data; the gate refuses anything else on a live tenant." },
      { text: "Save to attribute (only this lab's attribute can be saved from Studio), then run the check." },
    ],
    seed: (ctx) => plantAttribute(ctx, o.role, o.datatype, o.broken, o.what),
    liveChecks: Object.fromEntries(o.checkIds.map((id) => [id, viaPractice(o.scenario, o.practiceId, ATTRFN_LAB_CHECKS[id])])),
  };
}

// ---------- Themes ----------

const BOUNDARY = "vsLearnThemeBoundary";

/** The documented registration body: multipart `configuration` (JSON string) and `files` (a .zip of templates/…). */
export function themeRegistration(name: string, templatePath: string, text: string): { body: Uint8Array; contentType: string } {
  const enc = new TextEncoder();
  const zip = writeZip([{ path: `templates/${templatePath}`, bytes: enc.encode(text) }]);
  const config = JSON.stringify({ name, description: "Verify Studio live lab. Not assigned to any application; safe to delete." });
  const head = enc.encode(
    `--${BOUNDARY}\r\nContent-Disposition: form-data; name="configuration"\r\n\r\n${config}\r\n` +
      `--${BOUNDARY}\r\nContent-Disposition: form-data; name="files"; filename="theme.zip"\r\nContent-Type: application/zip\r\n\r\n`
  );
  const tail = enc.encode(`\r\n--${BOUNDARY}--\r\n`);
  const body = new Uint8Array(head.length + zip.length + tail.length);
  body.set(head, 0);
  body.set(zip, head.length);
  body.set(tail, head.length + zip.length);
  return { body, contentType: `multipart/form-data; boundary=${BOUNDARY}` };
}

async function plantTheme(ctx: LiveSeedContext, templatePath: string, text: string) {
  const name = ctx.name();
  const res = await ctx.send<Json>("POST", VERIFY_API.themeRegister.path, undefined, themeRegistration(name, templatePath, text));
  const id = idFrom(res.data, res.location);
  if (!id) throw new Error("The tenant registered the theme but didn't return its id.");
  ctx.track({ kind: "theme", id, name, role: "theme" });
}

/** The practice state with the practice theme (Partner Portal, or default) replaced by the planted one. */
async function themeState(ctx: LiveCheckContext, practiceTheme: string, templatePath: string): Promise<SandboxState | Result> {
  const planted = ctx.session.seeded.find((r) => r.kind === "theme");
  if (!planted) return { passed: false, detail: "Start the lab first." };
  let text: string | undefined;
  try {
    text = new TextDecoder().decode((await verifyApiGetBytes(ctx.tenantId, themeFilePath(planted.id, templatePath))).bytes);
  } catch (e) {
    // A 404 means the file isn't customised any more (the theme serves IBM's default).
    if ((e as { status?: number }).status !== 404) throw e;
  }
  const s = buildScenario("healthy");
  s.themeFiles[practiceTheme] = { files: text === undefined ? {} : { [templatePath]: text } };
  s.themeSaves = recentThemeAudit(ctx.tenantId)
    .filter((e) => e.outcome === "saved" && e.themeId === planted.id && e.templatePath === templatePath && e.at >= ctx.session.startedAt)
    .map(() => ({ themeId: practiceTheme, templatePath }));
  return s;
}

function themeLab(o: { practiceTheme: string; templatePath: string; text: string; checkIds: string[]; creates: string; ticket: string; file: string }): LiveItem {
  return {
    endpoints: ["themesList", "themeRegister", "themeTemplateGet", "themeTemplateUpdate", "themeDelete"],
    creates: [o.creates],
    ticket: o.ticket,
    steps: [
      { text: `Open Theme Studio, pick the vs-learn-… theme and open ${o.file}.`, href: "/themes" },
      { text: "Read the findings. Which would block the save, and which only warn?" },
      { text: "Fix the file and save it. Studio keeps a backup of the version it replaces." },
      { text: "Run the check." },
    ],
    seed: (ctx) => plantTheme(ctx, o.templatePath, o.text),
    liveChecks: Object.fromEntries(
      o.checkIds.map((id) => [
        id,
        async (ctx: LiveCheckContext) => {
          const s = await themeState(ctx, o.practiceTheme, o.templatePath);
          if ("passed" in s) return s;
          const r = THEME_LAB_CHECKS[id](s);
          // Practice wording names the practice theme; on live the file lives on the vs-learn- theme.
          return id.endsWith("-saved") && !r.passed ? { passed: false, detail: `Save ${o.file} on the vs-learn-… theme from Theme Studio.` } : r;
        },
      ])
    ),
  };
}

export const L4_LIVE_ITEMS: Record<string, LiveItem> = {
  "lab-attrfn-claim": attrLab({
    scenario: "attrfn-claim-mapping",
    practiceId: DEPT_ATTR,
    checkIds: ["attrfn-dept-codes", "attrfn-dept-not-hardcoded", "attrfn-dept-pure", "attrfn-dept-saved"],
    creates: "One custom attribute (vs-learn-…) whose function maps department to a code, with a bug",
    ticket:
      "INC-7702 · The HR portal rejects sign-ins from the IAM & Zero Trust team: their 'dept' claim is IAM_&_ZERO_TRUST, but the portal only accepts letters and underscores. Studio planted the attribute on your tenant as vs-learn-…. Fix the function for every department without listing codes by hand. It's graded against the practice users, so nobody's real data is read.",
    datatype: "string",
    broken: LIVE_BROKEN_DEPT,
    role: "dept",
    what: "Department as an upper-case code",
  }),
  "lab-attrfn-missing": attrLab({
    scenario: "attrfn-missing-values",
    practiceId: ROLES_ATTR,
    checkIds: ["attrfn-roles-new-hire", "attrfn-roles-everyone", "attrfn-roles-pure", "attrfn-roles-saved"],
    creates: "One custom attribute (vs-learn-…) whose function lists APP_ roles, failing for users with no groups",
    ticket:
      "INC-7731 · New hires can't sign in to the CRM: the token call fails with CSIBE2754E 'no such key: groups' for anyone not yet in a group. Studio planted the attribute on your tenant as vs-learn-…. Make it return an empty list for them, without changing anyone else's roles.",
    datatype: "string[]",
    broken: rolesAttr(true).function.custom,
    role: "roles",
    what: "APP_ roles for the CRM",
  }),
  "lab-theme-contrast": themeLab({
    practiceTheme: PARTNER_THEME,
    templatePath: STYLE_PAGE,
    text: LOW_CONTRAST_CSS,
    checkIds: ["theme-contrast-passes", "theme-contrast-kept-brand", "theme-contrast-saved"],
    creates: "One theme (vs-learn-…) with a low-contrast page_style.css, assigned to no application",
    ticket:
      "INC-6120 · Partners say the Sign in button is 'washed out'. Studio registered the theme on your tenant as vs-learn-…; it isn't assigned to any app, so nobody sees it. Keep the button branded, but make it readable.",
    file: "common/page_components/default/page_style.css",
  }),
  "lab-theme-login": themeLab({
    practiceTheme: "default",
    templatePath: LOGIN_PAGE,
    text: BROKEN_LOGIN,
    checkIds: ["theme-login-no-third-party", "theme-login-works", "theme-login-not-reset", "theme-login-saved"],
    creates: "One theme (vs-learn-…) with a broken login page, assigned to no application",
    ticket:
      "INC-6133 · Since someone added the ChatAssist widget, the Sign in button does nothing and wrong passwords show no error. Studio registered a copy of that login page on your tenant as the vs-learn-… theme (assigned to no app; your default theme isn't touched). Fix it without losing the service-desk line the team added.",
    file: "the Cloud Directory login page",
  }),
};

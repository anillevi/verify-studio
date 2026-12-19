/**
 * L3 live labs, directory (docs/LIVE-LEARNING-PLAN.md §2 Group C).
 *
 * Start creates `vs-learn-` users (POST /v2.0/Users with notifyType NONE, so no
 * email goes out) and groups, plus MFA enrollments for the lost-device lab
 * (POST /v2.0/factors/{totp,smsotp,emailotp} with userId). All are documented;
 * the enrollments are never validated, so they can't be used to sign in.
 *
 * The SCIM filter lab grades the learner's filters (recorded by the Directory
 * route) by re-running each one locally against the seeded users only, so the
 * tenant's real users never change the answer.
 */
import type { LiveCheckContext, LiveItem, LiveSeedContext } from "@/lib/server/learning/live-engine";
import { evidenceList } from "@/lib/server/learning/session";
import { matchesScimFilter, parseScimFilter } from "@/lib/directory/scim-filter";
import { VERIFY_API } from "@/lib/verify-api/manifest";

type Json = Record<string, unknown>;
type Result = { passed: boolean; detail?: string };
const pass = (detail?: string): Result => ({ passed: true, ...(detail ? { detail } : {}) });
const fail = (detail: string): Result => ({ passed: false, detail });

const CORE = "urn:ietf:params:scim:schemas:core:2.0:User";
const IBM_USER = "urn:ietf:params:scim:schemas:extension:ibm:2.0:User";
const NOTIFY = "urn:ietf:params:scim:schemas:extension:ibm:2.0:Notification";
const ENTERPRISE = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";

export interface SeedUser {
  role: string;
  given: string;
  family: string;
  email: string;
  department: string;
  active: boolean;
  groups: string[];
}

/** Creates a user with email notifications off; tracks it at once. */
export async function plantUser(ctx: LiveSeedContext, u: SeedUser): Promise<string> {
  const userName = ctx.name(u.role);
  const res = await ctx.send<Json>("POST", VERIFY_API.scimUserCreate.path, {
    schemas: [CORE, IBM_USER, NOTIFY, ENTERPRISE],
    userName,
    name: { givenName: u.given, familyName: u.family },
    displayName: `${u.given} ${u.family}`,
    emails: [{ type: "work", value: u.email }],
    active: u.active,
    [ENTERPRISE]: { department: u.department },
    [NOTIFY]: { notifyType: "NONE" },
  });
  const id = String(res.data?.id ?? "");
  if (!id) throw new Error("The tenant created the user but didn't return its id.");
  ctx.track({ kind: "user", id, name: userName, role: u.role });
  return id;
}

async function plantGroup(ctx: LiveSeedContext, role: string, memberIds: string[]): Promise<string> {
  const displayName = ctx.name(role);
  const res = await ctx.send<Json>("POST", VERIFY_API.scimGroupCreate.path, {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
    displayName,
    members: memberIds.map((value) => ({ type: "user", value })),
  });
  const id = String(res.data?.id ?? "");
  if (!id) throw new Error("The tenant created the group but didn't return its id.");
  ctx.track({ kind: "group", id, name: displayName, role });
  return id;
}

/* ---------------- SCIM filters ---------------- */

/** Fictional people (reserved example domains), mirroring the practice directory. */
function filterUsers(domain: string): SeedUser[] {
  return [
    { role: "elena", given: "Elena", family: "Rostova", email: `elena.rostova@${domain}`, department: "Platform Engineering", active: true, groups: ["admins"] },
    { role: "marcus", given: "Marcus", family: "Chen", email: `marcus.chen@${domain}`, department: "Enterprise Sales", active: true, groups: ["sales"] },
    { role: "priya", given: "Priya", family: "Nair", email: `priya.nair@${domain}`, department: "IAM & Zero Trust", active: true, groups: ["admins"] },
    { role: "david", given: "David", family: "Park", email: "david.park@partner-vendor.example", department: "Partner Ops", active: false, groups: [] },
    { role: "jo", given: "Jo", family: "Lind", email: `jo.lind@${domain}`, department: "Enterprise Sales", active: false, groups: ["sales"] },
  ];
}
const COMPANY_DOMAIN = "acme-corp.example";

/** The seeded users as SCIM resources, rebuilt from what Start created (no tenant read needed). */
function seededScim(ctx: LiveCheckContext): { id: string; role: string; res: Json }[] {
  const groupIds = Object.fromEntries(ctx.session.seeded.filter((r) => r.kind === "group").map((r) => [r.role, r.id]));
  return filterUsers(COMPANY_DOMAIN).flatMap((u) => {
    const r = ctx.session.seeded.find((x) => x.kind === "user" && x.role === u.role);
    if (!r) return [];
    return [
      {
        id: r.id,
        role: u.role,
        res: {
          userName: r.name,
          displayName: `${u.given} ${u.family}`,
          name: { givenName: u.given, familyName: u.family },
          emails: [{ value: u.email, type: "work" }],
          active: u.active,
          [ENTERPRISE]: { department: u.department },
          memberOf: u.groups.map((g) => groupIds[g]).filter(Boolean),
        },
      },
    ];
  });
}

const DOCUMENTED_ONLY = (f: string) =>
  parseScimFilter(f).issues.some((i) => i.message.includes("standard SCIM")) ? "Use only the operators Verify documents (eq, sw, ew, ge, le)." : null;

function filterTask(want: (u: SeedUser) => boolean, description: string, extra?: (f: string) => string | null) {
  return async (ctx: LiveCheckContext): Promise<Result> => {
    const users = seededScim(ctx);
    if (!users.length) return fail("Start the lab first.");
    const roles = new Set(filterUsers(COMPANY_DOMAIN).filter(want).map((u) => u.role));
    const expected = users.filter((u) => roles.has(u.role)).map((u) => u.id).sort();
    const tried = [...evidenceList(ctx.session, "scim-filters")].reverse();
    for (const f of tried) {
      // Learners narrow to the lab's users with `userName sw "vs-learn-"`, or not: only seeded users are compared.
      const parsed = parseScimFilter(f);
      if (!parsed.ok || !parsed.ast) continue;
      const got = users.filter((u) => matchesScimFilter(u.res, parsed.ast!)).map((u) => u.id).sort();
      if (got.length === expected.length && got.every((id, i) => id === expected[i]) && !extra?.(f)) return pass(`Your filter: ${f}`);
    }
    if (!tried.length) return fail(`Run a filter in the Filter tutor (on this tenant) that finds ${description}.`);
    return fail(`None of your filters returned exactly ${description} among the lab's users. Last one: ${tried[0]}`);
  };
}

/* ---------------- Lost device ---------------- */

const LOST_LABEL = "Lost iPhone 15 Pro";

export async function factorsOf(ctx: LiveCheckContext, userId: string): Promise<Json[]> {
  const data = await ctx.get<Json>(`/v2.0/factors?search=${encodeURIComponent(`userId="${userId}"`)}`);
  return ((data.factors as Json[] | undefined) ?? []) as Json[];
}

const lostUser = (ctx: LiveCheckContext) => ctx.session.seeded.find((r) => r.kind === "user" && r.role === "marcus");
const isLost = (f: Json) => f.type === "totp" && (f.attributes as Json | undefined)?.accountName === LOST_LABEL;

export const L3_DIRECTORY_ITEMS: Record<string, LiveItem> = {
  "lab-scim-filters": {
    endpoints: ["scimUserCreate", "scimUserDelete", "scimGroupCreate", "scimGroupDelete", "scimUsers"],
    creates: ["Five test users (vs-learn-…, no emails sent; two inactive) and two groups (admins, sales)"],
    ticket: `SEC-218 · Before the quarterly access review, Security needs three lists. Studio planted five test users (userName starts with vs-learn-scim-filters-) and two groups on your tenant. Among them: (1) every account whose email is not an @${COMPANY_DOMAIN} address; (2) all active users in Enterprise Sales; (3) everyone in the lab's admins group.`,
    steps: [
      { text: "Open the Directory and switch to the Filter tutor tab (this tenant active).", href: "/directory" },
      { text: `List 1: which operator matches the end of a string, and how do you say 'not'? Only the lab's users are graded; add userName sw "vs-learn-" to see just them.` },
      { text: "List 2: department lives in the enterprise extension. Combine it with active using 'and'. Use only the operators Verify documents." },
      { text: "List 3: use memberOf with the group's id. Find the vs-learn-…-admins group's id in the Directory's Groups tab." },
      { text: "Run each filter, then run the check." },
    ],
    checks: [
      { id: "dir-external-emails", label: `List 1: the lab's accounts without an @${COMPANY_DOMAIN} email` },
      { id: "dir-sales-active", label: "List 2: the lab's active Enterprise Sales users, using documented operators" },
      { id: "dir-admins-group", label: "List 3: members of the lab's admins group" },
    ],
    seed: async (ctx) => {
      const ids: Record<string, string> = {};
      for (const u of filterUsers(COMPANY_DOMAIN)) ids[u.role] = await plantUser(ctx, u);
      const members = (g: string) => filterUsers(COMPANY_DOMAIN).filter((u) => u.groups.includes(g)).map((u) => ids[u.role]);
      await plantGroup(ctx, "admins", members("admins"));
      await plantGroup(ctx, "sales", members("sales"));
    },
    liveChecks: {
      "dir-external-emails": filterTask((u) => !u.email.endsWith(`@${COMPANY_DOMAIN}`), `the accounts whose email is not an @${COMPANY_DOMAIN} address`),
      "dir-sales-active": filterTask((u) => u.active && u.department === "Enterprise Sales", "the active users in Enterprise Sales", DOCUMENTED_ONLY),
      "dir-admins-group": filterTask((u) => u.groups.includes("admins"), "the members of the admins group"),
    },
  },

  "lab-lost-device": {
    endpoints: ["scimUserCreate", "scimUserDelete", "totpEnrollAnyUser", "smsOtpEnrollAnyUser", "emailOtpEnrollAnyUser"],
    creates: [`One test user (vs-learn-…-marcus, no emails sent) with three unvalidated enrollments: TOTP "${LOST_LABEL}", SMS and email`],
    ticket: `INC-1043 · Marcus (the vs-learn-lost-device-…-marcus test user Studio planted) reports his iPhone was stolen last night. He still has his SMS backup. Remove the lost phone as a sign-in method.`,
    steps: [
      { text: "Open MFA Rescue and look up the vs-learn …-marcus user.", href: "/mfa-rescue" },
      { text: `Identify the authenticator tied to the lost phone ("${LOST_LABEL}").` },
      { text: "Remove only that one, then run the check." },
    ],
    seed: async (ctx) => {
      const uid = await plantUser(ctx, {
        role: "marcus",
        given: "Marcus",
        family: "Chen",
        email: `marcus.chen@${COMPANY_DOMAIN}`,
        department: "Enterprise Sales",
        active: true,
        groups: [],
      });
      // Enrollments belong to the user and go when it is deleted, so they aren't tracked separately.
      const enroll = (path: string, body: Json) => ctx.send<Json>("POST", path, { userId: uid, enabled: true, ...body });
      await enroll(VERIFY_API.totpEnrollAnyUser.path, { accountName: LOST_LABEL });
      await enroll(VERIFY_API.smsOtpEnrollAnyUser.path, { phoneNumber: "+15555550100" });
      await enroll(VERIFY_API.emailOtpEnrollAnyUser.path, { emailAddress: `marcus.chen@${COMPANY_DOMAIN}` });
    },
    liveChecks: {
      "lost-totp-removed": async (ctx) => {
        const u = lostUser(ctx);
        if (!u) return fail("Start the lab first.");
        return (await factorsOf(ctx, u.id)).some(isLost) ? fail(`The '${LOST_LABEL}' (TOTP) enrollment is still there.`) : pass();
      },
      "backup-factors-kept": async (ctx) => {
        const u = lostUser(ctx);
        if (!u) return fail("Start the lab first.");
        const types = new Set((await factorsOf(ctx, u.id)).map((f) => String(f.type)));
        return types.has("smsotp") && types.has("emailotp") ? pass() : fail("A backup factor was removed too: Marcus may now be unable to sign in.");
      },
    },
  },
};

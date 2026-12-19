/**
 * L6 live labs: the two that can't be planted as they are (docs/LIVE-LEARNING-PLAN.md L6).
 *
 * - lab-locked-out (decision 2): accounts can't be locked through the API, so on live
 *   the user is **disabled** (PATCH active:false). The fix is the same MFA Rescue
 *   unlock, which sets active back to true; the factors must be left alone.
 * - lab-passkey-stolen (open question 6, the proposed default): a passkey needs a real
 *   WebAuthn ceremony, so the "stolen device" is a TOTP enrollment labelled
 *   "MacBook Pro (stolen)". A user can hold only one TOTP enrollment (CSIBN0019E,
 *   verified live), so the working factor is SMS. Removal goes through MFA Rescue and
 *   is graded from its audit log, like practice.
 * Enrollments are never validated, so they can't be used to sign in.
 */
import type { LiveCheckContext, LiveItem, LiveSeedContext } from "@/lib/server/learning/live-engine";
import { factorsOf, plantUser } from "@/lib/server/learning/live-items-l3-directory";
import { listAudit } from "@/lib/server/helpdesk-audit";
import { VERIFY_API } from "@/lib/verify-api/manifest";

type Json = Record<string, unknown>;
type Result = { passed: boolean; detail?: string };
const DOMAIN = "acme-corp.example";
export const STOLEN_LABEL = "MacBook Pro (stolen)";
const PATCH_OP = "urn:ietf:params:scim:api:messages:2.0:PatchOp";

const userOf = (ctx: LiveCheckContext) => ctx.session.seeded.find((r) => r.kind === "user");
const types = (fs: Json[]) => fs.map((f) => String(f.type));
const isStolen = (f: Json) => f.type === "totp" && (f.attributes as Json | undefined)?.accountName === STOLEN_LABEL;

async function enroll(ctx: LiveSeedContext, uid: string, kinds: ("totp" | "sms" | "email")[], totpLabel: string) {
  for (const k of kinds) {
    if (k === "totp") await ctx.send("POST", VERIFY_API.totpEnrollAnyUser.path, { userId: uid, enabled: true, accountName: totpLabel });
    if (k === "sms") await ctx.send("POST", VERIFY_API.smsOtpEnrollAnyUser.path, { userId: uid, enabled: true, phoneNumber: "+15555550100" });
    if (k === "email") await ctx.send("POST", VERIFY_API.emailOtpEnrollAnyUser.path, { userId: uid, enabled: true, emailAddress: `lab.user@${DOMAIN}` });
  }
}

const withUser = (fn: (ctx: LiveCheckContext, uid: string) => Promise<Result>) => async (ctx: LiveCheckContext): Promise<Result> => {
  const u = userOf(ctx);
  return u ? fn(ctx, u.id) : { passed: false, detail: "Start the lab first." };
};

export const L6_LIVE_ITEMS: Record<string, LiveItem> = {
  "lab-locked-out": {
    endpoints: ["scimUserCreate", "scimUserPatch", "scimUserDelete", "totpEnrollAnyUser", "smsOtpEnrollAnyUser"],
    creates: ["One user (vs-learn-…-marcus) with TOTP and SMS enrollments, then disabled (active: false)"],
    ticket:
      "INC-1042 · A user (vs-learn-…-marcus) says \"it won't let me in at all\". He confirmed his identity on a video call. On a live tenant Studio can't lock an account, so his account is disabled instead: the fix is the same.",
    steps: [
      { text: "Open MFA Rescue and search for vs-learn. Is the account locked, disabled, or missing a factor?", href: "/mfa-rescue" },
      { text: "Decide on the smallest fix that resolves the ticket." },
      { text: "Record the verification (video call) and a ticket, preview the unlock, read the request, and confirm it." },
      { text: "Run the check." },
    ],
    checks: [
      { id: "marcus-unlocked", label: "The account is enabled again" },
      { id: "marcus-factors-kept", label: "His authenticators were left alone (not needed for this ticket)" },
    ],
    seed: async (ctx) => {
      const uid = await plantUser(ctx, { role: "marcus", given: "Marcus", family: "Chen", email: `marcus.chen@${DOMAIN}`, department: "Enterprise Sales", active: true, groups: [] });
      // Verified live: a disabled user can't be enrolled (CSIBN0057E), so enroll first, then disable.
      await enroll(ctx, uid, ["totp", "sms"], "Marcus's phone");
      await ctx.send("PATCH", VERIFY_API.scimUserPatch.path.replace("{id}", encodeURIComponent(uid)), {
        schemas: [PATCH_OP],
        Operations: [{ op: "replace", path: "active", value: false }],
      });
    },
    liveChecks: {
      "marcus-unlocked": withUser(async (ctx, uid) => {
        const u = await ctx.get<Json>(`/v2.0/Users/${encodeURIComponent(uid)}`);
        return u.active === true ? { passed: true } : { passed: false, detail: "The account is still disabled." };
      }),
      "marcus-factors-kept": withUser(async (ctx, uid) => {
        const n = (await factorsOf(ctx, uid)).length;
        return n >= 2 ? { passed: true } : { passed: false, detail: `He now has ${n} authenticator(s). Removing them wasn't needed: his account was the problem.` };
      }),
    },
  },

  "lab-passkey-stolen": {
    endpoints: ["scimUserCreate", "scimUserDelete", "totpEnrollAnyUser", "smsOtpEnrollAnyUser"],
    creates: ["One user (vs-learn-…-elena) with a TOTP enrollment labelled 'MacBook Pro (stolen)' and a working SMS enrollment"],
    ticket:
      "INC-1187 · Elena's MacBook was stolen. On a live tenant Studio can't enroll a passkey without a real device, so her laptop's authenticator is the TOTP enrollment 'MacBook Pro (stolen)'. You called her back on the HR number. Her SMS number still works. Remove what's needed.",
    steps: [
      { text: "Open MFA Rescue and select the vs-learn-…-elena user.", href: "/mfa-rescue" },
      { text: "Record how you verified her (callback), the ticket INC-1187, and confirm the device." },
      { text: "Preview the removal of 'MacBook Pro (stolen)'. Read the request and the risk." },
      { text: "Confirm it, then check the helpdesk log, and run the check." },
    ],
    checks: [
      { id: "elena-passkey-removed", label: "The stolen laptop's authenticator is removed" },
      { id: "elena-totp-kept", label: "Her working SMS factor is kept" },
      { id: "elena-audited", label: "The log shows the removal with INC-1187 and the callback" },
    ],
    seed: async (ctx) => {
      const uid = await plantUser(ctx, { role: "elena", given: "Elena", family: "Rostova", email: `elena.rostova@${DOMAIN}`, department: "IAM & Zero Trust", active: true, groups: [] });
      await enroll(ctx, uid, ["totp", "sms"], STOLEN_LABEL);
    },
    liveChecks: {
      "elena-passkey-removed": withUser(async (ctx, uid) =>
        (await factorsOf(ctx, uid)).some(isStolen) ? { passed: false, detail: `'${STOLEN_LABEL}' is still enrolled.` } : { passed: true }
      ),
      "elena-totp-kept": withUser(async (ctx, uid) =>
        types(await factorsOf(ctx, uid)).includes("smsotp") ? { passed: true } : { passed: false, detail: "Her SMS factor was working: it shouldn't have been removed." }
      ),
      "elena-audited": withUser(async (ctx, uid) => {
        const e = listAudit(ctx.tenantId).find((a) => a.phase === "executed" && a.action === "delete_factor" && a.userId === uid && a.at >= ctx.session.startedAt);
        if (!e) return { passed: false, detail: "No executed removal for her in the helpdesk log. Use MFA Rescue, so the change is recorded." };
        if (e.ticket !== "INC-1187") return { passed: false, detail: `The log shows ticket ${e.ticket}; Elena's ticket is INC-1187.` };
        if (!e.verification?.startsWith("Called back")) return { passed: false, detail: "Record the callback as the verification method." };
        return { passed: true };
      }),
    },
  },
};

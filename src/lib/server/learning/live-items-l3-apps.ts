/**
 * L3 live labs, applications (docs/LIVE-LEARNING-PLAN.md §2 Group C).
 *
 * Start plants a broken `vs-learn-` application on the learner's tenant through
 * the documented POST /v1.0/applications, using the same request builder as the
 * App Wizard. Checks read that one application back (GET /v1.0/applications/{id})
 * and grade the fix with the same rules as practice; the tenant's own apps are
 * never read or graded. Finish asks before deleting it.
 */
import type { LiveCheckContext, LiveItem, LiveSeedContext } from "@/lib/server/learning/live-engine";
import { buildVerifyApplicationPayload, createInitialWizardState } from "@/lib/wizard-presets";
import { appAuthConfig, fapiChecklist } from "@/lib/oauth/readiness";
import { EXPENSE_CORRECT_REDIRECT, NAMEID_EMAIL_URN } from "@/lib/server/sandbox/lab-apps";
import { legacyAdditionalConfig } from "@/lib/server/sandbox/oauth-app";
import type { VerifyDirectoryAttribute } from "@/lib/types";

type Json = Record<string, unknown>;
type Result = { passed: boolean; detail?: string };
const pass = (detail?: string): Result => ({ passed: true, ...(detail ? { detail } : {}) });
const fail = (detail: string): Result => ({ passed: false, detail });
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const truthy = (v: unknown) => v === true || v === "true";

const APP_ENDPOINTS = ["applicationCreate", "applicationGet", "applicationUpdate", "applicationDelete"] as const;

/** POSTs an app and tracks it before anything else can fail. */
async function plantApp(ctx: LiveSeedContext, role: string, body: Json): Promise<void> {
  const res = await ctx.send<Json>("POST", "/v1.0/applications", body);
  const self = String(obj(obj(res.data)._links).self && obj(obj(obj(res.data)._links).self).href);
  const id = String(obj(res.data).id ?? "") || (res.location ?? "").split("/").pop() || (self.split("/").pop() ?? "");
  if (!id) throw new Error("The tenant created the application but didn't return its id.");
  ctx.track({ kind: "application", id, name: String(body.name), role });
}

function oidcBody(name: string, mutate: (p: Json) => void, opts: { redirectUris: string[]; isPublic?: boolean }): Json {
  const c = createInitialWizardState("nextjs-fullstack");
  c.appName = name;
  c.description = "Verify Studio live lab. Safe to delete.";
  c.isPublicClient = opts.isPublic ?? false;
  c.redirectUris = opts.redirectUris;
  const body = buildVerifyApplicationPayload(c);
  mutate(obj(obj(body.providers).oidc));
  return body;
}

/** The planted app, read back. A missing app fails with the practice wording. */
async function planted(ctx: LiveCheckContext, role: string): Promise<{ app?: Json; gone?: Result }> {
  const r = ctx.session.seeded.find((x) => x.role === role);
  if (!r) return { gone: fail("Start the lab first.") };
  try {
    const app = await ctx.get<Json>(`/v1.0/applications/${encodeURIComponent(r.id)}`);
    return { app: { ...app, id: r.id, name: r.name } };
  } catch (e) {
    if ((e as { status?: number }).status === 404) return { gone: fail(`'${r.name}' is no longer on your tenant. Restart the lab; deleting it doesn't fix sign-in.`) };
    throw e;
  }
}

const oidcProps = (app: Json) => obj(obj(obj(app.providers).oidc).properties);
const samlProps = (app: Json) => obj(obj(obj(app.providers).saml).properties);

const onApp =
  (role: string, fn: (app: Json) => Result) =>
  async (ctx: LiveCheckContext): Promise<Result> => {
    const { app, gone } = await planted(ctx, role);
    return app ? fn(app) : gone!;
  };

const fapiPasses = (...ids: string[]) =>
  onApp("payments", (app) => {
    const cfg = appAuthConfig(app);
    if (!cfg) return fail("The planted app has no OIDC settings.");
    const bad = fapiChecklist(cfg).filter((i) => ids.includes(i.id) && i.status !== "pass");
    return bad.length ? fail(bad.map((i) => i.label).join("; ") + ".") : pass();
  });

async function attributeId(ctx: LiveSeedContext | LiveCheckContext, name: string): Promise<string | undefined> {
  const data = await ctx.get<Json | Json[]>("/v1.0/attributes");
  const list = (Array.isArray(data) ? data : ((data as Json).attributes as Json[] | undefined) ?? []) as Json[];
  const a = list.find((x) => x.name === name);
  return a ? String(a.id) : undefined;
}

export const L3_APP_ITEMS: Record<string, LiveItem> = {
  "lab-ropc-app": {
    endpoints: [...APP_ENDPOINTS],
    creates: ["One OIDC application (vs-learn-…) that allows the password (ROPC) grant"],
    ticket:
      "SEC-311 · The posture review flagged an application that collects users' passwords directly: it's the vs-learn-ropc-app-… app Studio just planted on your tenant. Take it out of service.",
    steps: [
      { text: "Run the Posture Auditor on your tenant and find the critical app finding for the vs-learn app.", href: "/posture" },
      { text: "Confirm which grant makes it critical." },
      { text: "Take it out of service: delete it, or turn the password grant off (Edit → hardening). In production, agree a migration with the app owner first." },
      { text: "Run the check." },
    ],
    checks: [{ id: "no-ropc-apps", label: "The planted application no longer accepts the password grant (or is gone)" }],
    seed: async (ctx) =>
      plantApp(
        ctx,
        "ropc-app",
        oidcBody(ctx.name(), (o) => void (obj(obj(o.properties).grantTypes).ropc = "true"), { redirectUris: ["https://legacy-portal.example.com/callback"] })
      ),
    liveChecks: {
      "no-ropc-apps": async (ctx) => {
        const { app } = await planted(ctx, "ropc-app");
        if (!app) return pass("The application was removed.");
        return truthy(obj(oidcProps(app).grantTypes).ropc) ? fail(`'${String(app.name)}' still allows the password grant.`) : pass("The password grant is off.");
      },
    },
  },

  "lab-redirect-mismatch": {
    endpoints: [...APP_ENDPOINTS],
    creates: ["One OIDC application (vs-learn-…) registered with the old domain's callback"],
    ticket: `INC-4471 · Since the Expense Portal moved to expenses.acme.com, 'Sign in' shows a Verify error page. Studio planted the app on your tenant as vs-learn-redirect-mismatch-…. The app team says their callback is ${EXPENSE_CORRECT_REDIRECT}.`,
    steps: [
      { text: "Open the hub, find the vs-learn-redirect-mismatch app, click Edit and read its registered redirect URIs.", href: "/" },
      { text: "Compare them, character by character, with the callback the app team gave you." },
      { text: "Replace the old URI with the exact new one. Don't add a wildcard or keep the old domain 'just in case'." },
      { text: "Run the check." },
    ],
    seed: async (ctx) => plantApp(ctx, "expense", oidcBody(ctx.name(), () => undefined, { redirectUris: ["https://expenses.acme-corp.com/callback/"] })),
    liveChecks: {
      "expense-redirect-exact": onApp("expense", (app) => {
        const uris = (oidcProps(app).redirectUris as string[] | undefined) ?? [];
        return uris.includes(EXPENSE_CORRECT_REDIRECT)
          ? pass()
          : fail(`Registered: ${uris.join(", ") || "(none)"}. The app sends ${EXPENSE_CORRECT_REDIRECT}, and Verify compares the whole string.`);
      }),
      "expense-no-stale-or-wildcard": onApp("expense", (app) => {
        const bad = ((oidcProps(app).redirectUris as string[] | undefined) ?? []).filter((u) => u.includes("*") || u.includes("acme-corp.com") || u.startsWith("http:"));
        return bad.length ? fail(`Remove: ${bad.join(", ")}. Old, wildcard or plain-http URIs are places a stolen code could be sent.`) : pass();
      }),
    },
  },

  "lab-wrong-nameid": {
    endpoints: [...APP_ENDPOINTS, "attributesList"],
    creates: ["One SAML application (vs-learn-…) sending a persistent NameID from uid"],
    ticket:
      "INC-4519 · Payroll SaaS (planted on your tenant as vs-learn-wrong-nameid-…): everyone gets 'user not found' after SSO. PayCo confirms they receive a valid, signed SAML response. Their guide says: 'NameID must be the user's work email address.'",
    steps: [
      { text: "On the hub, open the vs-learn-wrong-nameid app → Edit and read the SAML subject NameID.", href: "/" },
      { text: "Compare it with what PayCo's guide asks for." },
      { text: "Change the format and the source attribute. Leave signing alone: PayCo says the signature is fine." },
      { text: "Run the check." },
    ],
    seed: async (ctx) => {
      const uid = await attributeId(ctx, "uid");
      const c = createInitialWizardState("custom-saml");
      Object.assign(c, {
        protocol: "saml",
        appName: ctx.name(),
        companyName: "PayCo",
        description: "Verify Studio live lab. Safe to delete.",
        nameIdFormat: "persistent",
        signResponse: true,
        providerId: `https://sso.payco.example/saml/${ctx.name()}`,
        acsUrl: `https://sso.payco.example/saml/${ctx.name()}/acs`,
      });
      const attrs = uid ? ([{ id: uid, name: "uid", description: "", schemaAttributeName: "uid" }] satisfies VerifyDirectoryAttribute[]) : [];
      await plantApp(ctx, "payroll", buildVerifyApplicationPayload(c, attrs));
    },
    liveChecks: {
      "payroll-nameid-email": async (ctx) => {
        const { app, gone } = await planted(ctx, "payroll");
        if (!app) return gone!;
        const p = samlProps(app);
        const email = await attributeId(ctx, "email");
        const formatOk = p.defaultNameIdFormat === NAMEID_EMAIL_URN;
        const sourceOk = email !== undefined && String(p.ici_reserved_subjectNameID ?? "") === email;
        return formatOk && sourceOk
          ? pass()
          : fail(`NameID format is ${String(p.defaultNameIdFormat ?? "(unset)")}${sourceOk ? "" : ", and it isn't taken from the email attribute"}. PayCo needs the emailAddress format with the email attribute.`);
      },
      "payroll-still-signed": onApp("payroll", (app) =>
        truthy(samlProps(app).signAuthnResponse) ? pass() : fail("Response signing was turned off. The NameID problem had nothing to do with signing; turn it back on.")
      ),
    },
  },

  "lab-fapi-payments": {
    endpoints: [...APP_ENDPOINTS],
    creates: ["One OIDC application (vs-learn-…) copied from a legacy portal: implicit and password grants, no PKCE, no PAR or DPoP"],
    ticket:
      "SEC-2207 · The bank's security review rejected our Payments API client (planted on your tenant as vs-learn-fapi-payments-…): 'not FAPI 2.0'. Make it pass without breaking user sign-in.",
    steps: [
      { text: "Open the vs-learn-fapi-payments app in the readiness view and read each failed item.", href: "/passkey" },
      { text: "Turn off the grants FAPI rejects. Keep the authorization code grant." },
      { text: "Require PKCE and pushed authorization requests." },
      { text: "Bind tokens with DPoP and use key-based client authentication on the /oauth2 endpoint." },
      { text: "Shorten the access-token lifetime, then apply the changes." },
    ],
    seed: async (ctx) =>
      plantApp(
        ctx,
        "payments",
        oidcBody(
          ctx.name(),
          (o) => {
            const props = obj(o.properties);
            Object.assign(obj(props.grantTypes), { implicit: "true", ropc: "true" });
            props.additionalConfig = legacyAdditionalConfig();
            o.requirePkceVerification = "false";
          },
          { redirectUris: ["https://payments.example.com/callback"] }
        )
      ),
    liveChecks: {
      "fapi-grants": fapiPasses("no-implicit", "no-ropc"),
      "fapi-code-flow": onApp("payments", (app) => {
        const cfg = appAuthConfig(app);
        if (!cfg?.grants.authorizationCode) return fail("Keep the authorization code grant: users still have to sign in.");
        return cfg.isPublic ? fail("FAPI 2.0 needs a confidential client: keep the client credential.") : pass();
      }),
      "fapi-pkce-par": fapiPasses("pkce", "par"),
      "fapi-sender-constrained": fapiPasses("bound", "client-auth"),
      "fapi-endpoint": fapiPasses("endpoint", "lifetime"),
    },
  },
};

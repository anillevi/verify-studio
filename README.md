# Verify Studio — Module 1: OIDC / SAML App Onboarding Wizard & Token X-Ray

A local-first developer & admin GUI workbench built strictly for **IBM Verify (SaaS)** (`https://<tenant>.verify.ibm.com`).

> **Scope:** Verify Studio targets **IBM Verify (SaaS)** only (Cloud Directory, OIDC/SAML SaaS Applications API, API Clients). It intentionally excludes IBM Verify Access (ISVA / ISAM) concepts.

## Features

- **Tenant Connection Manager & Demo Mode (`/`)**
  - Manage multiple Verify SaaS tenants (`Dev`, `Stage`, `Prod`) with credentials stored encrypted (AES-256-GCM) in `.verify-workbench/tenants.json` using a local key in `.env.local` (both gitignored). `client_secret` values are never sent to the browser.
  - Built-in **Demo Mode** (`demo.verify.ibm.com`) with pre-populated apps, Cloud Directory attributes, an in-process RS256 JWKS signing keypair, and sample OIDC/SAML tokens so every screen works immediately without live credentials.
  - Local Next.js API proxy (`/api/verify/*`) with server-side `client_credentials` token caching (auto-refreshing 60s before expiry) and transparent Verify `messageId`/`messageDescription` error passthrough.
- **Progressive Educational Layer**
  - **Standard vs. Guided Mode** toggle in the top header (`Standard` default, persisted in `localStorage`).
  - Click/focus-triggered **`?` Concept Popovers** beside protocol fields (`PKCE`, `code_verifier`, `nonce`, `state`, `JWKS`, `kid`, `ACS URL`, `Entity ID`, `NameID`, `SP-Initiated`, `Front-Channel vs. Back-Channel`, `Opaque vs. JWT`, `Entitlements`).
  - Non-blocking **Protocol Reference Drawer** (`Cmd+/` or Book icon) with OIDC vs. SAML comparison, JWT/SAML claim cheat sheet, and IBM Verify SaaS troubleshooting gotchas.
- **Module 1A — OIDC / SAML App Onboarding Wizard (`/wizard`)**
  - 4-step workflow with stack presets (React/Vite SPA, Next.js Full-Stack, Spring Boot, Python/FastAPI, M2M, Custom OIDC, Custom SAML 2.0, AWS IAM Identity Center).
  - Cloud Directory attribute mapping builder (`GET /v1.0/attributes`), Entitlements guardrails, live `POST /v1.0/applications` JSON & `cURL` preview, one-time secret reveal, auto-generated starter code + `.env`, and one-click **Test in Token X-Ray →** handoff.
- **Module 1B — Token X-Ray Debugger (`/xray`)**
  - **Live OIDC Flow Runner:** Auto-generates PKCE `code_verifier`/`code_challenge` (`S256`), `state`, and `nonce`, runs `/authorize` → `http://localhost:10100/api/xray/callback` → `/token` → `/userinfo`, and animates the 3-party dance in a collapsible **Protocol Sequence Diagram**.
  - **Manual Paste / Offline Inspector:** Decodes raw JWTs, opaque tokens, and Base64/deflated/XML SAML 2.0 assertions with quick sample buttons, live JWKS signature verification via `jose`, Claim-to-Source mapping table, and Verify SaaS Diagnostics.

---

## Creating an API Client in IBM Verify (SaaS)

To connect a live IBM Verify tenant:

1. Sign in to your Verify Admin Console: `https://<your-tenant>.verify.ibm.com/ui/admin`.
2. Navigate to **Security → API access** and click **Add API client**.
3. Give the client a name (e.g., `Verify Studio Local`) and enable these permissions:
   - **`Manage applications`** *(required to list and provision OIDC/SAML apps via `/v1.0/applications`)*
   - **`Read attributes`** *(required to load Cloud Directory attributes via `/v1.0/attributes`)*
   - *(Optional)* `Read applications` if you only want read-only inspection without provisioning.
4. Click **Save**, then open the newly created API client to copy its **Client ID** and **Client Secret**.
5. In Verify Studio, click **Add Verify Tenant**, enter your Tenant Base URL (`https://<your-tenant>.verify.ibm.com`), Client ID, and Client Secret, and click **Test Connection**.

> **Live OIDC Testing Tip:** To run Live OIDC Flows in Token X-Ray against a real Verify app, include `http://localhost:10100/api/xray/callback` in that application's **Redirect URIs** list (the Onboarding Wizard includes this automatically by default) and ensure your test user is entitled to the app.

---

## Security model (Phase 0)

- **Loopback only:** the dev/start scripts bind to `127.0.0.1:10100`.
- **Local API guard** (`src/middleware.ts` → `src/lib/server/request-guard.ts`): rejects non-localhost `Host` headers (DNS rebinding), cross-origin / cross-site requests (CSRF), non-JSON write bodies, and non-browser writes without the local API token.
- **Local API token:** generated on first run at `.verify-workbench/api-token` (mode 600). The MCP stdio bridge reads it automatically; HTTP MCP clients send it as `x-verify-studio-token`.
- **Tenant URL allow-list** (`src/lib/tenant-url.ts`): `https` only, on `*.verify.ibm.com`, `*.ice.ibmcloud.com` or `*.ibmcloudsecurity.com`. Add vanity domains with `VERIFY_STUDIO_ALLOWED_TENANT_HOSTS=login.acme.com,*.idp.acme.com`.
- **Verify API manifest** (`src/lib/verify-api/manifest.ts`): endpoints, entitlements and doc links, each marked verified or unverified.

## Learning mode (Phase 1)

- **Practice tenant:** Demo mode now runs on a stateful fake IBM Verify API (`src/lib/server/sandbox/`) that uses the same code path as a live tenant, so what you learn carries over. Load a named scenario (for example `locked-out-user`) with `POST /api/sandbox {"scenarioId": "..."}`.
- **Learn** (`/learn`): *Verify Admin 101* has missions, break/fix labs and a quiz. Do the work in the real modules; **Check my work** grades it against the practice tenant. Progress, hints and the spaced-review queue stay in your browser, and **Export progress** downloads a JSON report.
- **Explain this call:** open the API Activity log (`Cmd+J`) and expand a call to see what it does, the entitlement it needs and its IBM doc page.

## API clients & permissions (Phase 2.1)

On the Workbench hub, **API clients & permissions** lists every API client with its entitlements and IP filter.
- **Why 403?** pick a client and a task. It shows which Verify call would be refused and which entitlements would allow it, from each endpoint's IBM doc page.
- **Least-privilege builder** pick tasks, get the smallest entitlement set and the exact `POST /v1.0/apiclients` body. Create it on the practice tenant, or on a live tenant after unlocking Safe Mode.

## App Wizard (Phase 2.2)

The wizard builds the `POST /v1.0/applications` body from IBM's documented schema and checks it before anything is sent. Step 4 shows a **dry run**: the calls that will be made, every setting, and findings such as "public client without PKCE" or "nobody will be able to sign in yet". On the hub, **Edit** changes an existing app's redirect URIs, who may sign in, or its SAML NameID. The *Connecting applications (SSO)* path on `/learn` has three labs built on these.

## Token X-Ray (Phase 2.3)

`/xray` runs a demo or live OIDC + PKCE flow, or inspects a pasted JWT or SAML response, and explains each claim and check. The sequence diagram steps through OIDC + PKCE or SAML 2.0 one message at a time. **Case files** (`/xray?case=nonce-replay`, `unknown-kid`, `clock-skew`, `missing-scope`) load a deliberately broken token for you to diagnose. They are the labs in the *Debugging tokens* path on `/learn`.

## Directory & SCIM filters (Phase 3.1)

`/directory` → **Filter tutor** builds a `GET /v2.0/Users` SCIM filter from rows (or you type one), explains it in plain English, flags mistakes before anything is sent (including Verify's rule that compare values must be quoted strings), and runs it read-only. The *Directory & SCIM* path on `/learn` has an audit-request lab built on it.

## Helpdesk MFA Rescue (Phase 3.2)

`/mfa-rescue` treats every MFA reset as a security change:
- **Verification:** the server refuses resets until you record how the caller was verified out of band and enter a ticket.
- **Two-step confirmation:** each action is previewed (exact request plus risk), then confirmed. Removing a last or only-strong factor needs the username typed.
- **Audit log:** every attempt is logged on the server; live entries go to `.verify-workbench/helpdesk-audit.jsonl`.
- **Learning:** factor types are explained in place, and the *Helpdesk MFA Rescue* path on `/learn` adds vishing drills and an audited-removal lab.

## HAR Autopsy (Phase 3.3)

`/har` reads a customer's browser capture without uploading it:
- **In the browser only:** parsing, analysis, SAML decoding and redaction all run in the page. The server only sees which practice case you opened and your answer.
- **Redacted export:** removes cookies, auth headers, codes and tokens wherever they appear (URLs, Referer, Location, bodies, HTML forms, base64 bodies) and email addresses, then checks nothing token-like remains before saving.
- **Learning:** *Case files* on the page, and the *Reading a customer HAR* path on `/learn`.

## Posture Auditor (Phase 4.1)

`/posture` checks a tenant read-only against a versioned rule catalogue (`src/lib/posture/rules.ts`):
- **Rules are data:** each has an id, version, severity, rationale, fix, console path and sources (IBM Verify API docs or RFC 9700). Rules that can't read their data are shown as *not checked*, never as passed.
- **Entitlements:** API client entitlements are classed by IBM's published table (`entitlement-catalog.ts`, verified 2026-12-17): can take over the tenant, reads secrets, changes things, or read-only. Ids not in the table are flagged and still treated by prefix.
- **History:** every scan is recorded (sandbox in memory; live tenants in `.verify-workbench/posture-history.jsonl`, mode 0600, last 50). The page shows the trend, the score change, and which findings were fixed.
- **Course "NHI hygiene" (`nhi-hygiene`):** a lab to cut an over-privileged CI client down to its job (checked by re-running the real rules) and a 5-question quiz.

**Identity & governance pillar.** The scan also reads identity sources, account lifecycle and data privacy (read-only) and scores what those modules' reviews find: readable identity-provider secrets, social sign-in that creates accounts for anyone, leavers who keep app accounts, campaigns that approve everything nobody reviewed, and privacy rules that are shadowed or ignore consent. Each finding links to the module that teaches the fix. If the API client can't read one of these areas, only those rules are skipped.

## Verify Sync (Phase 4.2)

`/sync` promotes configuration from one environment to another:
- **Snapshot files (GitOps):** one JSON file per environment, with sorted keys, resources keyed by name, and no ids, client IDs, secrets, owners or timestamps inside. Export from Dev, commit, review in a pull request.
- **Semantic diff:** compares after canonicalising and applying your environment mappings (for example the Dev host → the Prod host). Kinds a side can't read are "not compared", never "identical". Changes that weaken security (ROPC/implicit on, PKCE off, more entitlements, IP allow list removed) are flagged.
- **Dry-run plan, then gated apply:** the plan lists each documented call. Apply runs only selected steps, needs weaker steps accepted by name and the tenant's name typed, re-reads the target and refuses if it changed, never deletes, stops at the first failure, and is audited (`.verify-workbench/sync-audit.jsonl`). Safe Mode blocks apply on live tenants. Applications and API clients are written; access policies and attributes are compared only.
- **Course "Change management" (`change-management`):** a mission (promote a new app), two labs (a Dev shortcut that mustn't ship; a Prod hotfix a blind copy would undo) and a 5-question quiz, on the `promotion-drift` and `prod-hotfix` scenarios.

## Flow Linter (Phase 4.3)

`/flows` reads IBM Verify **Flow designer** models and checks them before you publish:
- **Real API and format:** `GET /v1.0/config/models` and `GET /v1.0/config/models/{reference}?includeModelData=true&showErrors=true` (readFlows or manageFlows). Exported files (`{ reference, propertiesSchemaVersion, model: [tasks] }`, the format the Flow designer imports and IBM's [sample flows](https://github.com/IBM-Security/verify-saas-resources/tree/main/flows) use) are linted entirely in the browser. BPMN is refused (IBM is deprecating it). A tenant without the feature gets a clear "not subscribed" hint.
- **Graph view:** tasks laid out by their path from Start, with default branches, unreachable tasks, dangling connections and findings marked. Keyboard accessible; click a task to see its inputs and CELx statements.
- **Rule catalogue (`src/lib/flows/rules.ts`):** 16 versioned rules with sources, grouped as *blocks publish* (one Start, every task connected, no dangling ids, unique names), reliability (unreachable, no default branch, server-only loops, unchecked `hc.*` calls), security (credentials in the model, data sent to webhook.site-style sites, plain http, open redirects from request values, sessions minted without a factor check, traces that dump tokens) and portability (tenant-specific ids, unknown task types). The tenant's own `showErrors` validation is shown next to them.
- **Compare:** diff two versions by task id (layout ignored), with the findings each version fixed or introduced. Edits in the JSON editor are linted and diffed as you type.
- **Writes:** none on live tenants. On the practice tenant the editor can save (`PUT`, multipart) and publish a model, to finish a lab.
- **Course "Identity orchestration basics" (`orchestration-basics`):** a mission (read a flow as a graph), two labs (a flow that won't publish; a security review of a partner login with an open redirect and a debug call) and a 5-question quiz. Checks re-run the real rules and fail an over-fix that deletes needed tasks.

## Attribute Function Playground (Phase 5.1)

`/attribute-functions` (was `/celx`) teaches the expressions Verify uses to compute attributes and SSO claims:
- **Real language:** Google CEL with IBM's extensions, from IBM's "Attribute functions" page. `user` is the SCIM user; `idsuser` maps attribute names to string lists; `ctx.currentValue`, `requestContext` and `now` are there too. The old evaluator taught functions the tenant doesn't have (`idsuser.get`, `replace`, `trim`, `lowerAscii`, `groupIds`) and is gone.
- **Offline engine (`src/lib/attrfn/`):** tokenizer and parser, static checker, evaluator and the tenant's storage rules for each datatype. It matches **201 of 203** results recorded from a live tenant's preview (`src/lib/attrfn/__fixtures__/live-preview.json`), including the error codes (CSIBE2754E with the caret line, CSIBE2760E, CSIBE2742E) and the conversions (a number in a string attribute is stored as `"2.0"`).
- **Run on the tenant:** `POST /v1.0/attributequery/preview` (manageAttributes; stores nothing; IBM marks it deprecated). On a live tenant only expressions whose calls are all pure run, without unlocking Safe Mode. Anything that calls out (`hc.*`), writes (`createUser`, `updateUser`), uses session or cache, reads secrets or other users, signs, or isn't in IBM's list is refused, and so is anything that doesn't parse. The gate is enforced in `verifyAttributePreview` (not only the route), live users are previewed by uid so their data stays on the tenant, and every attempt is audited (length and call names only) in `.verify-workbench/attrfn-preview-audit.jsonl`.
- **Learn:** six claim-mapping recipes, three graded exercises (each checked on a full and a sparse user) and the function catalogue with what each function touches.
- **Writes:** saving to an attribute (`PUT /v1.0/attributes/{attrId}`) is for the practice tenant only (`VS_ATTRFN_LIVE_SAVE_DISABLED`).
- **Course "Attribute functions" (`attribute-functions`):** a mission, two labs (an HR claim that uses a function Verify doesn't have; roles that fail for a new hire with no groups) and a quiz. Checks run the engine for every practice user and fail over-fixes such as hard-coded values or calls out.

## Theme Studio (Phase 5.2)

`/themes` changes the sign-in, MFA and e-mail pages the way IBM documents (there's no theme editor in the console):
- **Real API:** `GET /v1.0/branding/themes`, `GET …/{themeId}?customized_only=` (zip), `GET`/`PUT …/{themeId}/{templatePath}` (multipart field `file`; manageTemplates). The old code uploaded CSS to `templates/common/styles.css`, a path the tenant doesn't use; colours now go to `common/page_components/default/page_style.css`, as in IBM's stylesheet guide.
- **Theme Linter (`src/lib/themes/`):** a dependency-free zip reader (traversal, encryption and zip-bomb limits), package parsing and 15 versioned rules: package layout, placeholders and IBM scripts a page needs, undefined labels, outside scripts and form actions on sign-in pages, new inline code and frames, WCAG contrast, `lang`, alt text, zoom and focus outlines. Rules compare against an index of IBM's master theme (985 files, 15 locales), so IBM's own package scores 100 with no findings.
- **Preview:** offline, in a `sandbox=""` iframe with `default-src 'none'`; scripts, links, frames, handlers and outside images are stripped first. The real test is IBM's `login?runtime=true&themeId=…` link.
- **Live saves (user's decision):** one file at a time, only with a Safe Mode unlock, refused while the file has critical or high findings, the master theme is never written, and the previous version is backed up to `.verify-workbench/theme-backups/`. Every attempt goes to `.verify-workbench/theme-audit.jsonl`.
- **Course "Branding and themes" (`branding-themes`):** a mission, two labs (a low-contrast partner button; a login page broken by a chat widget) and a quiz. Checks re-lint the practice tenant's files and fail over-fixes (deleting the brand rule, resetting the page).

## OAuth 2.1, FAPI 2.0 and passkeys (Phase 6.1)

`/passkey` now starts from what the tenant really offers:
- **Two endpoints:** every tenant serves `/oauth2` and the older `/oidc/endpoint/default`, each with its own public discovery document. On a live tenant (2026-12-18) only `/oauth2` advertised DPoP, signed request objects, the RFC 9207 `iss` parameter, token exchange and CIBA; the legacy one says `none` for DPoP. The readiness table (`GET /api/verify/protocol-lab/readiness`, read-only) compares both for 10 features, and the existing DPoP/PAR/exchange tabs now use `/oauth2` when it answers.
- **FAPI 2.0 checklist per app (`src/lib/oauth/readiness.ts`):** 9 checks from the FAPI 2.0 Security Profile §5.3.2 and §6.1 (endpoint, no implicit, no ROPC, PKCE, PAR, sender-constrained tokens, confidential client, key-based client auth, token lifetime), read from IBM's documented fields (`requirePkceVerification`, `grantTypes`, `additionalConfig.oidcv3`, `requirePushAuthorize`, `dpopBoundAccessTokens`, `certificateBoundAccessTokens`, `clientAuthMethod`).
- **Fixes:** a `hardening` edit kind on the existing app-edit route sets only those fields (grants can only be turned off). On live tenants it needs a Safe Mode unlock, like every other edit.
- **Explainers:** RAR (RFC 9396), WebAuthn Level 3 (passkey autofill, hybrid, `getClientCapabilities()` read from your browser) and Shared Signals/CAEP. Neither RAR nor an SSF endpoint was advertised by the tested tenant, and the UI says so.
- **Course "Modern auth" (`modern-auth`):** a mission (the two endpoints), the lab `fapi-payments` (get a copied Payments API client through a FAPI review without turning off sign-in) and a quiz.
- **FIDO2 relying parties:** the Passkey Inspector reads `GET /config/v2.0/factors/fido2/relyingparties` (needs readMFAMethods or manageMFAMethods) and shows each relying party's origins, accepted attestation types, credProtect level and whether metadata is required. The practice tenant serves two relying parties of its own, and its discovery documents follow a live tenant's layout.

## MCP server for AI agents (Phase 6.2)

`/mcp` and `/api/mcp` now follow MCP **2025-11-25** (also negotiates 2025-06-18 and 2025-03-26):
- **Protocol:** version negotiation and the `MCP-Protocol-Version` header (unsupported → 400), one message per POST, notifications → 202, SSE GET → 405, `instructions` at initialize. Tools have `title`, `outputSchema`, `structuredContent` (plus the same JSON as text) and annotations (`readOnlyHint`, `destructiveHint: false`, `idempotentHint`, `openWorldHint: false`). Names follow the spec's tool-name guidance.
- **Errors:** bad arguments are tool execution errors (`isError: true`) with a message the model can act on; an unknown tool is a JSON-RPC `-32602`. A tenant 403 names the entitlement the tool needs, quoted from IBM's API reference.
- **Permissions (your decision: off until enabled):** live tenants are off for agents until enabled on the MCP page; tools that return personal data (events, token inspection) need a second switch per tenant; tools can be switched off for everyone. The practice tenant is always on. Stored in `.verify-workbench/mcp-policy.json` (0600). `PUT /api/mcp/policy` only accepts the browser page, so the token-holding bridge can't enable tenants for itself.
- **Audit:** every `tools/call` (allowed, refused or failed) goes to `.verify-workbench/mcp-audit.jsonl` with tool, tenant, outcome, code and argument names, never values.
- **Authorization:** still the local token (the spec makes OAuth optional, and stdio servers take credentials from the environment). OAuth with IBM Verify as the authorization server is carried forward.
- **Bridge:** `scripts/verify-mcp-stdio.mjs` sends `Accept` and the negotiated `MCP-Protocol-Version`, and logs only to stderr.
- **Course "Securing AI agents" (`ai-agents`):** a mission (where limits are really enforced), the lab `agent-api-client` (make a copilot's admin-copied API client read-only and pinned, without breaking it, and see a refusal in the audit) and a quiz.

## Access Policy Simulator (Phase 7.1)

`/policies` answers "what would Verify decide for this sign-in?":
- **Reads** every policy with `GET /v5.0/policyvault/accesspolicy` (readAccessPolicies or manageAccessPolicies) and accepts both IBM shapes (the GET array and the documented POST object).
- **Evaluates** as IBM documents: first rule whose conditions are all true wins; alwaysRun rules are added and the most restrictive action applies; EQ all / NEQ none / IN one; MATCH / NOMATCH for IP lists, ranges and CIDR; time windows with time zones; factor lifetime; a policy needing a missing subscription is skipped with an MFA decision.
- **Honest about limits:** risk signals (new device, location history, adaptive access) show "can't simulate"; override actions carry a note because IBM doesn't define how they combine.
- **Draft editor:** reorder rules and flip operators, see the new result at once. Saving works on the practice tenant only; live tenants are simulate-only (`VS_POLICIES_LIVE_READ_ONLY`).
- **Course "Access policies":** a mission on reading policies, the lab `policy-rule-order` (admins skip MFA because of rule order, and an IP operator is backwards; over-fixes fail) and a quiz.

## Sign-in & Identity Sources (Phase 7.2)

`/identity-sources` reads `GET /v2.0/identitysources`, `GET /v1.0/identitysourcetypes` and `GET /v1.0/config/firstfactorpolicy` (readIdentitySources or manageIdentitySources) and shows:

- **Sign-in previews** for end users and administrators, built from `enabled`, `show_end_user` and `show_admin_user` (IBM adds both as `true` if not set). Social sources never appear for administrators; IBMid is for administrators only.
- **A review**: no enabled source, no administrator sign-in, secrets the API returns unmasked, social sources with JIT and no linking, disabled sources that still hold credentials.
- **Secrets stay on the server.** Property values are never sent to the browser; the table shows only whether each secret is masked.

Live tenants are read-only. On the practice tenant you can toggle enabled, show, JIT and linking flags. Course **Identity sources** (`/learn?path=identity-sources`) has the lab "Anyone with GitHub can sign up".

## Lifecycle & Access Reviews (Phase 7.3)

`/lifecycle` reads each app's account lifecycle (`GET /v1.0/applications/{id}`, manageAppAccessAdmin), its accounts (`/accounts?accountStats=true`), the last account sync, and certification campaigns (`GET /v2.0/campaigns`, manageAccessCertification). It shows:

- **A leaver simulator**: pick "access removed" or "disabled in Verify" and see, per app, whether the account is suspended, deleted after the grace period, or kept, with IBM's wording.
- **A review**: apps that provision but never deprovision, accounts with no owner (no adoption rule), and campaigns that approve unreviewed access at the end.
- **Accounts and owners** for apps that provision.

Live tenants are read-only, and campaigns show as "not available" when the tenant doesn't return a list. On the practice tenant you can enable deprovisioning, set an adoption rule, run account sync and change a campaign's end action. Course **Lifecycle** (`/learn?path=lifecycle`) has the lab "The contractor who left still has a CRM account".

## Data Privacy & Consent (Phase 7.4)

`/privacy` reads purposes, privacy rules, the policy's rule order (`GET /config/v1.0/privacy/policies/default`) and consent counts (readPurpose, readPrivacyPolicy, readPrivacyConsent). It shows:

- **A data usage approval simulator**: pick a purpose, place and the user's answer so far, and see which rule decides and why, rule by rule. It runs in the browser; the approval API is never called on a live tenant.
- **A review**: a catch-all rule placed before others, rules that ask for consent but decide Allow, pre-ticked opt-ins, expired or unused rules.
- **Purposes**, with whether a new version makes users re-consent, and **consent counts**. Consent records stay on the server.

Live tenants are read-only. On the practice tenant you can reorder the policy and change a rule's decision and opt-in default. Course **Privacy** (`/learn?path=privacy`) has the lab "Marketing emails to EU users who never opted in".

## Events & Reports (Phase 7.5)

`/events` is a guided query builder over `GET /v1.0/events` (readReports). Pick event types (none means IBM's default: management, sso and authentication), a management resource and a time range, and the page shows the exact API call. Each event is explained in plain words, e.g. "An API client (hr-sync-job) revoked entitlement …", with what its fields mean and which console report it feeds. Page through results with `search_after`.

Read-only everywhere. Live token and SSO events contain the issued `id_token`; Verify Studio removes it, token hashes, session ids and SAML assertions on the server. Course **Events** (`/learn?path=events`) has the lab "Who took away Marcus's CRM access?".

## Testing

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm test            # Vitest unit tests
npm run test:e2e    # Playwright + axe accessibility checks (uses installed Google Chrome; starts the dev server if needed)
```

## Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Start the local development server
npm run dev
```

Open [http://localhost:10100](http://localhost:10100).

- On first tenant save, Verify Studio automatically generates a 256-bit `VERIFY_STUDIO_ENCRYPTION_KEY` in `.env.local` and writes encrypted tenant profiles to `.verify-workbench/tenants.json`. Both paths are in `.gitignore`.
- To run a production build locally:

```bash
npm run build
npm run start
```

---

## Platform Architecture & Adding Future Tools

Verify Studio is structured as an extensible **IBM Verify (SaaS) Swiss-Army Knife** designed to complement (not clone) the Verify Admin Console:

- **Declarative Module Registry ([src/lib/modules.ts](file:///Users/anillevi/anillevi-git/verify-studio/src/lib/modules.ts)):** Single source of truth for sidebar navigation, Workbench Hub cards, `Cmd+K` search keywords, required IBM Verify API Client permissions, Verify Admin deep links, and multi-tenant / mutation flags.
- **Global `Cmd+K` Command Palette & Provider Bus:** Built into the shell with `registerCommandProvider()` so future tools (such as the Cloud Directory & Session Super-Console) can plug live user/session lookups straight into `Cmd+K`.
- **Server-authoritative Read-Only Safe Mode:** every live tenant is read-only by default. Writes require a time-boxed unlock with a reason (`POST /api/safe-mode`), held in server memory and enforced centrally in `verifyApiRequest()` (`src/lib/server/safe-mode.ts`). Client headers cannot bypass it. A time-boxed unlock (1–60 minutes) lives only in memory, so restarting Studio re-locks it. For a tenant you own, such as a personal dev tenant, the unlock dialog also offers **Until I lock it again**: it still needs a reason (and the tenant's name for Prod), is stored in `.verify-workbench/safe-mode.json` (0600) so it survives restarts, shows as "Write OK · until locked" in the top bar, and stays until you click it to lock. Deleting the tenant profile clears it. Every other gate (typed confirmations, finding checks, MCP permissions) still applies.
- **Live API Activity Inspector (`Cmd+J`):** Every tool using `studioFetch()` streams proxied IBM Verify REST calls (method, upstream endpoint, HTTP status, millisecond latency) into a non-blocking session log.
- **Typed Inter-Module Handoff Bus:** Passes apps, tokens, or user identifiers cleanly between modules (e.g., Workbench Apps → Token X-Ray, Wizard → Token X-Ray).

To drop in a new tool (e.g., Verify Sync, MFA Rescue Kiosk, Theme Studio, Passkey Sandbox, Flow Linter, or Attribute Function Playground):
1. Add your Next.js App Router page at `src/app/<tool>/page.tsx` and API route(s) under `src/app/api/verify/<tool>/route.ts` using `verifyApiRequest()` + `isSafeModeBlocked()`.
2. Use `studioFetch()` on the client so Safe Mode and `Cmd+J` telemetry work automatically.
3. Flip `status: "active"` for the module in `src/lib/modules.ts`.


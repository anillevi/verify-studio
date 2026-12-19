# Verify Studio — Improvement Roadmap

> Goal: evolve Verify Studio from an LLM-generated "Swiss-army knife" into a **trustworthy configuration workbench _and_ a structured learning environment** for administrators who are new to IBM Verify (SaaS).
>
> Principle: *every screen should both do the job and teach the job.* Each module ships with tooling, tests, verified API facts, and a learning path.

---

## 1. Current state (baseline review)

### 1.1 What exists
- Next.js 15 (App Router, Turbopack), React 19, Tailwind 4, Radix UI, `jose`, `fast-xml-parser`. ~31.5k lines of TS/TSX.
- 12 modules registered in `src/lib/modules.ts`: App Wizard, Token X-Ray, HAR Autopsy, Verify Sync, Posture Auditor, MCP Server, Directory Console, MFA Rescue, Theme Studio, OAuth 2.1 & Passkey Lab, Flow Linter, CELx Playground.
- Platform pieces: tenant store (AES-256-GCM, `.verify-workbench/tenants.json`, key in `.env.local`), server-side `client_credentials` token cache, `studioFetch()` + `Cmd+J` API activity drawer, `Cmd+K` command palette, inter-module handoff bus, built-in Demo tenant.
- Educational seeds: Standard/Guided toggle, 42 concept popovers (`src/lib/concepts.ts`, used in 15 components), Protocol Reference Drawer, per-route guides (`src/lib/module-guides.ts`, ~1000 lines).
- `tsc --noEmit` passes with 0 errors.

### 1.2 Key findings

| Sev | Finding | Evidence |
|---|---|---|
| **Critical** | **Repo not under version control.** Only `README.md` is committed; all of `src/` is untracked. | `git status` |
| **Critical** | **Safe Mode depends on the client.** The server blocks writes only when the request *carries* `x-verify-safe-mode: true`, so a request without that header can write to Prod. | `src/lib/server/verify-client.ts` `isSafeModeBlocked`, `src/lib/studio-fetch.ts:112` |
| **Critical** | **No CSRF / origin protection on localhost APIs.** Any web page the admin visits can send requests to `http://localhost:10100/api/*`, including `/api/mcp` and mutating directory/MFA/app routes. No Origin check, session token or content-type enforcement. | `src/app/api/**` |
| **High** | **Secrets can be sent to arbitrary hosts.** `normalizeTenantUrl` accepts any `http(s)` URL; `test-connection` and the token fetch will POST `client_secret` to it. | `src/lib/utils.ts:48`, `src/app/api/verify/test-connection/route.ts` |
| **High** | **Incorrect or inconsistent Verify API facts** (see 1.3). This is especially harmful for a teaching tool. | grep of `src/` |
| **Medium** | **Demo logic woven through live code.** About 300 `isDemo` / demo references in 46 files, so demo and live behaviour drift apart. | `src/app/api/**`, `src/lib/server/demo-crypto.ts` |
| **Medium** | **Monolithic components** of 1,000–1,700 lines (wizard, HAR, tenants, directory, X-Ray, passkey) and a 1,463-line `har-analyzer.ts`. | `wc -l` |
| **Medium** | **Zero automated tests**; no CI. | — |
| **Medium** | ~~**MCP server pinned to protocol `2024-11-05`.**~~ Fixed in 6.2. The current spec revision is `2025-11-25`, which adds auth server discovery, incremental scope consent, tool-name guidance, icons and Client ID Metadata Documents. | `src/lib/server/mcp-handler.ts:27` |
| **Low** | Learning content is hard-coded TS, with no per-claim source citations, no progress tracking, no assessment and no scenarios. | `module-guides.ts`, `concepts.ts` |
| **Low** | The UI and README still say "IBM Security Verify"; the product is now branded **IBM Verify**. | README, guides |

### 1.3 API fact-check (against docs.verify.ibm.com)

| Used in code | Status | Correct / note |
|---|---|---|
| `/v1.0/applications`, `/v1.0/attributes`, `/v1.0/events`, `/v2.0/factors`, `/v2.0/Users`, `/v2.0/Groups`, `/v1.0/apiclients` | ✅ Area confirmed | Paging uses `pagination=` (HTML-encoded, max 1000); verify the code honours it. |
| `/v5.0/policy/auth`, `/v2.0/policy/access`, `/v1.0/policy/access` (3 different paths!) | ❌ Wrong / inconsistent | Access policies: **`/v5.0/policyvault/accesspolicy`** (docs: *createaccesspolicy*) |
| `/v1.0/functions` | ❌ Wrong | Attribute functions: **`/v1.0/attributefunctions`** (docs: *attributes* reference) |
| `/v1.0/flows` vs `/v1.0/workflows` | ✅ Resolved (4.1) | Neither: Flow Designer models are **`/v1.0/config/models`** (`readFlows` / `manageFlows`). A tenant without the feature answers 403 `CSIBZ0098E`. The export format is still unconfirmed, because the test tenant has no Flow Designer. |
| `/v1.0/branding/themes/...` | ✅ Verified (5.2, L4) | Register a theme (multipart; the id is returned only in `Location`), read a file at `/v1.0/branding/themes/{themeId}/{templatePath}`, and deregister it. All checked on the live test tenant. |
| `/v1.0/endpoint/default/grants` | ⚠️ Unverified | Replaced by **`/v1.0/appgrants`** (doc slug `readgrants`), which hasn't been confirmed against IBM's docs or a tenant yet. |
| `/oidc/endpoint/default/*` vs `/v1.0/endpoint/default/*` | ⚠️ Both used | Both exist historically; standardise on discovery-document URLs rather than hard-coding. |
| "CELx" expression language | ✅ Verified (5.1) | It's CEL with IBM's extensions. The home-grown evaluator was replaced by an engine that matches 201/203 recorded live-tenant preview results. |
| Permission names (e.g. "Read access policies", "Manage authenticators") | ◑ Half verified | The API **ids** come from IBM's `createapiclient` table (151 ids), and the tenant rejects unknown ones with `CSIAB3718E`. The matching **labels** in the Admin Console are still unverified. |

**Verify capabilities with no coverage today** (from the API index and changelog): Lifecycle & governance (recertification campaigns, access requests, provisioning/reconciliation), Data privacy & consent, Identity sources & sign-in options, Developer portal, Adaptive access / risk, device policy conditions, OIDC CORS domain management, MFA activity reports.

---

## 2. Target architecture

```
┌──────────────────────── UI (Next.js App Router) ────────────────────────┐
│  Module pages (thin)  ─►  feature components  ─►  shared hooks          │
│  Learning layer: Guided overlays · Missions · Labs · Quiz · Tutor       │
└──────────────┬──────────────────────────────────────────────────────────┘
               │ studioFetch (session token + Origin + JSON)
┌──────────────▼──────────────── Local API (route handlers) ──────────────┐
│ guard(): origin check · CSRF token · tenant allow-list · Safe Mode (srv) │
│ VerifyClient (typed, Zod-validated, paging, retry, rate-limit aware)     │
└──────────────┬──────────────────────────────┬───────────────────────────┘
               │ live                         │ sandbox
        *.verify.ibm.com              Mock tenant (MSW handlers + scenario
                                      fixtures — same contract as live)
```

Cross-cutting assets:
- **`src/lib/verify-api/manifest.ts`**: single source of truth for every endpoint, method, required permission, admin-console path, doc URL and `verifiedAt` date. Code, guides, the Posture Auditor and the MCP server all import from it.
- **`content/`** (MDX): concepts, module guides, missions, labs and quizzes, with front-matter for sources, level and prerequisites.
- **Learner store** (local, `.verify-workbench/learning.json` + IndexedDB): progress, badges and spaced-repetition schedule. Exportable.

---

## 3. Phased plan

Each phase has an **exit criterion**. Modules are done **one at a time** using the same *Module Upgrade Checklist* (§4).

### Phase 0 — Safety & truth foundation ✅ (done on branch `feat/phase0-hardening`)

**Status:**
- ✅ Baseline committed (`chore/baseline-import`).
- ✅ Server-authoritative Safe Mode: read-only by default, time-boxed unlock with a reason, enforced in `verifyApiRequest()`; unlock dialog in the UI.
- ✅ Local API guard: loopback Host, Origin/Sec-Fetch-Site checks, JSON-only writes, local API token for non-browser clients (MCP bridge updated); dev/start bound to 127.0.0.1.
- ✅ Tenant URL allow-list (+ discovered OIDC endpoints must stay on the tenant host).
- ✅ Verify API manifest; fixed paths: access policies → `/v5.0/policyvault/accesspolicy`, attribute functions → `/v1.0/attributefunctions`, OIDC grants → `/v1.0/appgrants` (docs mark it deprecated).
- ✅ Vitest (52 unit tests), Playwright (19 E2E: smoke for all 13 routes, CSRF/guard, Safe Mode UI), GitHub Actions CI.
- ✅ UI copy renamed to "IBM Verify".
- ⏭ Carried forward: `npm audit` reports a high-severity postcss advisory bundled in next@15 (fix = Next 16 upgrade); route handlers still contain demo branches (Phase 1A); remaining unverified manifest entries (apps, attributes, SCIM, themes list, flows, FIDO2 RPs); MCP protocol upgrade (Phase 6.2).

Original plan:
1. **Version control**: commit the current tree on a feature branch; add `.gitattributes`; keep secrets ignored (already done).
2. **Server-authoritative Safe Mode**: Safe Mode is stored *server-side* per tenant. Writes are denied unless the tenant is explicitly unlocked, with a TTL (e.g. 15 min) and a reason. Prod is always locked by default. Remove reliance on the client header.
3. **Local API hardening** (`src/lib/server/guard.ts`):
   - Per-launch random session token (cookie `SameSite=Strict` + header double-submit).
   - Reject requests whose `Origin`/`Host` isn't `localhost:10100`; require `Content-Type: application/json`.
   - Apply to `/api/mcp` too; the stdio bridge uses the token from a local file.
   - Bind dev/start to `127.0.0.1`.
4. **Tenant URL allow-list**: `https://*.verify.ibm.com` (plus `*.ice.ibmcloud.com` if needed) and explicitly user-confirmed vanity domains. HTTPS only. Re-validate on every request.
5. **Verify API manifest** (§2): fix the wrong paths in §1.3, unify policy/flow/grant paths, and add `verifiedAt` and doc links.
6. **Test & CI baseline**: Vitest (lib), Playwright smoke test per route (demo tenant), `tsc`, ESLint (flat config), `npm audit`; GitHub Actions.
7. **Rename** to IBM Verify branding in UI copy.

**Exit:** a security test proves a cross-origin POST is rejected, a Prod write without unlock is rejected, the manifest is used everywhere, and CI is green.

### Phase 1 — Platform: sandbox tenant + learning engine 🟡 (core done on branch `feat/phase1-sandbox-learning`)

**Status (core delivered):**
- ✅ **Practice tenant**: `src/lib/server/sandbox/` contains one fake Verify API (`fake-verify-api.ts`) behind `verifyApiRequest`, so demo mode takes the same code path as a live tenant. It covers apps, API clients, policies, events, attributes, themes, flows, SCIM Users/Groups, grants and factors. The per-route `isDemo` branches in the Verify REST routes are removed.
- ✅ **Scenarios with a deterministic seed**: `healthy`, `demo-classic`, `locked-out-user`, `lost-mfa-device`, `ropc-enabled-app`, `overprivileged-api-client`. `GET/POST /api/sandbox` lists and resets them.
- ✅ **Learning engine**: `/learn` hosts *Verify Admin 101*, with 2 missions, 3 break/fix labs and a 5-question quiz. Auto-checks are graded on the server against practice-tenant state (`src/lib/server/learning/checks.ts`). Hints come in three tiers, there is an SM-2 review queue, and progress exports to JSON (localStorage only).
- ✅ **Explain-this-call**: each `Cmd+J` entry shows the manifest's summary, entitlement, doc link and verified/unverified status.
- ✅ **Tests**: 82 unit tests. 27 E2E tests, including a full Admin 101 playthrough through the real module UIs (`e2e/learning.spec.ts`).
- ⏭️ **Carried forward**:
  - Explain-this-screen field overlays, done module by module in Phase 2 via the Module Upgrade Checklist.
  - Glossary 2.0 (MDX).
  - 1C AI tutor.
  - More scenarios: `broken-redirect-uri`, `missing-entitlement`, `expired-saml-cert`.
  - ✅ Moving the OIDC discovery and X-Ray demo fallbacks and the MCP demo branches onto the sandbox (see "Demo fallbacks onto the practice tenant" below).
  - Missions on read-only live state.
**1A. Sandbox tenant (replace scattered demo branches)**
- Use MSW (or a local route-handler adapter) implementing the same Verify contract as live; delete per-route `isDemo` branches.
- **Scenario fixtures**: named tenant states such as `healthy`, `broken-redirect-uri`, `missing-entitlement`, `overprivileged-api-client`, `locked-out-user`, `expired-saml-cert`, `ropc-enabled-app`. Any module can load a scenario.
- Deterministic seed so lessons are reproducible.

**1B. Learning engine**
- **Learning paths** (role-based): *Verify Admin 101*, then *SSO Engineer*, then *MFA & Passwordless*, then *Governance & Security*, then *Helpdesk/Operations*, then *Developer Integrations*.
- **Missions**: goal-based, multi-step tasks with **auto-checks**, evaluated against sandbox state or read-only live state (e.g. "Create an OIDC app with PKCE and get an ID token with a `department` claim").
- **Break/Fix labs**: load a scenario, diagnose with Studio tools, apply the fix, and get an automatic check. Hints are tiered (nudge, pointer, solution).
- **Explain-this-screen**: Guided mode overlays every field with *what it is · why it matters · Admin Console location (deep link) · API call · doc link*.
- **Explain-this-call**: each `Cmd+J` entry gets a plain-language explanation from the manifest.
- **Retrieval practice**: 3–5 question checks after each mission, plus a spaced-repetition review queue (SM-2 style) for concepts.
- **Progress & badges**: local and private; export a progress report (PDF/JSON) for managers. Optional "Admin readiness" self-assessment mapped to IBM Verify admin topics.
- **Glossary 2.0**: migrate the 42 concepts to MDX with levels (beginner/intermediate/expert), diagrams and sources.

**1C. Optional grounded AI tutor** (opt-in, off by default)
- RAG over the `content/` folder, the API manifest and cached official doc pages; **always cites sources**, and refuses when it has none.
- Providers: local (Ollama) or user-supplied key; never sends tenant secrets or PII; read-only.

**Exit:** demo mode runs entirely from the sandbox; at least one complete learning path (Admin 101) with 3 missions, 2 labs and a quiz is playable end-to-end.

### Phase 2 — Core onboarding journey (one module at a time)

**2.1 status ✅ (branch `feat/phase2-tenant-hub`):**
- **Split**: `tenant-manager.tsx` went from 1,227 lines to 352 lines of state and handlers, plus 9 section components, each under 300 lines.
- **Entitlements from the docs**: `src/lib/verify-api/entitlements.ts`. 26 entitlement ids and labels copied from docs.verify.ibm.com (2026-12-15). The manifest gained `entitlementsVerified`, and 10 endpoints now carry their documented entitlements: apiclients list/create/update, applications create/delete, SCIM Users list/patch, Groups, access policies and attribute functions. Any one entitlement is enough, as the docs say.
- **Permission-gap checker** ("Why 403?"): pick an API client and a task to see which call would be refused and which entitlements would fix it, plus rights the task doesn't need.
- **Least-privilege builder**: tasks → the minimal entitlement set (read before write, low-risk first, reusing one right where it covers several calls) → IP allow-list → the exact `POST /v1.0/apiclients` body. It creates the client through the server route, which honours Safe Mode, and Verify always generates the secret, which is shown once.
- **Inventory**: entitlements are colour-coded (read / write / high-risk), with the IP filter status, plus an entitlement editor (`PUT /v1.0/apiclients/{clientId}`).
- **Practice tenant**: `/v1.0/apiclients` GET/POST/PUT/DELETE follows the documented request schema (`src/lib/server/sandbox/api-clients.ts`). New scenario `missing-entitlement`.
- **Learning**: new path *API clients & least privilege* (lab "403 — which permission is missing?", mission "Create a least-privilege API client", 4-question quiz). New concept `api_client_entitlements`. `/learn` has a path switcher (`?path=`).
- **Accessibility**: axe (WCAG 2.1 AA, serious/critical) runs in E2E for `/` and `/learn`. Fixed: the unnamed tenant selector, the activity-log button name, the progress bar label, and step links that relied on colour.
- **Tests**: 93 unit, 31 E2E.
- ⏭️ **Carried forward**:
  - entitlements for factors, events, grants, themes and flows (their doc slugs returned the generic page or 429);
  - Posture Auditor still uses older undocumented ids like `manageApplications` (Phase 4.1);
  - an explain-this-screen overlay for the hub.
**2.2 status ✅ (branch `feat/phase2-app-wizard`):**
- **The create-app request now follows IBM's documentation.** `src/lib/verify-api/schemas/application.ts` holds a Zod schema copied from the OpenAPI on docs.verify.ibm.com *createapplication* (2026-12-15); every object is strict. Against it, the old payload:
  - was missing the required `provisioning` block;
  - sent undocumented fields (`type`, `signonState`, SAML `nameIdFormat`, `subjectNameIdentifier`, `signatureOption`, `signAssertion`, `signResponse`, `useSaml20`);
  - had no `assertionConsumerService` array;
  - used a signature-algorithm URI where the docs list `RSA-SHA256`.

  The builder is fixed; a test checks all 8 presets; the server rejects a non-matching body with `VS_SCHEMA_INVALID` before calling Verify. Claim mappings and the NameID source are sent as attribute **ids** from `GET /v1.0/attributes`, and unresolved ones are left out, never guessed.
- **Who may sign in** now uses the documented `POST /v1.0/owner/applications/{id}/entitlements` (docs: *updateentitlements*, `manageAppAccessAdmin` or `manageAppAccessOwner`); before it was an undocumented path whose failures were ignored. The wizard can entitle chosen groups, and the user is told if this step fails.
- **Dry run before create** (`src/lib/wizard/dry-run.ts`): lists the API calls, every setting, schema issues and teaching findings. Blockers (public client without PKCE, wildcard redirect URI, unsigned SAML) disable Create.
- **Split**: `onboarding-wizard.tsx` went from 1,675 lines to a 350-line shell plus 13 step and helper components (≤331 lines) sharing a `WizardContext`.
- **Edit an existing app** (hub → Edit): redirect URIs, who may sign in, SAML NameID. Each edit reads the app, changes one thing, keeps only documented fields and PUTs it back (docs: *updateapplication*). Records from the live tenant were checked to round-trip, read-only. The schema keeps grant flags the tenant returns but the docs don't list (`preAuthorizedCode`, `ciba`), so they are not reset.
- **Practice tenant**: applications moved into `sandbox/applications.ts` (GET/POST/PUT/DELETE, plus entitlements GET/POST, validated with the same schemas). New apps start with nobody entitled, as on a real tenant. Three new scenarios.
- **Learning**: new path *Connecting applications (SSO)*:
  - lab "redirect URI mismatch";
  - lab "Only entitled users can single sign-on";
  - lab "SAML works but the app says user not found";
  - a 5-question OIDC-vs-SAML decision quiz.

  Each lab also fails the tempting over-fix: a wildcard redirect, entitling everyone, or turning off signing.
- **Accessibility**: `/wizard` is added to the axe checks, and five wizard switches got accessible names.
- **Tests**: 111 unit, 36 E2E.
- ⏭️ **Carried forward**:
  - the SAML "sign assertion" choice has no documented request field, so it isn't sent, and the dry run says so;
  - `sso.domainName` is marked required in the docs but the live tenant accepts and stores apps without it, so it's treated as optional;
  - `wizard-presets.ts` is 666 lines, mostly starter-kit templates; split it in 2.3;
  - the OIDC/SAML decision tree as an interactive picker (it's only a quiz for now).

**2.3 status ✅ (branch `feat/phase2-token-xray`):**
- **Split**: `token-xray.tsx` went from 1,179 lines to a 100-line shell. The rest is in 2 state hooks (`use-xray-state`, `use-xray-app-loader`), a context, and 5 panes (live runner, paste inspector, result states, inspection view, case files), all ≤381 lines. JSX and handlers were moved unchanged.
- **Sequence diagram**: there's now a SAML 2.0 SP-initiated blueprint next to the OIDC + PKCE one, with Prev/Next step-through (stepping cancels any running animation) and an OIDC/SAML switch. The blueprints live in `src/lib/xray/blueprints.ts`. **Not React Flow**: the existing swimlane already shows the three parties and both channels, and adding `@xyflow/react` would bring a new dependency for little teaching gain. Revisit if the diagram needs dragging or zooming.
- **Expectation-aware diagnostics** (`src/lib/server/xray-expectations.ts`) cover checks that need to know what the app expected:
  - `nonce-mismatch` / `nonce-match` (OIDC Core §3.1.3.7);
  - `kid-not-in-jwks`;
  - `expected-claim-missing`.
- **Case files**: `/xray?case=<id>` serves a deliberately broken, really-signed token for each case:
  - replayed nonce;
  - a key that isn't in the JWKS, as after a rotation;
  - issuer clock 5 minutes ahead;
  - missing `email` scope.

  The learner inspects the token, then picks a diagnosis. The server records both, and the lab checks require both. A wrong answer doesn't reveal the right one.
- **Learning**: new path *Debugging tokens*, with 4 case-file labs and a 4-question quiz. Sources are OIDC Core, RFC 7515, RFC 7519 and the Verify createapplication docs.
- **Accessibility**: `/xray` is added to the axe checks. Fixed:
  - `ConceptPopover` with a visible label had an accessible name that didn't include it, which affected every page;
  - 3 X-Ray selects had no name.
- **Tests**: 119 unit (case tokens trigger exactly their diagnostic, and a healthy token triggers none) and 42 E2E (4 labs, wrong-then-right answer each; X-Ray smoke test with demo PKCE and SAML step-through).
- ⏭️ **Carried forward**:
  - **CORS lab:** dropped, because I found no IBM documentation on Verify's CORS behaviour for OIDC endpoints to cite;
  - **token diff (compare two tokens side by side)** and "replay a step";
  - `xray-inspector.ts` (826 lines) and `wizard-presets.ts` (666 lines) still need splitting;
  - **live-run fallback:** the live runner's demo path still mints tokens in `/api/xray/start` rather than going through the sandbox.

| Order | Module | Engineering | Learning content |
|---|---|---|---|
| 2.1 | **Tenant Hub & API Clients** (`/`) | Split `tenant-manager.tsx` (1,227 lines); permission-gap checker ("this module needs X, your client has Y"); least-privilege API client builder | *Tenants, API clients, permissions & tokens*; mission: create a least-privilege client; lab: "403 — which permission is missing?" |
| 2.2 | **App Wizard** (`/wizard`) | Split the 1,675-line wizard into step components + Zod schema per stack preset; validate payloads against the manifest; dry-run diff before create | OIDC vs SAML decision tree; grant types; entitlements & access policies; labs: redirect mismatch, missing entitlement, wrong NameID |
| 2.3 | **Token X-Ray** (`/xray`) | Split `token-xray.tsx`; interactive sequence diagram (xyflow/React Flow); token diff; replay a step | Step-by-step annotated OIDC/PKCE & SAML flows; labs: nonce replay, wrong `kid`, clock skew, missing scope, CORS for OIDC endpoints |

### Phase 3 — Operations & helpdesk
**3.1 status ✅ (branch `feat/phase3-directory`):**
- **SCIM facts** (docs: *getusers* / *getgroups*, 2026-12-17):
  - documented operators are `eq sw ew ge le`;
  - filters are ≤4096 characters;
  - `startIndex` is 1-based (values <1 become 1) and a negative `count` becomes 0;
  - a search returns at most 2,500 records (use User reports beyond that);
  - `memberOf` is available on large-group tenants;
  - GET /v2.0/Groups doesn't return members.
- **Observed on the live tenant (read-only):**
  - **Booleans:** Verify **rejects non-string compare values**: `active eq true` → CSIAI0058E, while `active eq "true"` works. The tool now explains this before sending.
  - **Undocumented operators that work:** `co`, `ne` and `pr`. The tutor says they're standard SCIM but not in Verify's docs.
- **`src/lib/directory/scim-filter.ts`:** SCIM filter parser (RFC 7644 §3.4.2.2 subset, with and/or/not and grouping), formatter, builder, matcher and page normalizer. It has plain-English error messages, and `describe-filter.ts` explains what a filter means.
- **Users route:** accepts `filter`, `startIndex` and `count`. An invalid filter gets 400 `VS_SCIM_FILTER_INVALID` before any call to Verify. The response includes `startIndex`, `itemsPerPage` and `requestPath`.
- **Practice tenant fixes:** filters were faked as "contains the first quoted word", and `totalResults` was the page size with `startIndex` ignored. It now evaluates real filters, pages, returns `totalResults` correctly, and returns SCIM 400 `invalidFilter`.
- **Split:** `directory-console.tsx` goes from 1,223 lines to a 175-line shell, plus a state hook, a context, a list, an inspector, 5 inspector tabs and the groups tab, all ≤360 lines.
- **Filter tutor tab:** build a filter from rows or type one, see its meaning, any issues and the exact request, and run it read-only.
- **Learning:** new path *Directory & SCIM*:
  - lab "answer three audit questions with SCIM filters". Any filter that returns exactly the right set passes; one task requires documented operators.
  - a 5-question quiz.
- **Tests:**
  - 132 unit and 45 E2E;
  - `/directory` is added to the axe checks.
- ⏭️ **Carried forward:**
  - paging controls in the user list (the API supports them; the UI still shows the first 25);
  - Groups tutor (`displayName` filters);
  - entitlements visualisation;
  - `GET /v2.0/SCIM/capabilities` detection for `memberOf`.

**3.2 status ✅ (branch `feat/phase3-mfa-rescue`):**
- **Facts from IBM's reference** (checked 2026-12-17):
  - **Delete endpoints per factor type:**
    - TOTP, SMS and email OTP: `DELETE /v2.0/factors/{totp|smsotp|emailotp}/{id}`;
    - passkey: `/v2.0/factors/fido2/registrations/{id}`;
    - Verify app: `/v1.0/authnmethods/signatures/{id}`;
    - knowledge questions: `/v2.0/factors/questions/{id}`.
  - **Entitlement:** every one of these needs `manageEnrollMFAMethodAnyUser` to act on another user.
  - **Fixed bug:** the old route sent any unknown factor type to `/factors/totp/…`. Unknown types are now refused (`VS_FACTOR_TYPE_UNKNOWN`).
  - **Unlock:** IBM documents `pwdAccountLockedTime` as read-only and no unlock call. The existing PATCH is kept, but every unlock preview now says it is unverified.
- **Caller verification on the server:** a reset needs an out-of-band method (callback, video, manager, in person), a ticket number and the device confirmed. Otherwise the server returns `VS_CALLER_NOT_VERIFIED`. Before this, the only check was disabled buttons.
- **Two-step confirmation:**
  - A preview returns the exact request, the risk and a single-use confirmation id that expires after 2 minutes and is tied to that action.
  - High-risk actions also need the username typed: removing the last factor, leaving only fallback methods, or removing a passkey.
- **Server-side audit log:** every preview, refusal, execution and failure is recorded, in `GET /api/verify/mfa/audit`. Live entries are also written to `.verify-workbench/helpdesk-audit.jsonl` (mode 0600, git-ignored).
- **Sandbox:**
  - deletes work only on the documented path for that factor's type;
  - new scenarios `vishing-drill` and `passkey-only-user`.
- **Split:** `mfa-rescue-kiosk.tsx` goes from 626 lines to a 108-line shell, plus a state hook, a context and 6 panes.
- **Learning:**
  - each factor explained, with a strength badge;
  - vishing drills (3 calls modelled on CISA AA23-320A; answers stay on the server, and a wrong answer gets a hint, not the answer);
  - lab: stolen-laptop passkey, with the removal audited;
  - a 5-question quiz.
- **Tests:**
  - 146 unit and 48 E2E;
  - `/mfa-rescue` is added to the axe checks;
  - live tenant: preview only, Safe Mode refused execution (and logged it), and the tenant is still read-only.
- ⏭️ **Carried forward:**
  - confirm the unlock API with IBM, or switch to an Admin Console deep link;
  - rotate or export the audit log;
  - a "who can reset MFA" entitlement check for the active API client.

| Order | Module | Engineering | Learning content |
|---|---|---|---|
| 3.1 | **Directory Console** | Correct SCIM paging/filters; typed SCIM schemas; split component | SCIM filter tutor (build a filter, see the request); users/groups/entitlements visualised |
| 3.2 | **MFA Rescue** | Server-side audit log of every action; two-step confirmation; caller-verification checklist enforced | Helpdesk playbooks; social-engineering drills (spot the vishing script); factor types explained |
| 3.3 | **HAR Autopsy** | Split the analyzer; redaction test corpus (tokens, cookies, SAMLResponse, PII); prove zero-upload | "Reading a customer HAR" course with a sample-case library mapped to scenarios |

**3.3 status ✅ (branch `feat/phase3-har-autopsy`):**
- **Split:** `har-analyzer.ts` (1463 lines) is now `src/lib/har/` (`types`, `classify`, `analyze`, `live-diff`, `brief`, `redact`, `saml-decode`), with the old path kept as a re-export. `har-autopsy.tsx` (1363 lines) is a shell plus a state hook, context and nine panes (largest 276 lines). The analyzer's output for all five samples is unchanged.
- **Redaction (`src/lib/har/redact.ts`):** walks every string in the HAR instead of a few known fields. The old sanitizer leaked codes and tokens in URLs, fragments, `queryString`, `Referer`, `Location`, `redirectURL`, the `cookies[]` arrays, SAMLResponse in HTML auto-post forms, base64 response bodies, and email addresses; all are now covered. It reports what it removed and keeps error ids, `client_id`, `redirect_uri` and correlation IDs. A final `findResidualSecrets` check stops the export if anything token-like remains.
- **Corpus:** `redact.test.ts` has one canary per leak point (14 cases), plus PII, "keep what support needs", base64/binary bodies, and a check that each redacted sample still gives the same diagnoses.
- **Zero-upload:** SAML decoding moved into the browser (`DecompressionStream("deflate-raw")`); `POST /api/har/decode-saml` is deleted. E2E tests record every request while loading, decoding and exporting, and assert none carries HAR content, cookies or a SAMLResponse. The page states the HAR was analysed in the browser.
- **Course "Reading a customer HAR" (`har-reading`):** four case labs on the `har-casebook` scenario (redirect URI, entitlement, push timeout, a script with 409/403/429) and a 5-question quiz on HAR safety. Cases live in `src/lib/server/har-cases.ts`: answers stay on the server, a wrong answer gets a hint, and the server only learns "case opened" and the chosen answer.
- **Sources:** RFC 9700 §2.1 (exact redirect URI match), Verify `updateentitlements` (manageAppAccessAdmin / manageAppAccessOwner), Verify `createuser` (409 "The user exists."), Chrome DevTools (a "sanitized" HAR drops only Cookie, Set-Cookie and Authorization).
- **Not verified:** the CSIA error ids inside the bundled sample HARs are illustrative; the push-timeout lesson says so.
- **Carried forward:** a redaction preview (diff) before export; user-defined redaction rules; more cases (CORS, clock skew, SAML audience); split `analyze.ts` (606 lines, mostly `analyzeHarDocument`), `classify.ts` (472) and `use-har-state.ts` (431) below 400.

### Phase 4 — Governance & security
| Order | Module | Engineering | Learning content |
|---|---|---|---|
| 4.1 | **Posture Auditor** | Rules as versioned data (id, severity, rationale, fix, doc link); fix policy paths; history/trend | Every finding links to *why* plus a console fix path; NHI hygiene course |
| 4.2 | **Verify Sync** | File-based snapshots (GitOps), semantic diff, dry-run plan, then gated apply | Change-management course: Dev → Stage → Prod promotion |
| 4.3 ✅ | **Flow Linter** | Confirm the real flow export format/API; graph view; rule catalogue | Identity orchestration basics; anti-pattern gallery |

**4.1 status ✅ (branch `feat/phase4-posture`):**
- **Rules as data:** `src/lib/posture/rules.ts` holds 14 versioned rules (id, version, severity, pillar, rationale, fix, console path, admin path, sources, limits). The engine (`engine.ts`) skips pillars it can't read (score `null`, not a pass) and caps the score at 69 when any critical finding exists. The old `posture-auditor.ts` engine is deleted; the MCP tool uses the same collector and engine.
- **Fixed facts:** the old rules used entitlement names that don't exist (`manageApplications`, `manageSecurity`, `manageTenantConfig`) and treated any IP filter as safe. Entitlements now come from IBM's `createapiclient` table (151 ids); only `ipFilterOp: "allow"` counts as pinned (`deny` and `null` don't). Access policies use the documented PolicyVaultList shape with `meta.predefined`.
- **Live finding:** `GET /v1.0/apiclients` without `pagination` returns only 200 clients (the test tenant has 1000). The collector and the API clients route now send `pagination=count=1000&page=1&limit=1000` (the documented maximum) and the UI warns when `total` exceeds what was read. The live tenant also holds 23 entitlement ids missing from IBM's table (for example `manageFlows`, `manageWebhooks`, `readSecrets`); NHI-004 reports them once per tenant.
- **History/trend:** `posture-history.ts` records each scan and diffs it against the previous one (fixed, new, rules whose version changed).
- **UI:** `posture-auditor.tsx` is a shell with a state hook and context; panes for the scorecard and trend, findings (why, fix, where, sources), API clients (entitlements coloured by risk) and the rule list.
- **Course "NHI hygiene" (`nhi-hygiene`):** `lab-nhi-ci-client` on `overprivileged-api-client` (checks re-run the real rules and fail an over-fix that breaks the pipeline; a before/after rescan is required) and `quiz-nhi`. The API clients editor can now set an IP allow list.
- **Sources:** Verify `createapiclient` (entitlements, `ipFilterOp`), `getapiclients` (pagination), `listaccesspolicies`, `getallevents`, `createapplication`; IBM "Managing API clients"; RFC 9700 §2.1, §2.4 (ROPC MUST NOT), §2.1.2 (implicit SHOULD NOT), PKCE.
- **Not verified:** the `/ui/admin/...` deep links and console menu paths; the takeover set is our reading of IBM's descriptions, not an IBM classification.
- **Carried forward:** page past 1000 API clients; secret-age and last-used checks (no documented field found); policy-content rules (MFA strength per app); a per-rule "explain" overlay; split `rules.ts` (359 lines) by pillar if it grows.

**4.2 status ✅ (branch `feat/phase4-sync`):**
- **Rewrite:** `src/lib/verify-sync.ts` (571 lines), the 520-line snapshot route with hard-coded demo snapshots, and the 841-line component are replaced by `src/lib/sync/` (`types` with a Zod file schema, `canonical`, `diff`) and `src/lib/server/sync/` (`capture`, `promote`), with four routes (`snapshot`, `plan`, `apply`, `audit`) plus `practice`. The UI is a shell with a state hook, context and panes.
- **File format:** `verify-studio.snapshot` v2. Application entries are documented `ApplicationRequestBean` bodies built by the same `recordToRequest` the hub's Edit uses, minus tenant-specific keys (`owners`, `identitySources`, `apiAccessClients`, `authPolicy`, OIDC `clientId`/`clientSecret`). The fingerprint hashes configuration only, so capture time doesn't change it.
- **Gates:** plans are single use and expire after 5 minutes; apply re-captures the target and refuses on a fingerprint change (`VS_SYNC_STALE_PLAN`), refuses unaccepted weaker steps (`VS_SYNC_WEAKER_UNACCEPTED`), needs the tenant's name typed (`VS_SYNC_CONFIRM_TARGET`), never deletes, and stops at the first failure. Updates keep the target's tenant-specific values because PUT replaces the whole application (docs: `updateapplication`).
- **Live check (read-only):** a snapshot of the test tenant has 4 apps, 1000 API clients, 18 policies and 61 attributes, with no id or secret keys inside; planning the tenant against its own snapshot gives 0 steps (the canonical form is stable); apply is refused by Safe Mode.
- **Course "Change management" (`change-management`):** `m-promote-first-app`, `lab-sync-ropc`, `lab-sync-hotfix`, `quiz-change`, on new scenarios `promotion-drift` and `prod-hotfix`. Checks require the change to go through Verify Sync (audit) and fail a blind copy.
- **Sources:** Verify `createapplication`, `updateapplication` (manageAppAccessAdmin), `createapiclient`/`updateapiclient` (APIClientConfig; clientName and entitlements required; 204), `getapiclients` (pagination), `listaccesspolicies`; RFC 9700 §2.4.
- **Not verified:** whether `GET /v1.0/attributes` output can be written back; writing access policies (`/v5.0/policyvault`) is not attempted. Application entitlements (who can sign in) aren't in the file because they hold tenant-specific group and user ids.
- **Carried forward:** promote access policies and attributes once their write APIs are checked; map group names to ids for entitlements; a Stage step with history per environment; read the snapshot straight from a git repo; more than 100 applications.

**4.3 status ✅ (branch `feat/phase4-flows`):**
- **Facts fixed:** the old linter called `/v1.0/flows` and `/v1.0/workflows`, which IBM doesn't document, and parsed an invented node/edge format. The documented API is `/v1.0/config/models` (list, `{reference}` with `includeModelData`/`showErrors`, `/export`, `/publish`, `/tasks`; readFlows/manageFlows). The manifest now has six verified entries (2026-12-17). The format was confirmed against IBM's ten exported sample flows (IBM-Security/verify-saas-resources, MIT).
- **Rewrite:** `src/lib/flow-linter.ts` (444 lines) and the 576-line component are replaced by `src/lib/flows/` (`types`, `parse` with Zod, `graph` with reachability and Tarjan cycles, `rules`, `engine` with lint/score/diff/Markdown, `layout`) and `src/components/flows/` (state hook + context, source, graph, panes, shell). The old `${secrets.*}` advice was dropped: no IBM doc for it was found.
- **Rule catalogue:** 16 rules (P01–P04 block publish, R01–R04 reliability, S01–S06 security, E01–E02 portability), each with why, fix and sources. On IBM's ten samples the publish rules raise nothing, and each remaining hit was read and is real (for example the username-only sample's webhook.site call and session minting, which IBM itself says is never for production).
- **Live check (read-only):** the test tenant answers 403 CSIBZ0098E "not subscribed to this feature" (Flow designer isn't enabled), which the UI explains. Live publish is refused (`VS_FLOWS_LIVE_PUBLISH_DISABLED`).
- **Sandbox:** fake `/v1.0/config/models` API with publish validation, two flows, and scenarios `flow-publish-blocked` and `flow-open-redirect`.
- **Course "Identity orchestration basics" (`orchestration-basics`):** `m-read-a-flow`, `lab-flow-publish`, `lab-flow-redirect`, `quiz-flows`; six new concepts. 20 unit tests (`src/lib/flows/flows.test.ts`), 3 E2E labs, axe on `/flows` with a flow open. Totals: 224 unit, 64 E2E.
- **Not verified:** how separate condition groups in a branch combine (shown as separate groups); CELx semantics beyond what the samples show (rules use text patterns, so they can miss things); real tenant validation messages beyond CSIBZ0059E; console paths.
- **Carried forward:** an anti-pattern gallery built from IBM's samples (fetched, not bundled); lint via the export endpoint when the client has manageFlows; a CELx parser instead of patterns; theme/form id mapping when promoting flows (with Verify Sync).

### Phase 5 — Experience & logic
| Order | Module | Engineering | Learning content |
|---|---|---|---|
| 5.1 ✅ | **Attribute Function Playground** (rename from "CELx" until verified) | Align with the real `/v1.0/attributefunctions` syntax; test-case runner; optional server-side "preview" via the API if available | Graded expression exercises; claim-mapping recipes |
| 5.2 ✅ | **Theme Studio** | Validate theme bundles; strict CSP in the preview; confirm theme APIs | Branding lifecycle; WCAG checks for login pages |

#### 5.1 status ✅ (branch `feat/phase5-attrfn`)
- **Language confirmed:** IBM's "Attribute functions" page (updated 2026-11-24) says it's Google CEL with extensions. 121 example/result pairs were taken from it, and 203 cases (31 of them errors) were recorded on a live tenant's preview, with Safe Mode unlocked for a few minutes each time and re-locked straight after. Preview stores nothing; the attribute list was unchanged afterwards.
- **Rewrite:** `src/lib/celx-evaluator.ts` (650 lines, 16/69 IBM examples), the 408-line component and the persona context route are replaced by `src/lib/attrfn/` (`values`, `parse`, `check`, `eval`, `builtins`, `time`, `hash`, `catalog`, `run`, `gate`, `recipes`, `grade`) and `src/components/attrfn/`. `/celx` redirects.
- **Conformance:** 201/203. Known gaps: an integer[] result from `map` (the tenant gave nulls; the engine copies that), and `user.getManager()` on a preview user, which the tenant answers with "Unable to retrieve the manager" and the engine marks as needing the tenant.
- **Live preview (user's decision):** pure expressions run without a Safe Mode unlock; everything else is refused and audited. `/v1.0/attributequery/preview` is the only POST allowed on a locked tenant, and only through `verifyAttributePreview`, which re-runs the gate.
- **Manifest:** `attributesList` (now verified, `getallattributes`), `attributeDetails`, `attributeUpdate`, `attributePreview`; `attributeFunctionsList` updated (the tenant lists 13 built-ins).
- **Sandbox:** attributes with functions, `GET`/`PUT /v1.0/attributes/{attrId}`, the preview served by the engine, 13 built-in functions, and scenarios `attrfn-claim-mapping` and `attrfn-missing-values` (adds a new hire with no groups).
- **Course "Attribute functions" (`attribute-functions`):** `m-first-expression`, `lab-attrfn-claim`, `lab-attrfn-missing`, `quiz-attrfn`. Seven concepts replace the two wrong CELx ones. Tests: 25 unit (`attrfn.test.ts`, `attrfn-checks.test.ts`), 4 E2E (`e2e/learning-attrfn.spec.ts`), axe on `/attribute-functions`. Totals: 249 unit, 69 E2E.
- **Not verified:** the `oauth.*`, `jwt.*`, `risk.*` and `app.*` functions, and the session and cache functions, beyond IBM's text (they can't run safely on a live tenant, so the engine asks for a mock); how the console's "Test" button differs from the API preview; behaviour of attributes whose sourceType isn't static.
- **Carried forward:** use the engine in Flow Linter for CELx statements in Function tasks (replacing text patterns); the same playground for access-policy conditions; preview with a pasted idsuser on live tenants; promote attributes with Verify Sync.

#### 5.2 status ✅ (branch `feat/phase5-themes`)
- **APIs confirmed** from IBM's reference ("Customization - Themes") and branding guides, and read on a live tenant: list, download (`customized_only=true` answers 404 CSIAZ3056E when nothing is customised), single-file GET. Writes (`PUT` one file, multipart `file`, 204) follow IBM's doc and were exercised on the practice tenant only; on the live tenant the save was refused by Safe Mode and audited. Manifest: `themesList` (verified, readTemplates or manageTemplates), `themeDownload`, `themeTemplateGet`, `themeTemplateUpdate`.
- **Fixed:** the old upload path `templates/common/styles.css` (wrong; IBM uses `common/page_components/default/page_style.css`), the `isDefault` guess and the "WCAG 2.1"/console-path concept text.
- **Linter:** `src/lib/themes/` (`zip`, `package`, `contrast`, `rules`, `engine`, `sample-pages`, `master-index.json`). Tuned on IBM's master package: 985 files, 0 findings (IBM's German e-mails use an undefined `$PRODUKT_NAME$`, which is allow-listed).
- **Server:** `src/lib/server/themes.ts` (path checks, multipart, gate, backup, audit); routes `api/verify/themes`, `themes/package`, `themes/file`, `themes/audit`. `verifyApiGetBytes` added to `verify-client.ts`.
- **Sandbox:** `src/lib/server/sandbox/themes.ts` (per-theme files over a master fallback, zip download, PUT/DELETE one file); scenarios `theme-contrast` and `theme-broken-login`.
- **Course "Branding and themes":** `m-theme-anatomy`, `lab-theme-contrast`, `lab-theme-login`, `quiz-branding`; concept `verify_theme_lifecycle` added, `verify_theme_zip` and `wcag_contrast_aa` corrected. Tests: 21 unit (`themes.test.ts`, `theme-checks.test.ts`), 3 E2E (`learning-themes.spec.ts`), `/themes` in the axe list. Totals: 270 unit, 73 E2E.
- **Not verified:** theme register/update/delete (`POST`/`PUT`/`DELETE /v1.0/branding/themes[/{id}]`) and assigning `customization.themeId` on an app are documented and taught, but not offered as actions; how the tenant reacts to a zip with stray paths.
- **Carried forward:** register and assign themes on the practice tenant; preview other pages (MFA, consent, e-mails); a labels editor per locale; promote themes with Verify Sync; Flow Linter's theme-id mapping.

### Phase 6 — Modern protocols & AI
| Order | Module | Engineering | Learning content |
|---|---|---|---|
| 6.1 ✅ | **OAuth 2.1 & Passkey Lab** | Probe what the tenant actually supports via discovery; add RAR (RFC 9396), FAPI 2.0 profile checklist, WebAuthn L3 (conditional UI, hybrid), Shared Signals/CAEP explainer | "Modern auth" track: why DPoP/PAR/passkeys, with live demos |
| 6.2 ✅ | **MCP Server** | Upgrade to MCP `2025-11-25`: OAuth-based authorization, tool annotations (`readOnlyHint`), structured output, tool-name guidance; audit log; per-tool scopes | Lesson: securing AI agents that touch your identity tenant (NHI for agents) |

#### 6.1 status ✅ (branch `feat/phase6-oauth`)
- **Done:** readiness from both discovery documents (`src/lib/oauth/readiness.ts`, `api/verify/protocol-lab/readiness`); a FAPI 2.0 checklist per OIDC app; a gated `hardening` app edit; RAR, WebAuthn L3 and SSF/CAEP explainers; course `modern-auth` with the `fapi-payments` lab (5 server checks, over-fixes fail); concepts `verify_oauth_endpoints`, `fapi2_profile`, and corrected DPoP/PAR/exchange/passkey concept text. 281 unit, 76 E2E; `/passkey` added to the axe list (unlabelled DPoP inputs fixed).
- **Verified (read-only, live tenant 2026-12-18):** both discovery documents; the documented `additionalConfig` fields on real apps; a live hardening edit refused with `SAFE_MODE_READ_ONLY`. FAPI items quote the final FAPI 2.0 Security Profile.
- **Not verified:** RAR and SSF (not advertised; explained only); how Verify enforces `requirePushAuthorize`/`dpopBoundAccessTokens` at runtime (no live writes); FIDO2 relying-party API (`/v2.0/factors/fido2/relyingparties` answered 404 on this tenant and its doc page wasn't found), so passkey policy fields stay unconfirmed; whether `clientAuthMethod` accepts values beyond the documented example `default`; mTLS-bound tokens are counted as a pass but not offered as a fix.
- **Carried forward:** run a real PAR + DPoP flow against `/oauth2` with a practice client; JAR (signed request objects) builder; CIBA explainer; check the FIDO2 RP API once documented; feed FAPI findings into the Posture Auditor.

#### 6.2 status ✅ (branch `feat/phase6-mcp`)
- **Done:** MCP 2025-11-25 transport and lifecycle (version negotiation, protocol header, 202/405/400 rules, instructions); tool catalogue `src/lib/mcp/tools.ts` with titles, output schemas, structured content, annotations and IBM-cited entitlements; argument validation as tool errors (`src/lib/mcp/validate.ts`); per-tenant, per-tool and personal-data permissions, off until enabled (`src/lib/server/mcp/policy.ts`, `api/mcp/policy`, page-only writes); audit log; updated stdio bridge; course `ai-agents` with the `agent-api-client` lab (5 checks, over-fixes fail); concepts `mcp_prompt_injection`, `mcp_tenant_grant`, rewritten `mcp_readonly_boundary`. 296 unit, 79 E2E; `/mcp` added to the axe list.
- **Verified:** spec text read from modelcontextprotocol.io (2025-11-25: lifecycle, transports, tools, authorization, schema, changelog). Live, read-only: tenant refused while off; with it on, attributes (61), `/oauth2` discovery and the posture audit answered; events refused while personal data was off; the tenant was switched off again. The bridge was tested over stdio with the local token, and its PUT to the policy was refused (`VS_MCP_POLICY_UI_ONLY`). Entitlements quoted from IBM: events (readReports or manageReports, `getallevents`), attributes, API clients, policies, applications (manageAppAccessAdmin).
- **Not verified / limits:** MCP OAuth (not built, by decision); per-tool scopes are local switches, not OAuth scopes; a local process can forge browser headers, but it could also read the token and tenant files, so that's outside this boundary; no MCP client other than the bridge and curl was tested; tasks, elicitation, icons and SSE streams aren't used.
- **Carried forward:** MCP OAuth with IBM Verify as the authorization server (RFC 9728 metadata, `WWW-Authenticate`, JWT check against the tenant's JWKS, scopes per tool); a per-session token instead of one install-wide token; audit retention and rotation; show the agent's API client entitlements next to each tool (read from the tenant).

### Phase 7 — New modules (after a docs check)
- ✅ **Access Policy & Adaptive Access Simulator** (7.1): "what-if" evaluation of `/v5.0/policyvault/accesspolicy` rules (user, device, risk, network), with a teaching overlay.
- ✅ **Lifecycle & Governance Explorer** (7.3): recertification campaigns, access requests, provisioning/reconciliation status.
- ✅ **Identity Sources & Sign-in Options** (7.2): visualise federation/identity sources and the end-user login experience.
- ✅ **Consent & Data Privacy Lab** (7.4): purposes, policies and consent decisions.
- ✅ **Events & Reports Explorer** (7.5): guided query builder over `/v1.0/events` with learning-oriented "what does this event mean?" labels.

#### 7 docs check (done)
Read-only probes on the live tenant, each API from IBM's reference:
| Module | API | Entitlement (IBM) | Live tenant |
|---|---|---|---|
| Access policies | `GET /v5.0/policyvault/accesspolicy` (`listaccesspolicies`) | readAccessPolicies or manageAccessPolicies | 18 policies with rules |
| Identity sources | `GET /v2.0/identitysources` (`getinstancesv2`), `GET /v1.0/identitysourcetypes` | readIdentitySources or manageIdentitySources | 5 sources, 19 types |
| Sign-in options | `GET /v1.0/config/firstfactorpolicy` | tenantadmin or readIdentitySources | empty list |
| Federations | `GET /v1.0/saml/federations` | readFederations, manageFederations or manageAppAccessAdmin | 2 |
| Consent | `GET /config/v1.0/privacy/purposes`, `/consents` | readPurpose; readPrivacyConsent (and others) | 1 purpose, 2 consents |
| Certification | `GET /v2.0/campaigns`, `/v2.0/instances` | manageAccessCertification | answers `{operation}` only (not subscribed or no data) |
| Reconciliation | `GET /v1.0/applications/{id}/reconciliation/status` | manageAppAccessAdmin | not probed |
| Reports | `POST /v1.0/reports/{name}` | readReports or manageReports | not probed (POST) |

#### 7.1 status ✅ (branch `feat/phase7-policy-sim`)
- **Done:** `src/lib/policy/` (normalise both IBM shapes, first-match evaluation, alwaysRun "most restrictive", EQ/NEQ/IN and MATCH/NOMATCH, IPv4 CIDR and ranges, time-of-day with time zones, factor lifetime, the subscription skip); `/policies` page with presets, a rule-by-rule trace and a draft editor (reorder, operators; saves on the practice tenant only); `GET/PUT /api/verify/access-policies` (live PUT refused `VS_POLICIES_LIVE_READ_ONLY`); practice policies that mirror IBM's presets; scenario `policy-rule-order`; course `access-policies` (mission, lab with 5 checks and over-fixes, quiz); 4 concepts. 312 unit, 83 E2E; `/policies` in the axe list.
- **Verified:** semantics quoted from IBM's "Managing access policies through APIs" and "Managing policy rules". All 18 live policies parse and simulate (read-only); a single-policy GET has the same shape.
- **Not verified / limits:** how `*_OVERRIDE` actions combine (IBM doesn't say; the simulator assumes the override replaces the result and says so); risk conditions (Trusteer, geoLocation, adaptive access) are "can't simulate"; IPv6; OIDC context attributes are evaluated as plain lists; the live `PUT` was never called.
- **Carried forward:** show which apps use each policy (application `authPolicy.id`); simulate from a real event in the event log; a JSON condition editor; feed unreachable rules and missing catch-alls into the Posture Auditor; then 7.2–7.5 (identity sources and sign-in options first, since the live tenant answers).

#### 7.2 status ✅ (branch `feat/phase7-identity-sources`)
- **Done:** `src/lib/idsources/` (join sources with their types, IBM's `show_*` defaults, end-user and administrator sign-in previews, FIDO2/QR "on in any shown source", review rules `IDS-NONE`, `IDS-NO-ADMIN`, `IDS-SECRET-READABLE`, `IDS-SOCIAL-JIT`, `IDS-UNUSED`, `IDS-SOCIAL-HIDDEN`); `/identity-sources` page; `GET/PUT /api/verify/identity-sources` (PUT practice tenant only, `VS_IDSOURCES_LIVE_READ_ONLY` on live); practice sources and scenario `idp-public-signup`; course `identity-sources` (mission, lab SEC-2533 with 4 server checks that fail over-fixes, quiz); 5 concepts; module guide.
- **Secrets:** property values never leave the server. The view keeps only whether a secret-like property is masked. On the live tenant, Facebook, Weibo and GitHub return `client_id` and `client_secret` in clear text and not marked `sensitive` (IBM's payload examples mark them `"sensitive": true`); IBMid is masked. Reported as `IDS-SECRET-READABLE`.
- **Verified:** IBM's "Managing identity providers", "Adding a social identity provider", "Managing sign-in options", "Identity provider instance creation payloads" and the V2 GET/PUT reference (`getinstancesv2`, `updateidentitysourcev2`: manageIdentitySources, 204). Live tenant read-only: 5 sources, user page = Cloud Directory only, admin page = Cloud Directory and IBMid; `firstfactorpolicy` is an empty list; apps return `identitySources: []`.
- **Not verified / limits:** what an app's `identitySources` list does when empty vs set (IBM's schema says only "a collection of application IdentitySources"); the first-factor policy's meaning beyond the list; the live PUT (never called); attribute mappings (empty on this tenant); SAML/OIDC Enterprise and LDAP sources (none on the tenant).
- **Carried forward:** per-app sign-in options (application `identitySources`); federations (`/v1.0/saml/federations`); identity source test mode; secret findings into the Posture Auditor; then 7.3–7.5.

#### 7.3 status ✅ (branch `feat/phase7-lifecycle`)
- **Done:** `src/lib/lifecycle/` (lifecycle view from `provisioning.policies`, account stats, campaign view; leaver simulator with IBM-quoted outcomes; review rules `LC-DEPROV-OFF`, `LC-NO-ADOPTION`, `LC-UNMATCHED`, `LC-REVERSE-MISSING`, `CERT-APPROVE-ALL`); `/lifecycle` page; `GET/POST /api/verify/lifecycle` (POST practice tenant only, `VS_LIFECYCLE_LIVE_READ_ONLY` on live; policy edits go through the documented `PUT /v1.0/applications/{id}` body from `recordToRequest`); practice accounts, account sync (`POST .../reconciliation {"action":"start"}`), campaigns and scenario `leaver-keeps-access`; course `lifecycle` (mission, lab AUD-7781 with 5 server checks that fail over-fixes, quiz); 4 concepts; module guide.
- **Verified:** IBM's "Managing an account lifecycle", "Setting account synchronization for the application", "Creating a campaign", and the reference for `getlastreconciliationstatus`, `getaccountslist`, `startreconciliation`, `getallapplicationreconciliationdetails`, `campaignconfigurationfind`, `campaigninstancefind`, `createcampaignconfiguration` (overdueAction rejectAll/approveAll/doNothing, signOff, mitigationAction). Live tenant read-only: 4 apps, none provisions (`provPolicy`/`deProvPolicy` "disabled", `deProvAction` "delete", `gracePeriod` 30); accounts and `/v1.0/reconciliation` empty; `/v2.0/campaigns` and `/v2.0/instances` answer `{"operation":"login"}` (no list), shown as "not available" rather than guessed.
- **Not verified / limits:** the enum values of `provPolicy`/`deProvPolicy`/`deProvAction`/`passwordSync` (IBM's schema gives none; the UI uses the live values and IBM's console wording); campaign list shape (never seen live; the practice tenant uses CampaignConfiguration fields); reviewer type values (`getreviewertypesbycampaigntype` documents no response body, so they aren't editable); real account sync timing and remediation; access requests.
- **Carried forward:** campaign instances and reviewer progress; access requests (`findrequestableaccessesforself`); account expiration config; lifecycle findings into the Posture Auditor; then 7.4 Consent & Data Privacy and 7.5 Events & Reports.

#### 7.4 status ✅ (branch `feat/phase7-privacy`)
- **Done:** `src/lib/privacy/` (model with IBM's integer enums for purpose state, consent state and legal category; a data usage approval simulator; review rules `PRIV-NO-POLICY`, `PRIV-RULE-SHADOWED`, `PRIV-ALLOW-IGNORES-CONSENT`, `PRIV-PRECHECKED`, `PRIV-RULE-EXPIRED`, `PRIV-RULE-UNUSED`, `PRIV-SCRIPT`); `/privacy` page; `GET/PUT /api/verify/privacy` (PUT practice tenant only, `VS_PRIVACY_LIVE_READ_ONLY` on live); practice purposes, rules, policy and consents with scenario `marketing-consent-bypass`; course `privacy` (mission, lab DPO-1142 with 5 server checks that run the simulator and fail over-fixes, quiz); 4 concepts; module guide. Live consent records never leave the server: the page gets counts per purpose and state.
- **Verified:** IBM's "Managing privacy rules", "Managing the privacy policy", "Managing privacy purposes", "Managing privacy consents", the "Data privacy and consent" developer guide, and the reference for `getpurposes`, `getconsents`, `getaccesstypes`, `getprivacyrules`, `updateprivacyrule` (required name, legalCategory, decision, conditions; 204), `getpolicy`/`updatepolicy` (`/config/v1.0/privacy/policies/default`, `ruleList`, 204) and data usage approval (v1.0 and v2.0, 207 with `approved` per attribute, performDUA). Live tenant read-only: 1 active EULA purpose, 1 access type (`default`), 0 rules, an empty policy (`policySizeLimit` 50), 2 consents (one allow, one deny). The live rules list uses key `rules`, not IBM's documented `results`; both are read.
- **Not verified / limits:** that the first triggering rule decides (IBM says rules are "checked" in "sequence" with the default last, but not first-match in so many words; flagged in the UI); the result when no rule triggers; region (subdivision) conditions and rule scripts aren't simulated; the live data usage approval call (a POST, blocked by Safe Mode, and never called by this page); EULA acceptance flows and privacy profiles.
- **Carried forward:** an approval trace from the live `trace: true` response (needs a Safe Mode decision for an evaluate-only POST); per-app purposes; consent expiry reminders; EULA versions; privacy findings into the Posture Auditor; then 7.5 Events & Reports.

#### 7.5 status ✅ (branch `feat/phase7-events`)
- **Done:** `src/lib/events/` (event type catalog with IBM's "Used for" reports, management resources and authentication subtypes; a query builder that quotes lists the way IBM documents and shows the exact call; per-event explanations; server-side redaction); `/events` page; `GET /api/verify/events/explore` (read-only, with `search_after` paging) and a practice-only POST for the lab answer (`VS_EVENTS_PRACTICE_ONLY`). The practice events API now follows IBM's filters: the default type set, quoted `event_type`/`resource` lists, `filter_key`/`filter_value`, `sort_order`, `size` and `search_after` (older narrative events are kept when no type is asked for, so HAR correlation is unchanged). Scenario `who-removed-access`; course `events` (mission, lab IAM-5120 with 3 server checks, quiz); 2 concepts; module guide.
- **Verified:** IBM's "Event types and payloads", "Authentication event payload", "Management event payload", "SSO event payload", the getallevents reference (default types, the quoted-list format, resource needs management, size max 10,000, after_time/after_id) and "Pulling activity and event data" (search_after). Live tenant read-only over 30 days: 2,413 events, 95% `token` (mostly client credentials), then management (application created/deleted, entitlement deleted/granted), authentication `user_password`, and one failed SSO (`CSIAQ0155E The requested OAuth 2.0 Client could not be authenticated.`). **Live token and SSO events include the issued `id_token` (a full JWT), token hashes, session ids and grant ids**; these are removed on the server, and a check of a 500-event response found 0 JWT-like strings.
- **Not verified / limits:** `run report` (`POST /v1.0/reports/{name}`) isn't used; webhooks; event types the live tenant doesn't produce (adaptive_risk, threat, cert_campaign, account_sync, privacy_consent); the live `filter_key`/`filter_value` behaviour (built as documented, not exercised); usernames are shown (as in the console's reports), only credentials are removed.
- **Carried forward:** correlation view (all events for one correlationid); "simulate this sign-in" from an authentication event into the Access Policy Simulator; report runs; CSV export with the same redaction; event-based findings for the Posture Auditor. **Phase 7 is complete.**

#### Posture feeds from Phase 7 ✅ (branch `feat/posture-feeds`)
- **Done:** the Posture Auditor has a fifth pillar, **Identity & governance** (weight 0.15, alongside the existing weights, so scores are unchanged when it can't be read). Its 15 rules (`src/lib/posture/rules-governance.ts`) mirror the high, medium and low findings of the identity-source, lifecycle and privacy reviews; info findings are not posture problems. Each module's read path moved to a shared collector (`src/lib/server/{idsources,lifecycle,privacy}-collect.ts`) used by both its own route and the scan, so the logic lives in one place. A feed that can't be read skips only its rules, with the entitlement it needs. Findings link to the Verify Studio page that teaches the fix. Lifecycle campaign findings now carry `campaignId`. The practice tenant keeps the last 1,000 reads (was 200), so a scan can't push a learner's directory lookups out of the log the checks read.
- **Verified:** on the practice tenant, `healthy` raises no governance findings and the three Phase 7 scenarios raise theirs. On the live tenant (read-only scan): governance 83, with 3 × `IDS-SECRET-READABLE` and 1 × `IDS-UNUSED`; lifecycle and privacy pass. None of the 7 identity-source property values appears in the scan response.
- **Not verified / limits:** deep links for these screens open the console home (`/ui/admin`), since their exact paths are unverified. Access-policy simulator and event findings aren't fed yet.

#### Demo fallbacks onto the practice tenant ✅ (branch `feat/sandbox-fallbacks`)
- **Done:** demo mode now reads from the practice tenant instead of hard-coded answers in the routes.
  - The practice tenant has one discovery document set (`sandbox/oauth-lab.ts`), shaped like a live tenant's: `/oauth2` keeps its endpoints under the issuer, and the legacy issuer `/oidc/endpoint/default` serves them from `/v1.0/endpoint/default`. `DEMO_DISCOVERY_DOC` is now that legacy document, so `discovery`, `test-connection`, X-Ray and the MCP discovery tool all show the same thing.
  - The practice tenant serves FIDO2 relying parties at `GET /config/v2.0/factors/fido2/relyingparties` (`sandbox/fido2.ts`), and the Protocol Lab's capabilities route no longer has a demo branch.
  - The MCP tools `verify_list_applications`, `verify_list_attributes` and `verify_query_audit_events` go through the practice tenant like every other tool. The events tool now reads `event_type`, which is what Verify returns.
  - A live tenant's attribute list is no longer padded with demo attributes when it is empty or unreadable, because a claim mapped to an attribute the tenant doesn't have would fail on save.
  - `DEMO_TENANT_URL` lives in the leaf module `sandbox/urls.ts`, which avoids an import cycle with `sandbox/state`.
- **Bug fixed:** the FIDO2 relying-party path was `/v2.0/factors/fido2/relyingparties`, which returns 405 (`CSIAK4305E`) on a live tenant, so the Passkey Inspector never showed live relying parties. IBM documents `/config/v2.0/...` (reference `list_4`, readMFAMethods or manageMFAMethods). The manifest entry is now verified, and the card shows the documented fields (attestation types, credProtect, metadata enforcement) instead of two fields that don't exist.
- **Verified:** read-only on the live tenant: the corrected path returns 200 with 1 relying party, and the page shows it with a clean console. Discovery endpoint paths were compared with the live tenant's. The wizard gets the live tenant's 61 attributes and the practice tenant's 13.
- **Not changed:** X-Ray still mints demo tokens in `/api/xray/start`, signed with the practice key the discovery JWKS publishes, since the fake API has no authorize or token endpoint.

#### Standing write unlock ✅ (branch `feat/always-unlocked`)
- **Done (user's request):** the Safe Mode unlock dialog has a new duration, **Until I lock it again**, which turns off read-only for that tenant until the admin locks it. It needs a reason like any unlock (and the tenant's name typed for Prod), shows a warning first, and appears as "Write OK · until locked". It is stored in `.verify-workbench/safe-mode.json` (0600), so it survives a restart; time-boxed unlocks stay in memory only. Locking, or deleting the tenant profile, removes it. Enforcement is unchanged: `verifyApiRequest()` still checks every write, and the other gates still apply.
- **Verified:** unit tests (no expiry, per tenant, a reason is required, a timed unlock replaces it), a simulated restart keeps it and locking clears it, and an E2E test that turns it on, reloads, then locks again and confirms the live tenant is read-only. No tenant writes were made.

---

## 4. Module Upgrade Checklist (applied to every module)
1. **Facts**: every endpoint/permission/console path comes from the manifest, with a doc link and `verifiedAt`.
2. **Structure**: page < 150 lines; feature components < 400 lines; business logic in `src/lib/<module>/` with unit tests.
3. **Safety**: every mutating route goes through `guard()` + server Safe Mode; destructive actions get a confirmation dialog and a dry-run diff.
4. **Sandbox**: MSW handlers + at least 2 scenario fixtures.
5. **Tests**: Vitest for logic, a Playwright happy path on the sandbox, and one lab auto-check test.
6. **Learning**: module guide (MDX), at least 3 concepts, at least 1 mission, at least 1 break/fix lab, a 5-question check, and an explain-this-screen overlay.
7. **Accessibility**: keyboard navigation, focus management, ARIA labels; axe check in Playwright.
8. **Docs**: README section plus changelog entry.

---

## 5. Engineering standards & tooling
- **Validation:** Zod schemas for all Verify payloads; derive types from them.
- **Data fetching:** TanStack Query (cache, retries, paging) behind `studioFetch`.
- **Diagrams:** xyflow/React Flow for sequence/flow graphs; Mermaid for static docs.
- **Testing:** Vitest, Playwright, MSW, axe-core.
- **Content:** MDX + front-matter; a CI lint fails if a content page lacks `sources`.
- **Releases:** Conventional Commits; protected `main`; feature branches per module.

---

## 6. Success metrics
- 0 critical/high security findings (re-audit at the end of Phase 0).
- 100% of the endpoints used are in the manifest with `verifiedAt` within 90 days.
- A new admin completes *Verify Admin 101* in at most 2 hours and passes its assessment at 80% or above.
- Every module meets the §4 checklist.
- Playwright suite under 5 minutes; CI green on every PR.

---

## 7. Open questions / to verify next
Last reviewed 2026-12-19. Answered questions are listed in the verification table in §2.

**Needs IBM's docs or a tenant that has the feature**
- **Flow Designer export format:** the path is known (`/v1.0/config/models`). The test tenant returns 403 `CSIBZ0098E`, so the export format and the two flow labs can't be checked live yet.
- **Grants API:** `/v1.0/appgrants` (`readgrants`) is unconfirmed.
- **Admin Console labels:** the exact API-access permission labels shown in the console, and the deep-link paths. `/ui/admin` links open the console home for now.
- **Entitlement update:** `POST /v1.0/owner/applications/{id}/entitlements` returned 405, so lab-not-entitled stays practice-only.
- **Provisioning on custom apps:** adding a provisioning policy with `PUT /v1.0/applications/{id}` returned 405. It probably needs a connector-backed app (lab-leaver-keeps-access).

**Needs a second unlocked tenant**
- The 4 Sync labs (`docs/LIVE-LEARNING-PLAN.md` §9).

**Design decisions (yours)**
- A real-passkey variant of lab-passkey-stolen, which needs a WebAuthn ceremony once in the browser.
- Whether a shared, team-hosted mode is wanted. That would change the auth model from "localhost + token" to full user auth.
- Whether the tenant-wide labs (lab-marketing-consent, lab-idp-public-signup) should ever run live, for example on a dedicated scratch tenant.

**Answered since the first draft**
- Attribute-function syntax: Google CEL with IBM extensions. The tenant rejects non-CEL calls such as `.replace` with `CSIBE2753E` (§5.1, plan §11).
- Theme template paths: verified live (table above).

## 8. Sources
- IBM Verify API documentation index: https://docs.verify.ibm.com/verify/page/api-documentation
- Access policies (`/v5.0/policyvault/accesspolicy`): https://docs.verify.ibm.com/verify/reference/createaccesspolicy
- Attributes & attribute functions (`/v1.0/attributefunctions`): https://docs.verify.ibm.com/verify/reference/attributes
- Branding/themes: https://docs.verify.ibm.com/verify/reference/customization-themes
- Events: https://docs.verify.ibm.com/verify/reference/events
- API clients (pagination): https://docs.verify.ibm.com/verify/reference/getapiclients
- Factors v2.0: https://docs.verify.ibm.com/verify/reference/authentication-factors-20
- Verify changelog: https://docs.verify.ibm.com/verify/changelog
- MCP spec 2025-11-25 changelog: https://modelcontextprotocol.io/specification/2025-11-25/changelog

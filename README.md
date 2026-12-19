# Verify Studio

A local workbench for administrators who are **new to IBM Verify (SaaS)**. It does two jobs at once:

- **Configure and inspect a real tenant** (apps, API clients, directory, MFA, policies, identity sources, themes, flows, privacy, events) through the documented Verify REST API, with guardrails that make every change deliberate.
- **Teach while you do it.** Every module explains what it shows and why, and a built-in **practice tenant** with break/fix labs, missions and quizzes lets you learn without touching production.

It runs on your machine only (`127.0.0.1:10100`). Credentials are stored encrypted locally and never sent to the browser.

> **Scope:** IBM Verify **SaaS** only (`https://<tenant>.verify.ibm.com` and IBM-hosted variants). IBM Verify Access (ISVA/ISAM) is out of scope.

**Contents:** [Modules](#modules) · [Install](#install) · [Configure](#configure) · [Run](#run) · [Connect a tenant](#connect-a-live-tenant) · [Safety model](#safety-model) · [Tests](#tests) · [Testing against a live tenant](#testing-against-a-live-tenant) · [Project layout](#project-layout) · [Troubleshooting](#troubleshooting)

What has been built is listed in **[ROADMAP.md](ROADMAP.md)**. Details per module (APIs, entitlements, writes, courses) are in [docs/MODULES.md](docs/MODULES.md), and the original plan and design decisions in [docs/ROADMAP.md](docs/ROADMAP.md).

---

## Modules

| Area | Page | What it does |
|---|---|---|
| Hub | `/` | Tenants, API clients and permissions ("why 403?", least-privilege builder), app list and edits |
| Learn | `/learn` | Courses: missions, break/fix labs graded against the practice tenant, quizzes, spaced review |
| App Wizard | `/wizard` | Builds and validates a `POST /v1.0/applications` body from IBM's schema, dry run, starter code |
| Token X-Ray | `/xray` | Runs OIDC + PKCE flows, inspects JWTs and SAML responses, token case files |
| HAR Autopsy | `/har` | Reads a browser capture in the page (never uploaded), redacted export |
| Directory | `/directory` | SCIM users and groups, a SCIM filter tutor, OAuth grants |
| MFA Rescue | `/mfa-rescue` | Helpdesk factor resets with enforced caller verification and an audit log |
| Posture Auditor | `/posture` | Versioned rule catalogue, score, history; identity & governance pillar |
| Verify Sync | `/sync` | Snapshot files, semantic diff, dry-run plan, gated apply between environments |
| Flow Linter | `/flows` | Lints Flow designer models, graph view, diff |
| Attribute functions | `/attribute-functions` | Offline CEL engine that matches the tenant, previews, recipes |
| Theme Studio | `/themes` | Theme package linter (layout, scripts, WCAG), safe preview, single-file saves |
| OAuth & passkeys | `/passkey` | `/oauth2` vs legacy endpoint readiness, FAPI 2.0 checklist, DPoP/PAR/token exchange, FIDO2 relying parties |
| MCP server | `/mcp` | MCP 2025-11-25 endpoint for AI agents, per-tenant permissions and audit |
| Access policies | `/policies` | Simulates "what would Verify decide for this sign-in?", draft editor |
| Identity sources | `/identity-sources` | Sign-in previews for users and admins, a source review; secrets stay on the server |
| Lifecycle | `/lifecycle` | Leaver simulator, deprovisioning and adoption review, certification campaigns |
| Privacy | `/privacy` | Data usage approval simulator, privacy rule review, consent counts |
| Events | `/events` | Guided `GET /v1.0/events` builder with plain-language explanations |

Press `Cmd+K` to jump anywhere, `Cmd+J` for the API activity log (each call explained, with the entitlement it needs and its IBM doc page) and `Cmd+/` for the protocol reference. **Guided** mode (top bar) adds explanations throughout.

## Install

Requirements:
- **Node.js 20.9 or later** (Next 16's minimum; developed on Node 24) and npm.
- **Google Chrome**, for the end-to-end tests (Playwright uses the installed Chrome, no browser download).
- macOS or Linux. Windows should work under WSL; it isn't tested.

```bash
git clone https://github.com/anillevi/verify-studio.git
cd verify-studio
npm install
```

## Configure

Nothing is required to start: the practice tenant works out of the box. All settings are optional; [`.env.example`](.env.example) lists them.

| Item | Where | Notes |
|---|---|---|
| Encryption key | `.env.local` → `VERIFY_STUDIO_ENCRYPTION_KEY` | Generated on first tenant save (256-bit). Keep it: without it the saved tenants can't be decrypted. |
| Saved tenants | `.verify-workbench/tenants.json` | AES-256-GCM, mode 0600. Add tenants in the UI, not by hand. |
| Local API token | `.verify-workbench/api-token` | Generated on first run. Needed by non-browser callers (MCP bridge). |
| Extra tenant hosts | `VERIFY_STUDIO_ALLOWED_TENANT_HOSTS` | Comma list for vanity domains, e.g. `login.acme.com,*.idp.acme.com`. Default allow-list: `*.verify.ibm.com`, `*.ice.ibmcloud.com`, `*.ibmcloudsecurity.com`. |
| Call log (tests) | `VERIFY_STUDIO_CALL_LOG=1` | Records every Verify call (masked) for the live test report. Off by default; `npm run test:live` turns it on for its own server. |

Everything under `.verify-workbench/` and `.env.local` is gitignored. Other files you'll find there: `safe-mode.json` (standing write unlocks), `mcp-policy.json`, the audit logs (`*-audit.jsonl`), `posture-history.jsonl` and `theme-backups/`.

## Run

```bash
npm run dev          # http://127.0.0.1:10100 (Turbopack)
npm run build && npm run start   # production build on the same port
npm run mcp:stdio    # MCP stdio bridge for AI agents (the app must be running)
```

The app starts in **demo mode** on the practice tenant. Switch with the flask button in the top bar. To practise, open `/learn`, pick a course and start a lab; it loads its scenario on the practice tenant.

## Connect a live tenant

1. In the Verify admin console (`https://<tenant>.verify.ibm.com/ui/admin`), go to **Security → API access → Add API client**.
2. Give it the entitlements for what you want to do. Verify Studio's **API clients & permissions** panel computes the smallest set for chosen tasks. A typical read-mostly set:

   | To | Entitlement |
   |---|---|
   | List and edit applications | `manageAppAccessAdmin` (Manage application lifecycle) |
   | Read directory attributes | `readAttributes` |
   | Browse users and groups | `readUserGroups` |
   | Read API clients / create them | `readAPIClients` / `manageAPIClients` |
   | Access policies | `readAccessPolicies` |
   | Identity sources | `readIdentitySources` |
   | Themes | `readTemplates` (`manageTemplates` to save) |
   | MFA methods, FIDO2 relying parties | `readMFAMethods` |
   | Events | `readReports` |
   | Privacy | `readPurpose`, `readPrivacyPolicy`, `readPrivacyConsent` |
   | Certification campaigns | `manageAccessCertification` |

   The names come from IBM's API client documentation; Verify rejects names that aren't in it (for example `readApplications` gives `CSIAB3718E`).
3. Copy the client ID and secret, then in Verify Studio choose **Add Verify Tenant**, enter the base URL, ID and secret, pick an environment (Dev, Stage, Prod) and **Test connection**.
4. To run live OIDC flows in Token X-Ray, add `http://localhost:10100/api/xray/callback` to the app's redirect URIs.

## Safety model

- **Read-only by default.** Every write to a live tenant is refused (`SAFE_MODE_READ_ONLY`) unless the tenant is unlocked. The check is on the server, in `verifyApiRequest()`, so no page or client header can skip it.
- **Unlocking:** click **Read-only** in the top bar, give a reason and pick a duration: 5–60 minutes (held in memory; a restart re-locks), or **Until I lock it again** (stored in `.verify-workbench/safe-mode.json`; survives restarts). Prod tenants also need their name typed. Click **Write OK** to lock again.
- **Module gates stay on when unlocked.** Access policies, identity sources, lifecycle and privacy are simulate-only on live tenants; flows and attribute saves are practice-only; theme saves refuse files with critical findings and back up the old file; Sync needs the target's name typed; MFA resets need recorded caller verification.
- **Local API guard:** only loopback `Host`s, same-origin browser calls, JSON bodies and (for non-browser callers) the local API token.
- **Live learning runs:** a mission or lab run on **My tenant** shows a preflight first (the permissions it needs and what it creates). Labs that create resources need writes unlocked, name everything `vs-learn-…`, and ask what to delete when you finish. Anything kept is listed under **Leftovers** on the Learn page. On a Prod-tagged tenant, you type the tenant name on every Start.
- **Secrets stay on the server:** client secrets, identity-source properties, consent records and tokens inside events are never sent to the browser.

## Tests

```bash
npm run typecheck    # TypeScript
npm run lint         # ESLint (Next 16 flat config, incl. jsx-a11y and React Compiler rules)
npm test             # Vitest unit tests (~350)
npm run test:e2e     # Playwright + axe, ~100 tests on the practice tenant
```

`test:e2e` starts the dev server if it isn't running (reuses it if it is). The learning specs share the practice tenant, so they run one after another in a fixed project order; smoke and accessibility tests run in parallel. Tips:

- After code changes, open a few pages first (or run once) so routes are compiled; a cold route can take several seconds and time out a step.
- If one learning test fails, the projects after it are skipped. Rerun one project with `npx playwright test --no-deps --project=<name> --workers=1`.
- The `safe-mode-ui` and `security` specs use a saved non-Prod tenant if you have one (no writes; they unlock and re-lock).

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests and the E2E suite.

## Testing against a live tenant

`npm run test:live` runs an API-level suite against one of your saved tenants and writes an **HTML report** listing every module, every test and every Verify call, with method, URL, status, timing, **request and response headers and bodies**.

### 1. Prepare the tenant

- Save the tenant in Verify Studio (above) and check **Test connection** passes.
- Use a Dev or Stage tenant you own. The API client needs the entitlements of the modules you want covered; an area it can't read is reported with Verify's error, not hidden.
- **Read tests** need nothing else.
- **Write tests** run only when the tenant is unlocked. For a test tenant, choose **Until I lock it again** in the unlock dialog. If the tenant is read-only, the write tests are skipped with a message.

### 2. Run

```bash
# Everything (reads, then writes if the tenant is unlocked)
VS_LIVE_TENANT=<saved label, id prefix or host> npm run test:live

# Reads only
VS_LIVE_TENANT=<...> npm run test:live:read

# Then open the report
open live-report/index.html         # macOS (xdg-open on Linux)
```

The suite starts its **own** Verify Studio on port **10101** with the call log on (`VERIFY_STUDIO_CALL_LOG=1`, build folder `.next-live`), so your normal dev server on 10100 keeps running and never records anything. The run takes about a minute.

### 3. What it does

| Spec | Covers |
|---|---|
| `e2e/live/read.spec.ts` | A live learning run of Explore the Directory (preflight, start, grade from a real profile view, finish); token and discovery; applications, API clients, attributes; users, groups, one user and their factors, helpdesk audit; posture scan; access policies; identity sources (checks no secret value leaves the server); lifecycle, privacy, events; themes, flows, attribute-function context and a pure preview; protocol capabilities and FAPI readiness; Sync snapshot |
| `e2e/live/write.spec.ts` | **Creates, changes and deletes its own resources**, named `vs-e2e-<timestamp>`: an OIDC app (create, read, edit redirect URIs, delete) and a disabled API client (create, change entitlements, delete). **Edits existing configuration and restores it**: appends a comment to the default theme's footer template, reads it back, and writes the original back in a `finally` block, then checks it matches. Also checks that the simulate-only modules still refuse live edits when the tenant is unlocked. |

If a write test fails midway, its cleanup still runs. To check by hand, search the tenant for `vs-e2e-`. Theme files changed by the suite are also backed up in `.verify-workbench/theme-backups/`.

### 4. The report

- `live-report/index.html`: one file, no external assets. Summary (tests, passed, failed, Verify calls, writes), then each module → test → call. Failed tests open automatically. Each call shows request headers and body on the left, response headers and body on the right.
- **Masking:** Authorization headers, cookies, client secrets, access/refresh/ID tokens, passwords, authorization codes and anything shaped like a JWT are replaced with `«masked»` on the server before they are recorded, so the report holds no credentials. It does contain tenant data (user names, group names, app settings), so treat it like an export of the tenant and don't commit it (`live-report/` is gitignored).
- `live-report/playwright/`: Playwright's standard HTML report, with traces and errors.

### 5. Options

| Variable | Default | Meaning |
|---|---|---|
| `VS_LIVE_TENANT` | (required) | Saved tenant: exact label, id prefix, or host prefix |
| `VS_LIVE_BASE_URL` | `http://127.0.0.1:10101` | Use an already running Verify Studio instead. It must have `VERIFY_STUDIO_CALL_LOG=1`. |
| `VS_LIVE_REPORT` | `live-report/index.html` | Where to write the report |

## Project layout

```
src/proxy.ts             Local API guard for /api/* (Next 16 "proxy", formerly middleware)
src/app/                 Next.js pages and API routes (/api/verify/* talk to Verify)
src/components/          UI, one folder per module
src/hooks/               useResource (data loading per tenant/query) and afterCommit
src/lib/<module>/        Pure logic per module (parsers, engines, rule catalogues), unit tested
src/lib/server/          Server-only code: verify-client (the one path to Verify), safe-mode,
                         tenant-store, request-guard, call-log, collectors, audits
src/lib/server/sandbox/  The practice tenant: a stateful fake Verify API and scenarios
src/lib/learning/        Course content; checks are in src/lib/server/learning/
src/lib/verify-api/      API manifest (endpoint, entitlements, IBM doc link, verified or not)
e2e/                     Playwright specs on the practice tenant; e2e/live/ for live tenants
scripts/                 MCP stdio bridge
```

To add a module: a page under `src/app/<tool>/`, routes under `src/app/api/verify/<tool>/` that call `verifyApiRequest()`, `studioFetch()` on the client (Safe Mode and the activity log come for free), `useResource()` to load data (it drops stale responses when the tenant changes), an entry in `src/lib/modules.ts`, a practice-tenant handler in `src/lib/server/sandbox/`, and a course in `src/lib/learning/`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `SAFE_MODE_READ_ONLY` (403) | The tenant is read-only. Unlock it in the top bar. |
| `CSIAB3718E The entitlement [...] is invalid` | The entitlement name isn't one Verify knows. Use the names in the table above or IBM's API client docs. |
| A 403 naming an entitlement | The API client lacks it. **API clients & permissions → Why 403?** shows which one. |
| `CSIBZ0098E` on Flows | The tenant isn't subscribed to Flow designer. |
| `LOCAL_API_ORIGIN_REJECTED` / `LOCAL_API_HOST_REJECTED` | A non-browser request without the right `Origin` or local API token. Use the UI, or send `x-verify-studio-token`. |
| Saved tenants are gone or unreadable | `.env.local` (the encryption key) was removed or changed. Restore it. |
| `VS_CALL_LOG_OFF` from the live suite | The server it talks to wasn't started with `VERIFY_STUDIO_CALL_LOG=1`. Let `npm run test:live` start its own, or set the variable. |
| E2E step times out after a code change | Cold route compile. Open the page once, then rerun. |

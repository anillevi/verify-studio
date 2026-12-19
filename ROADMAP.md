# Roadmap: what's done

Verify Studio started as an LLM-generated configuration tool. The goal of the work below was to make it a **trustworthy workbench and a learning environment for administrators new to IBM Verify (SaaS)**: every screen should both do the job and teach the job.

- The original plan, baseline review and design decisions: [docs/ROADMAP.md](docs/ROADMAP.md)
- What each module does and which APIs it uses: [docs/MODULES.md](docs/MODULES.md)
- How to install, run and test: [README.md](README.md)

Status as of **2026-12-18**: all planned phases are done. Pull requests are on `github.com/anillevi/verify-studio`.

## Done

| # | Item | PR | Merged |
|---|---|---|---|
| — | Baseline import and roadmap | #1 | 2026-12-15 |
| 0 | **Safety and truth foundation**: server-side Safe Mode, local API guard (DNS rebinding, CSRF, local token), tenant host allow-list, Verify API manifest with doc links, first tests | #2 (shipped with Phase 2) | 2026-12-16 |
| 1 | **Practice tenant and learning engine**: stateful fake Verify API on the same code path as live, scenarios, `/learn` with missions, labs, quizzes, spaced review, "explain this call" | #2 (shipped with Phase 2) | 2026-12-16 |
| 2.1 | **API clients and permissions**: documented entitlements, "why 403?", least-privilege builder | #2 | 2026-12-16 |
| 2.2 | **App Wizard**: IBM application schema, dry run, app edits, SSO labs | #2 | 2026-12-16 |
| 2.3 | **Token X-Ray**: split, SAML blueprint, step-through sequence, token case files | #3 | 2026-12-16 |
| 3.1 | **Directory**: SCIM filter tutor, real paging, SCIM lab | #4 | 2026-12-16 |
| 3.2 | **MFA Rescue**: enforced caller verification, two-step confirm, audit log, vishing drills | #5 | 2026-12-16 |
| 3.3 | **HAR Autopsy**: in-browser only, redaction corpus, HAR course | #6 | 2026-12-17 |
| 4.1 | **Posture Auditor**: versioned rules, entitlement risk table, history and trend, NHI hygiene course | #7 | 2026-12-17 |
| 4.2 | **Verify Sync**: snapshot files, semantic diff, dry-run plan, gated apply, change-management course | #8 | 2026-12-17 |
| 4.3 | **Flow Linter** on the documented Flow designer API: 16 rules, graph view, compare | #9 | 2026-12-17 |
| 5.1 | **Attribute Function Playground**: offline CEL engine (matches 201/203 live results), gated live preview | #10 | 2026-12-17 |
| 5.2 | **Theme Studio**: zip reader, 15-rule theme linter, safe preview, single-file saves with backup | #11 | 2026-12-17 |
| 6.1 | **OAuth 2.1, FAPI 2.0 and passkeys**: `/oauth2` vs legacy readiness, FAPI checklist, hardening edit | #12 | 2026-12-18 |
| 6.2 | **MCP server** on 2025-11-25: version negotiation, structured output, per-tenant permissions, audit | #13 | 2026-12-18 |
| 7.1 | **Access Policy Simulator** with draft editor | #14 | 2026-12-18 |
| 7.2 | **Sign-in and Identity Sources**: previews and review, secrets kept on the server | #15 | 2026-12-18 |
| 7.3 | **Lifecycle and Access Reviews**: leaver simulator, deprovisioning review, campaigns | #16 | 2026-12-18 |
| 7.4 | **Data Privacy and Consent**: approval simulator, rule review, consent counts | #17 | 2026-12-18 |
| 7.5 | **Events and Reports** explorer with plain-language explanations and redaction | #18 | 2026-12-18 |
| — | **Posture feeds from Phase 7**: identity and governance pillar | #19 | 2026-12-18 |
| — | **Demo fallbacks onto the practice tenant**; FIDO2 relying-party path fixed (`/config/v2.0/...`) | #20 | 2026-12-18 |
| — | **Standing write unlock** ("until I lock it again"), persisted per tenant | #21 | 2026-12-18 |
| — | **Housekeeping**: README rewrite, this file, live-tenant test suite with HTML call report, API client create fix, entitlement name fixes | #22 | 2026-12-18 |
| — | **Dependency upgrades** to clear `npm audit` (0 vulnerabilities): Next 16 (middleware → `src/proxy.ts`, ESLint CLI with flat config), zod 4, vitest 5 | #23 | 2026-12-18 |
| — | **React Compiler rules clean**: shared `useResource` loader (no state set inside effects, stale responses dropped on tenant switch), "adjust state during render" for resets, `key` remounts for per-item forms; rules back to errors | this PR | — |
| — | **Live learning L0**: run missions and labs on your own tenant (preflight, Prod typed confirm, cleanup asked every time, Leftovers, "Done on a real tenant"); first live item: Explore the Directory | #26 | — |
| — | **Live learning L1**: 19 more items live, graded on what the learner does (X-Ray, HAR, drills, flows, attribute preview, events, MCP, six tour missions) | #27 | — |
| — | **Live learning L2**: first OIDC app and least-privilege client, graded against a Start baseline, with learner-created resources offered for cleanup | #28 | — |
| — | **Live learning L3**: 9 planted-problem labs (apps, disabled API clients, SCIM users/groups/factors), fixed through Studio's own routes | #29 | — |
| — | **Live learning L4**: attribute-function and theme labs on planted `vs-learn-` attributes and unassigned themes; the playground saves only lab attributes on live | #30 | — |
| — | **Live learning L5**: policy lab on an unassigned `vs-learn-` policy; events lab on a real change Start makes | #31 | — |
| — | **Live learning L6**: lockout lab as a disabled account; stolen-device lab with a labelled TOTP | this PR | — |

Each phase was built on its own branch and checked against IBM's API reference before merging. Unverified facts are marked as such in the manifest (`src/lib/verify-api/manifest.ts`) and listed below.

## Quality gates (current)

- `npm run typecheck`, `npm run lint` (including the React Compiler rules at their defaults): clean; `npm audit`: 0 vulnerabilities
- `npm test`: 382 unit tests
- `npm run test:e2e`: 104 Playwright tests on the practice tenant (live learning UI with mocked tenant calls), with axe accessibility checks
- `npm run test:live`: 34 API-level tests on a real tenant (read, plus create/edit/delete and edit-and-restore when unlocked) with an HTML call report

## Known limits and open items

- **Not verified in IBM's docs:** the OAuth grants API (`/v1.0/appgrants`), a Safe-Mode-style unlock API on the tenant side, and `/ui/admin` deep links. These are marked unverified in the manifest.
- **Simulate-only on live tenants by design:** access policies, identity sources, lifecycle and privacy edits. Flow saves and attribute-function saves are practice-tenant only.
- **Token X-Ray** still creates its demo tokens in `/api/xray/start` rather than on the practice tenant.
- **Live learning** (`docs/LIVE-LEARNING-PLAN.md`): L0–L6 are done: 39 of 48 missions and labs run live. The Sync labs wait for a second unlocked tenant, lab-not-entitled waits on IBM's entitlement API, the flow labs wait on Flow Designer access, and three tenant-wide labs stay practice-only (plan §13).
- **Not started:** an AI tutor (Phase 1C), a shared team-hosted mode (would need real user authentication), OAuth for the MCP endpoint with Verify as the authorization server.

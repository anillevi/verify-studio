# Live Learning: plan

Goal: every learning path can also run against a **real tenant** the learner
connects, so they practise on real IBM Verify instead of a simulation. The
practice tenant (Demo) stays exactly as it is and remains the default.

Status: plan agreed (decisions in §6, 2026-12-18). **L0–L6 built**: 39 of 48 missions and labs run live. The Sync labs wait for a second unlocked tenant (§9), lab-not-entitled waits on IBM's entitlement API (§10), the two flow labs wait on Flow Designer access (§11), and three tenant-wide labs stay practice-only (§12). See §7.

## 1. How learning works today

| Piece | Where | Tied to the practice tenant because |
|---|---|---|
| Content: 19 paths, 48 missions/labs, 19 quizzes | `src/lib/learning/content-*.ts` | Every mission/lab names a `scenario` (a `SandboxScenarioId`). |
| Start | `POST /api/learning {action:"start"}` | Calls `loadSandboxScenario()`, which rebuilds the in-memory fake tenant. |
| Check | `POST /api/learning {action:"check"}` → `runChecks()` | Each check is a sync `(SandboxState) => result`. It reads the fake tenant directly. |
| Runner UI | `practice-item-runner.tsx` | Forces `setDemoMode(true)` on Start. |
| Activity evidence | X-Ray inspect, HAR cases, flows lint, events answers, MFA drills, attribute-function previews | Written into `getSandboxState()` (some only when the tenant is the sandbox). |
| Fixed identities | e.g. `demo-u-marcus`, `fac-marcus-totp`, `demo-apic-helpdesk`, ticket `INC-1187` | Checks match on these hard-coded ids and names. |
| Live write gates | `VS_POLICIES_LIVE_READ_ONLY`, `VS_IDSOURCES_LIVE_READ_ONLY`, `VS_LIFECYCLE_LIVE_READ_ONLY`, `VS_PRIVACY_LIVE_READ_ONLY`, `VS_FLOWS_LIVE_PUBLISH_DISABLED`, `VS_ATTRFN_LIVE_SAVE_DISABLED`, `VS_EVENTS_PRACTICE_ONLY` | Seven routes refuse live writes by design. |

Quizzes already work anywhere, because they never touch a tenant.

## 2. What "live" means per item

Each lab or mission has two parts:

1. **Starting state.** A scenario plants a problem, such as a locked user or a ROPC app.
2. **Grading.** Checks read the result.

On a live tenant, both parts must come from real API calls. The 48 items fall into four groups.

### Group A: Evidence only (no planted state). 20 items, easy.

These items grade what the learner did in Studio, not what the tenant contains.

| Path | Items | Evidence |
|---|---|---|
| debugging-tokens | 4 X-Ray labs | Case inspected, plus diagnosis. The cases are built-in token samples. |
| har-reading | 4 HAR labs | Case opened, plus diagnosis. The HAR is built in. |
| helpdesk-rescue | lab-vishing-drills | Drill answers |
| admin-101 | m-explore-directory | A user profile read |
| orchestration-basics | m-read-a-flow | Flows linted |
| attribute-functions | m-first-expression | A preview was run |
| branding-themes / modern-auth / ai-agents / access-policies / identity-sources / lifecycle / privacy / events | 8 "map" missions with no checks | Nothing to grade; the learner reads the live tenant's own data. |

Work needed:
- Record evidence per *learner session* instead of inside `SandboxState`. See §3.1.
- Record live reads, such as a user profile opened, a flow linted or a preview run.

The X-Ray and HAR cases stay synthetic. The case is a teaching artefact, and the learner's tenant just supplies context such as the issuer and JWKS. They can also be run against their own tokens, but that wouldn't be graded.

### Group B: The learner creates something new. 5 items, medium.

| Item | Creates | Live grading |
|---|---|---|
| m-first-oidc-app | An OIDC app | Find apps created since Start, by id diff or a `vs-learn-` prefix, then grade their grants, PKCE and redirects. |
| m-least-privilege-client | API client "Reporting Reader" | Read the client back and grade its entitlements and IP filter. |
| m-promote-first-app, lab-sync-ropc, lab-sync-hotfix | Promotion between two tenants | **Requires two saved live tenants** (decision 3): a source and a different target. Practice can't stand in for either side in live mode. Start seeds the source (and, for the hotfix lab, the target), and grading reads the target plus the sync audit. If fewer than two live tenants are saved, the items show "Needs a second live tenant". |

Work needed:
- Have Start take a snapshot of resource ids.
- Have Check diff against that snapshot.
- At Finish, **ask** what to clean up (decision 4). See §3.5.

### Group C: Planted problem, then the learner fixes it. 18 items, the real work.

Start has to **create a broken resource on the live tenant**. Every one gets the `vs-learn-<item>-<ts>` prefix. Check grades the fix. At Finish or Abandon, the learner is asked whether to remove it (decision 4).

| Item | Seed on live (the API involved) | Feasibility |
|---|---|---|
| lab-locked-out | A test user (`POST /v2.0/Users`, notify NONE) with TOTP, SMS and email factors, then disabled with `PATCH /v2.0/Users/{id}` `active:false` | ✅ **Live variant: disabled account** (decision 2). `pwdAccountLockedTime` is read-only, so the live lab plants a *disabled* user instead. The ticket is reworded ("Marcus can't sign in; his account shows disabled"), and the live checks are "re-enabled" and "factors kept". The practice version keeps the real lockout. |
| lab-lost-device | A test user with TOTP, SMS and email OTP factors, one labelled "Lost iPhone" | ✅ Uses the documented create endpoints. Checks look for the user's factors by enrollment id. |
| lab-passkey-stolen | A user with a passkey plus TOTP | ⚠️ A passkey can't be created by the API. It needs a real WebAuthn ceremony. **Option:** the learner registers a passkey for the test user once, or the lab uses a TOTP factor marked "stolen". |
| lab-ropc-app | An app with the password grant | ✅ Uses `POST` applications. |
| lab-redirect-mismatch / lab-not-entitled / lab-wrong-nameid / lab-fapi-payments | Broken OIDC/SAML apps; for not-entitled, a test user and group | ✅ The app and group create APIs are already in the manifest or IBM docs (`creategroup`, `patchgroup`). |
| lab-missing-entitlement / lab-nhi-ci-client / lab-agent-client | API clients with wrong entitlements | ✅ Studio already creates and deletes API clients live (PR #22). The "still deploys" and "refusal seen" checks need rework. |
| lab-scim-filters | A known set of test users and groups (external email, sales, admins) | ✅ The users and groups are created. Grading runs the learner's filter **restricted to the seeded users**, so real users don't change the answer. |
| lab-attrfn-claim / lab-attrfn-missing | Custom attributes with a function | ✅ The create and update endpoints are documented (`af-createattribute`, `af-updateattribute`). Only the attributes Studio creates are touched. |
| lab-theme-contrast / lab-theme-login | A new theme (`registerthemetemplates`) with broken CSS or login | ✅ Uses a **new** `vs-learn-` theme, never `default`. It is deleted with `deregistertheme`. |
| lab-flow-publish / lab-flow-redirect | Flow models | ⚠️ The API exists (`fm-post_v1-0-config-models`), but on this tenant the flows endpoint returns `403 CSIBZ0098E`, so it depends on entitlement or licence. Offer it only when a read probe succeeds. |

### Group D: Changes to tenant-wide settings. 5 items, high risk.

| Item | Why it's risky | Proposal |
|---|---|---|
| lab-policy-order | Changing a real access policy can lock everyone out | Create a **new** `vs-learn-` policy (`updateaccesspolicy` already exists, plus create). Assign it to nothing, or only to the lab's test app, then grade it with the simulator. |
| lab-idp-public-signup | Identity sources control who can sign in at all | Grade only. Have the learner **review** their real sources and answer questions, and keep edits practice-only. Turning on a seeded GitHub identity provider needs real OAuth credentials. |
| lab-leaver-keeps-access | Lifecycle changes suspend real accounts | Seed a test user and a test app with provisioning off, so the learner flips flags on those only. Leave campaigns out on live (`manageAccessCertification` may be missing). |
| lab-marketing-consent | Privacy rules apply tenant-wide | Create a `vs-learn-` purpose and rule (`managePurpose`, `managePrivacyPolicy`) and grade with DUA (`assessdatausageapproval`). |
| lab-who-removed-access | Needs a planted history of events | Events can't be inserted. **Option:** Start performs the real change itself, removing a test user's entitlement with the learner's client, and the learner then finds that event. Events can take minutes to appear, so the lab needs a "waiting for event" state. |

## 3. Engineering work

### 3.1 Learner session store (foundation)

A new `src/lib/server/learning/session.ts` keeps one record per run, `{ itemId, tenantId, mode: "practice"|"live", startedAt, seeded: ResourceRef[], baseline, evidence }`. It is persisted to `.verify-workbench/learning-sessions.json`, with ids only and no secrets.

- The evidence writers (X-Ray, HAR, drills, flows lint, events answers, attribute-function previews, directory reads) write to the session, not to `SandboxState`.
- In practice mode the session *also* mirrors into `SandboxState`, so the existing checks keep working unchanged.

### 3.2 Async, tenant-aware checks

- Change `CheckFn` to `(ctx: CheckContext) => Promise<Result>`. The context offers:
  - `ctx.mode`
  - `ctx.session`
  - `ctx.read(apiDef, params)`: goes through `verifyApiRequest`, so the manifest, entitlements and call log still apply.
  - `ctx.sandbox` (practice only)
- Practice adapters wrap the existing 70+ sync checks: `async (ctx) => old(ctx.sandbox)`. No grading logic changes.
- Live checks are added **per item, alongside the practice ones**. They are declared as `liveChecks?: CheckDefinition[]` on the item when the labels differ, for example "disabled" instead of "locked".

### 3.3 Live scenario seeders

`src/lib/server/learning/live-seeds/<path>.ts` exports `{ seed(ctx), teardown(ctx), preflight(ctx) }` per item.

- **preflight:** confirms the client holds the needed entitlements (via the existing entitlement map), writes are unlocked, and, if the tenant is tagged **Production**, that the learner has typed the confirmation (decision 1). It lists exactly what will be created before the learner agrees.
- **seed:** creates resources named `vs-learn-<item>-<ts>`.
  - Users get `notifyType:"NONE"` and an `example.invalid` email domain, so no real mail is sent.
  - Every created id is stored in the session.
- **teardown:** deletes only the ids recorded in the session. It is safe to run again, and a 404 counts as success.
- Fixed ids in check details ("Marcus", `fac-marcus-totp`) become session lookups, such as `session.seeded.user("marcus")`.

### 3.4 Lift live write gates *for lab-owned resources only*

The seven routes in §1 stay read-only for real resources. Each one gains a narrow exception: a write is allowed when the target id is in an **active live learning session's** `seeded` list. One shared helper, `isLabOwnedResource(tenantId, kind, id)`, decides this, and each route gets a unit test showing real resources are still refused.

### 3.5 UI

- **Runner:** a mode toggle, "Practice tenant (safe, instant)" or "My tenant: <name>". The runner stops forcing `setDemoMode(true)` in live mode.
- **Preflight panel:**
  - The entitlements needed and whether each one is held or missing.
  - What will be created.
  - Cleanup promise.
  - The tenant's environment badge. **Production** tenants are allowed only after the learner types the tenant's name exactly (decision 1). The confirmation is stored in the session and asked again on every Start, never remembered.
- **Live run:**
  - Start shows **Seeding…**.
  - Check makes real calls, and the call log shows them, which teaches the API too.
  - **Finish:** a cleanup dialog *every time* (decision 4) lists each `vs-learn-` resource with a checkbox, all ticked by default. The choices are **Delete selected** and **Keep all for now**. Anything kept appears under Leftovers. Abandoning a run (Restart, or switching items) opens the same dialog.
- **Path cards:** a "Live-ready" badge per item. Items that can't run live (for example, flows when the flows API returns 403) show "Practice only: why".
- **Progress (decision 5):** a live pass is recorded separately from a practice pass. `ItemProgress` gains `liveCompletedAt?: string` and `liveTenantLabel?: string` (a label only, no tenant id). Cards show a **Done on a real tenant** badge, and the learning hub counts "completed" and "done on a real tenant" as two separate totals. A practice pass is still what unlocks the item and course completion, so existing progress keeps its meaning.
- A **Leftovers** view lists every `vs-learn-` resource on the tenant and offers one-click cleanup for abandoned sessions.

### 3.6 Tests

- **Unit:** every live seeder against the fake API, which already exposes the same REST shape. In CI, live mode runs against the sandbox *as if it were live*.
- **Live suite:**
  - A `learning-live.spec.ts` per path: seed, apply the known fix through the Studio routes, check that it passes, tear down, and assert that no `vs-learn-` resources are left.
  - Runs on the live test tenant (`VS_LIVE_TENANT`).

## 4. Safety rules (non-negotiable)

1. Live learning is opt-in per run and writes must be unlocked. A Production-tagged tenant needs its name typed on every Start.
2. Studio only writes to resources it created in the session. It never edits `default` themes, existing policies, real users or real identity sources.
3. Every created resource gets a `vs-learn-` prefix and is recorded server-side, so cleanup can't be skipped by a client crash.
4. Users are created with email notifications off and `example.invalid` addresses.
5. Learner secrets, such as the API client secret shown once, are never put in the session file or the call log.

## 5. Phased delivery

| Phase | Scope | Items made live | Size |
|---|---|---|---|
| L0 | Session store, async check engine, practice adapters, runner mode toggle, preflight with the Production typed confirmation, and the "done on a real tenant" progress field. No behaviour change in practice mode. | 0 (foundation) | M |
| L1 | Group A: evidence-only items plus the 8 map missions | 20 | S |
| L2 | Group B: create-and-grade, the cleanup dialog and the Leftovers view. Sync needs two live tenants. | 5 | M |
| L3 | Group C apps, API clients and directory: ROPC, redirect, not-entitled, NameID, FAPI, missing entitlement, NHI CI, agent client, SCIM filters, lost device | 10 | L |
| L4 | Group C attributes, themes and flows (flows gated on the probe) | 6 | M |
| L5 | Group D, using the safe variants above | 5 | L |
| L6 | Rework the labs that can't be planted: lab-locked-out becomes a live "disabled account" variant; for lab-passkey-stolen, see open question 6 | 2 | S |

## 6. Decisions (agreed 2026-12-18)

| # | Question | Decision | Where it lands |
|---|---|---|---|
| 1 | Production tenants | **Allowed after a typed confirmation**: the learner types the tenant's name, again on every Start | §3.3 preflight, §3.5 preflight panel, §4 rule 1 |
| 2 | Account-lock lab on live | **Disabled-account variant** on live. The practice version keeps the lockout. | §2 Group C (lab-locked-out), L6 |
| 3 | Sync labs | **Require two live tenants** (source and target) | §2 Group B, L2 |
| 4 | Cleanup | **Ask each time**, with a per-resource checklist and Leftovers for anything kept | §3.5 live run, §2 Groups B and C |
| 5 | Progress | **Separate "Done on a real tenant" mark** (`liveCompletedAt`) | §3.5 progress, L0 |

### Still open

6. **lab-passkey-stolen on live:** the learner registers a real passkey for the test user once (most realistic, needs a browser ceremony), or the lab uses a TOTP factor labelled "stolen" (fully automatic). Proposed default: the TOTP variant, unless you say otherwise. This can be decided when L6 starts. **Built in L6 with the proposed default** (a TOTP labelled "stolen"; see §13). A real-passkey variant can follow if wanted.

## 7. What L0 shipped

| Piece | File |
|---|---|
| Session store: one record per live run, with seeded ids, baseline and evidence (`.verify-workbench/learning-sessions.json`, 0600, no secrets) | `src/lib/server/learning/session.ts` |
| Live check engine: `registerLiveItems`, async checks with `ctx.get`, seeding with `ctx.send`/`track`/`name` | `src/lib/server/learning/live-engine.ts` |
| Preflight, start (Prod typed confirm on every Start, Safe Mode for seeding), check, finish/cleanup | `src/lib/server/learning/live-run.ts` |
| Teardown, limited to `vs-learn-` names and kinds with a documented delete: application, API client | `src/lib/server/learning/live-teardown.ts` |
| Live items registry (L0: `m-explore-directory`, graded from a real profile view) | `src/lib/server/learning/live-items.ts` |
| `POST /api/learning` with `mode:"live"` (preflight, start, check, finish); `GET/POST /api/learning/leftovers` | `src/app/api/learning/` |
| Runner toggle (Practice or My tenant), live panel, cleanup dialog (asked every time), Leftovers panel, "Done on a real tenant" badge and count | `src/components/learning/` |
| Progress: `liveCompletedAt` and `liveTenantLabel`, separate from the practice pass | `src/lib/learning/progress.ts` |

Practice mode is unchanged: no `mode` in the request means the practice tenant, as before.

**Adding a live item** (L1 and later): add an entry to `live-items.ts` with its `endpoints` (for the preflight entitlement check), what it `creates`, an optional `seed` that calls `track()` for each created resource *before* doing anything else that can fail, and a `liveChecks` function for each check id. Add a teardown kind to `live-teardown.ts` for any new resource type, using a manifest path.

## 8. What L1 shipped

20 items are live, and none of them writes to the tenant (`src/lib/server/learning/live-items-l1.ts`):

| Items | Graded from |
|---|---|
| 4 Token X-Ray labs, 4 HAR labs, vishing drills | The same built-in case files and answers as practice. Evidence is recorded on every open live session (`recordLiveEvidenceAnyTenant`, `recordLiveAnswerAnyTenant`) by `/api/xray/inspect`, `/api/xray/cases`, `/api/har/cases` and `/api/mfa/drills`. |
| m-read-a-flow | Two different flows opened from the tenant (`/api/verify/flows`). Live steps don't name the practice flows. |
| m-first-expression | A successful pure preview against a real user (`/api/verify/attribute-functions/preview`). |
| m-event-types | An events load with no type selected, then one with Token (`/api/verify/events/explore`). |
| m-mcp-boundary | An MCP tool call for this tenant after the run started, ok or refused (MCP audit). |
| 6 tour missions (themes, protocol readiness, policies, sign-in map, lifecycle, privacy) | The module was loaded from this tenant (`viewed` evidence in each GET route). |

When a run starts, the panel points Studio at that tenant, so the module steps count. If the learner switches away, the panel offers **Use <tenant>**.

The live suite runs Explore the Directory and all six tour missions on the test tenant.

## 9. What L2 shipped

| Item | Live behaviour |
|---|---|
| m-first-oidc-app | Start records the ids of the apps already on the tenant. Checks grade only OIDC apps created after that (Authorization Code, PKCE, exact https/localhost redirect URIs, no ROPC or implicit), using the documented `GET /v1.0/applications/{applicationId}` (`manageAppAccessAdmin`, added to the manifest as `applicationGet`). |
| m-least-privilege-client | Start records the existing API client ids. Checks grade a new client named "Reporting Reader" (read entitlements only, IP allow-list). |

The engine gained two read-only hooks: `baseline` (runs at Start, stored on `session.baseline`) and `adopt` (runs after each check). Whatever the learner created is added to the session marked `learnerCreated`, and the cleanup dialog lists it ("you created this during the mission"). Cleanup still asks every time. A learner-created resource may be deleted without the `vs-learn-` prefix, because only Finish or Leftovers can delete it and both need the learner to tick it.

The live write suite runs both missions end to end on the test tenant and deletes what it created.

**Not yet live: the 3 Sync labs.** Decision 3 needs two live tenants, and both sides take writes (the source is seeded, and the target receives the promotion). Only one saved tenant is unlocked for writes. These labs ship once a second tenant is unlocked and can be used for testing.

## 10. What L3 shipped

Start plants a broken `vs-learn-` resource using documented calls, checks grade only that resource, and Finish asks before deleting it. Each lab was run end to end on the test tenant: plant, fail, fix through Studio's own routes, pass, delete.

| Lab | Planted (documented calls) | Graded with |
|---|---|---|
| lab-ropc-app | OIDC app with the password grant (`POST /v1.0/applications`, built with the App Wizard's request builder) | Password grant off, or the app deleted |
| lab-redirect-mismatch | OIDC app registered with the old domain's callback | The practice rules (exact URI; no stale, wildcard or http URIs) |
| lab-wrong-nameid | SAML app sending a persistent NameID from `uid` | emailAddress format from the tenant's `email` attribute id; response still signed |
| lab-fapi-payments | OIDC app copied from a legacy portal (implicit + ROPC, no PKCE, legacy `additionalConfig`) | The FAPI 2.0 checklist (`fapiChecklist`), the same one the readiness view uses |
| lab-missing-entitlement, lab-nhi-ci-client, lab-agent-client | API clients (`POST /v1.0/apiclients`), **always created disabled** (secret discarded) | Practice rules; the NHI lab runs the real Posture Auditor rules on the one client |
| lab-scim-filters | 5 users (`POST /v2.0/Users`, `notifyType: NONE`, reserved example domains) and 2 groups (`POST /v2.0/Groups`) | The learner's filters, recorded by the Directory route, re-run locally against **only the seeded users** |
| lab-lost-device | 1 user with unvalidated TOTP ("Lost iPhone 15 Pro"), SMS and email OTP enrollments (`POST /v2.0/factors/*` with `userId`) | The user's factors (`GET /v2.0/factors?search=userId="…"`); the fix goes through MFA Rescue's audited, confirmed delete |

**Verified live along the way:**
- `/v2.0/Users` and `/v2.0/Groups` writes return **406 `CSIAI0211E`** without SCIM media types. `send`, `get` and teardown now set them for SCIM paths.
- A SCIM filter needs `active eq "true"`. Studio's tutor already explains this.
- TOTP enrollments return `attributes.accountName`. MFA Rescue now shows it as the label ("Lost iPhone 15 Pro (TOTP)"), on practice and live alike.
- Teardown gained `user` and `group` (manifest `scimUserDelete`, `scimGroupDelete`). Enrollments go with their user.
- Manifest additions, each with the entitlements quoted from IBM's reference: `scimUserCreate`, `scimUserDelete`, `scimGroupCreate`, `scimGroupPatch`, `scimGroupDelete`, `totpEnrollAnyUser`, `smsOtpEnrollAnyUser`, `emailOtpEnrollAnyUser`.

**Practice and live differ in one way:** planted API clients stay disabled on live. "Still works" checks grade the entitlements the job needs, not `enabled`, because turning a planted over-privileged client on would only create a usable credential that nobody owns.

**Not live: lab-not-entitled.** IBM documents `POST /v1.0/owner/applications/{applicationId}/entitlements` (updateentitlements, `manageAppAccessAdmin`). On the test tenant it returned **HTTP 405** for a fresh custom app, so the lab can't be graded through a fix the learner makes in Studio. It stays practice-only until this is understood.

## 11. What L4 shipped

| Lab | Planted (documented calls) | Graded with |
|---|---|---|
| lab-attrfn-claim | A custom attribute `vs-learn-…` (`POST /v1.0/attributes`, `manageAttributes`) with a department-code function that mishandles "IAM & Zero Trust" | The **practice checks**, run on the saved function for the practice users. The learner's real users aren't read. |
| lab-attrfn-missing | The same, with an APP_ roles function that fails for users with no groups | The practice checks: an empty list for the new hire, and everyone else unchanged |
| lab-theme-contrast | A theme `vs-learn-…` (`POST /v1.0/branding/themes`: multipart `configuration` and a `.zip` of `templates/…`) holding the low-contrast `page_style.css` | The Theme Linter on the file read back from that theme |
| lab-theme-login | A theme `vs-learn-…` holding the broken login page | The Theme Linter, and a check that the team's line is still there |

**Safety**
- Planted themes are **assigned to no application**, so nobody signs in with them, and the tenant's default theme is never touched. This differs from practice, where the login lab edits the default theme.
- Theme saves still go through Theme Studio's own gate, which blocks critical and high findings and keeps a backup.
- On a live tenant, the attribute playground's **Save** works only for an attribute an open live lab planted (`isLabOwnedResource`). The expression must also pass the same read-only gate as Run on tenant, and writes must be unlocked. Every other live attribute is still refused (`VS_ATTRFN_LIVE_SAVE_DISABLED`).
- Teardown gained `attribute` (`DELETE /v1.0/attributes/{attrId}`) and `theme` (`DELETE /v1.0/branding/themes/{themeId}`).

**Verified live**
- The tenant rejects the practice lab's `.replace(" ", "_")` when the attribute is created: **`CSIBE2753E`** "undeclared reference to 'replace'". So on live the planted function uses `matchAndReplaceAll(" ", "_")`, which the tenant accepts but which computes `IAM_&_ZERO_TRUST`.
- The roles function without `has(user.groups)` fails on the tenant's preview with **`CSIBE2754E`** "no such key: groups", which matches the practice engine.
- Theme registration returns 201 with the new id only in `Location`.

**Not live yet: lab-flow-publish and lab-flow-redirect.** The Flow Designer API returns 403 `CSIBZ0098E` on the test tenant, so the plant, fix and publish steps can't be verified there. They stay practice-only until a tenant with Flow Designer is available.

## 12. What L5 shipped (Group D)

| Lab | Live variant | Graded with |
|---|---|---|
| lab-policy-order | Start creates a **new** policy `vs-learn-…` (`POST /v5.0/policyvault/accesspolicy`, `manageAccessPolicies`) **assigned to no application**. It holds the practice lab's buggy rules, pointing at three empty `vs-learn-` groups that Start also creates. | The practice checks, on the policy read back, with the planted group ids mapped back to the practice personas. Also checks that it was saved. |
| lab-who-removed-access | Start makes a real change: it creates a `vs-learn-` user and a group containing it, then removes the user from the group with Studio's API client. | That the tenant has logged the group's `modified` management event, that the learner filtered to Management, and the learner's answer: an API client, removed from a group |

**Safety**
- On live, the simulator's **Save** works only for a policy that an open live lab created (`isLabOwnedResource`), and only when writes are unlocked. Every other live policy is still simulate-only (`VS_POLICIES_LIVE_READ_ONLY`, covered by a live test).
- Teardown gained `accessPolicy` (`DELETE /v5.0/policyvault/accesspolicy/{policyId}`, 204).
- The Events lab answer is recorded on live only while a live run of the lab is open. After Finish it is refused again (covered by a live test).

**Verified live**
- A PUT with only `rules` is refused with **`CSIBI0061E`** (the policy name must be 1–256 characters). So the live save sends the policy's name, description and meta back together with the new rules.
- For a few seconds after a PUT, a GET can still return the previous revision. The check then says "wait a few seconds and check again".
- The group `modified` event (`performedby_type` "api") reached `/v1.0/events` about 17 s after the change.

**Still practice-only**
- **lab-marketing-consent:** the privacy policy is one tenant-wide rule list (`/config/v1.0/privacy/policies/default`). Inserting a lab rule into it would change data-usage decisions for every app, even if the rule is placed last. This stays practice-only until IBM offers a scoped policy.
- **lab-leaver-keeps-access:** provisioning policies need a connector-backed app. A PUT that adds provisioning to a custom app returned **405** on the test tenant, so the fix can't be graded live.
- **lab-idp-public-signup:** turning on a social identity provider needs real OAuth credentials, and identity sources decide who can sign in at all. It stays practice-only, as the plan proposed.

## 13. What L6 shipped (the reworked labs)

| Lab | Live variant | Graded with |
|---|---|---|
| lab-locked-out | Start creates a `vs-learn-…-marcus` user, enrolls TOTP and SMS, **then disables** the account (`PATCH active:false`; decision 2). | That the account is enabled again and that he still has at least 2 factors. The fix is MFA Rescue's unlock, which sets `active` back to true. |
| lab-passkey-stolen | Start creates a `vs-learn-…-elena` user with a TOTP enrollment labelled **"MacBook Pro (stolen)"** (open question 6, the proposed default) and a working SMS factor. | That the labelled enrollment is gone, that SMS is kept, and that MFA Rescue's helpdesk log shows the executed removal with INC-1187 and a callback (entries since Start only). |

**Verified live**
- A disabled user can't be enrolled (**`CSIBN0057E`**), so the seed enrolls first and disables last.
- A user can hold only one TOTP enrollment (**`CSIBN0019E`**), so the working factor in the passkey lab is SMS, not a second TOTP.
- MFA Rescue's unlock PATCH (`active: true`, remove `pwdAccountLockedTime`) re-enables a disabled user. The preview now says so for disabled accounts.
- Enrollments are never validated, so the lab users can't sign in.

**What stays practice-only (9 of 48), and why**
- The 4 Sync labs need a second unlocked tenant (§9).
- lab-not-entitled: the entitlement update returned 405 (§10).
- The 2 flow labs: the Flows API returns 403 (§11).
- lab-marketing-consent, lab-leaver-keeps-access and lab-idp-public-signup: tenant-wide or unverifiable (§12).

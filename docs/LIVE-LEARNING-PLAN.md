# Live Learning: plan

Goal: every learning path can also run against a **real tenant** the learner
connects, so they practise on real IBM Verify instead of a simulation. The
practice tenant (Demo) stays exactly as it is and remains the default.

Status: investigation only. Nothing in this document is built yet.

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
| m-promote-first-app, lab-sync-ropc, lab-sync-hotfix | Promotion between two tenants | Needs **two** live tenants (source and target). Grade from the target and the sync audit. |

Work needed:
- Have Start take a snapshot of resource ids.
- Have Check diff against that snapshot.
- Offer cleanup at the end: delete what the learner created, with a confirmation step.

### Group C: Planted problem, then the learner fixes it. 18 items, the real work.

Start has to **create a broken resource on the live tenant**. Every one gets the `vs-learn-<item>-<ts>` prefix. Check grades the fix, and Finish or Abandon removes it.

| Item | Seed on live (the API involved) | Feasibility |
|---|---|---|
| lab-locked-out | A test user (`POST /v2.0/Users`, notify NONE) plus factors (`POST /v2.0/factors/totp`, `smsotp`, `emailotp`) | ⚠️ **Lock state can't be planted.** `pwdAccountLockedTime` is read-only in IBM's schema. It can only happen through real failed sign-ins. **Option:** use "disabled" (`active:false`) as the planted problem, rewrite the lab around it, and keep "locked" practice-only. |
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

- **preflight:** confirms the client holds the needed entitlements (via the existing entitlement map), the tenant is not marked **Production**, and writes are unlocked. It lists exactly what will be created before the learner agrees.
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
  - The tenant's environment badge, with Production blocked.
- **Live run:**
  - Start shows **Seeding…**.
  - Check makes real calls, and the call log shows them, which teaches the API too.
  - **Finish & clean up**, or **Keep resources**.
- **Path cards:** a "Live-ready" badge per item. Items that aren't possible live, such as account lock, show "Practice only: why".
- A **Leftovers** view lists every `vs-learn-` resource on the tenant and offers one-click cleanup for abandoned sessions.

### 3.6 Tests

- **Unit:** every live seeder against the fake API, which already exposes the same REST shape. In CI, live mode runs against the sandbox *as if it were live*.
- **Live suite:**
  - A `learning-live.spec.ts` per path: seed, apply the known fix through the Studio routes, check that it passes, tear down, and assert that no `vs-learn-` resources are left.
  - Runs on the live test tenant (`VS_LIVE_TENANT`).

## 4. Safety rules (non-negotiable)

1. Live learning is opt-in per run, writes must be unlocked, and Production-tagged tenants are refused.
2. Studio only writes to resources it created in the session. It never edits `default` themes, existing policies, real users or real identity sources.
3. Every created resource gets a `vs-learn-` prefix and is recorded server-side, so cleanup can't be skipped by a client crash.
4. Users are created with email notifications off and `example.invalid` addresses.
5. Learner secrets, such as the API client secret shown once, are never put in the session file or the call log.

## 5. Phased delivery

| Phase | Scope | Items made live | Size |
|---|---|---|---|
| L0 | Session store, async check engine, practice adapters, runner mode toggle and preflight. No behaviour change in practice mode. | 0 (foundation) | M |
| L1 | Group A: evidence-only items plus the 8 map missions | 20 | S |
| L2 | Group B: create-and-grade, plus cleanup and the Leftovers view | 2, or 5 with two tenants for Sync | M |
| L3 | Group C apps, API clients and directory: ROPC, redirect, not-entitled, NameID, FAPI, missing entitlement, NHI CI, agent client, SCIM filters, lost device | 10 | L |
| L4 | Group C attributes, themes and flows (flows gated on the probe) | 6 | M |
| L5 | Group D, using the safe variants above | 5 | L |
| L6 | Rework the labs that can't be planted (locked becomes disabled, passkey stolen) | 2 | S |

## 6. Decisions needed from you

1. **Production tenants:** should live learning refuse them outright, or allow them after a typed confirmation?
2. **Account-lock lab:** rewrite it as "disabled account" on live, or keep it practice-only?
3. **Sync labs:** require a second live tenant, or only allow practice as the source with live as the target?
4. **Cleanup default:** auto-delete on Finish, or ask each time?
5. **Progress:** should live completions count the same as practice, or earn a separate "done on a real tenant" mark?

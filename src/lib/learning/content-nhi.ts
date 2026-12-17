/**
 * Learning path: NHI hygiene (machine credentials). Phase 4.1.
 * Checks: src/lib/server/learning/posture-checks.ts.
 */
import type { LearningPath } from "@/lib/learning/content-types";

const REF = "https://docs.verify.ibm.com/verify/reference";
const IBM_API_CLIENTS = "https://www.ibm.com/docs/en/security-verify?topic=access-managing-api-clients";
const RFC9700 = "https://www.rfc-editor.org/rfc/rfc9700";

export const NHI_101: LearningPath = {
  id: "nhi-hygiene",
  title: "NHI hygiene: machine credentials",
  audience: "Admins who own API clients, CI pipelines and integrations",
  summary:
    "Scripts, pipelines and integrations sign in to Verify as API clients. Nobody watches them sign in, so a leaked secret can go unnoticed. Learn to read the Posture Auditor, cut a client down to its job, and prove the fix.",
  status: "available",
  items: [
    {
      id: "lab-nhi-ci-client",
      kind: "lab",
      title: "Lab: the CI client that could take over the tenant",
      minutes: 10,
      scenario: "overprivileged-api-client",
      ticket:
        "SEC-402 · The posture report has a critical finding. Our Jenkins client 'CI/CD Super Admin Automation' only deploys applications from the build network (10.20.0.0/16). Fix it without breaking the pipeline.",
      why: "Most tenant takeovers don't need an admin's password: a pipeline secret pasted into a log is enough if the client holds the wrong entitlements.",
      steps: [
        { text: "Open the Posture Auditor and expand the critical finding on the CI client. Read why and where.", href: "/posture" },
        { text: "Open the API clients tab and look at which entitlements are red (takeover) and orange (reads secrets)." },
        { text: "On the Workbench Hub, edit the CI client: keep manageAppAccessAdmin, remove the rest, and add the allow list 10.20.0.0/16.", href: "/" },
        { text: "Rescan the Posture Auditor and check the trend says the finding is fixed. Then run the check." },
      ],
      checks: [
        { id: "nhi-ci-no-takeover", label: "No takeover entitlement (NHI-001)" },
        { id: "nhi-ci-no-secrets", label: "Can't read other clients' secrets (NHI-003)" },
        { id: "nhi-ci-ip-pinned", label: "Pinned to an IP allow list (NHI-002)" },
        { id: "nhi-ci-still-deploys", label: "Still enabled with manageAppAccessAdmin, so the pipeline works" },
        { id: "posture-rescanned-after-fix", label: "A rescan shows NHI-001 fixed" },
      ],
      hints: {
        nudge: "What does a pipeline that only deploys applications actually need to call?",
        pointer: "Creating and updating applications needs manageAppAccessAdmin. manageAPIClients, manageUsers, manageGroups and manageIdentitySources have nothing to do with deploying.",
        solution: "Edit entitlements to just manageAppAccessAdmin, put 10.20.0.0/16 in the IP allow list, save, then Rescan on /posture.",
      },
      adminConsolePath: "Security → API access → CI/CD Super Admin Automation → Edit",
      takeaway:
        "Give a machine only what its job needs, and pin it to where it runs. manageAPIClients is special: it can create more clients and pass entitlements on, so a leak outlives rotating the secret.",
      sources: [
        { label: "IBM Verify: Managing API clients", url: IBM_API_CLIENTS },
        { label: "Verify API: Create an application (manageAppAccessAdmin)", url: `${REF}/createapplication` },
        { label: "Verify API: API client entitlements and ipFilterOp", url: `${REF}/createapiclient` },
      ],
    },
    {
      id: "quiz-nhi",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice for reviewing API clients.",
      passMark: 4,
      sources: [
        { label: "Verify API: Create an API client", url: `${REF}/createapiclient` },
        { label: "IBM Verify: Managing API clients", url: IBM_API_CLIENTS },
        { label: "RFC 9700", url: RFC9700 },
      ],
      questions: [
        {
          id: "q-nhi-takeover",
          prompt: "Why is manageAPIClients riskier than manageUsers on an automation client?",
          options: [
            { id: "a", text: "It can create new API clients and pass entitlements on, so a leak survives rotating the secret" },
            { id: "b", text: "It can read every user's password" },
            { id: "c", text: "It disables MFA for the tenant" },
            { id: "d", text: "It isn't riskier; both only change users" },
          ],
          correct: "a",
          explanation: "IBM documents that a client with manageAPIClients can create, update and delete other API clients and pass on its other entitlements. An attacker can mint a fresh client you don't know about.",
        },
        {
          id: "q-nhi-ip",
          prompt: "An API client has ipFilterOp set to deny with one address. Is it pinned to where it runs?",
          options: [
            { id: "a", text: "No. A deny list blocks that address and lets every other one in" },
            { id: "b", text: "Yes, any IP filter is enough" },
            { id: "c", text: "Yes, deny is stricter than allow" },
            { id: "d", text: "No, because IP filters are only for users" },
          ],
          correct: "a",
          explanation: "ipFilterOp is allow, deny or null. Only an allow list limits the client to known addresses.",
        },
        {
          id: "q-nhi-secret",
          prompt: "Which entitlement lets a client read other clients' secrets?",
          options: [
            { id: "a", text: "readAPIClientsAndClientSecret" },
            { id: "b", text: "readAPIClients" },
            { id: "c", text: "readReports" },
            { id: "d", text: "manageAppAccessOwner" },
          ],
          correct: "a",
          explanation: "IBM lists readAPIClients (without secrets) and readAPIClientsAndClientSecret separately. Use the one without secrets unless the job needs them.",
        },
        {
          id: "q-nhi-skipped",
          prompt: "The posture report says the access-policy rules couldn't run. What does that mean?",
          options: [
            { id: "a", text: "The scanning client lacks readAccessPolicies, so those rules weren't checked: it's not a pass" },
            { id: "b", text: "The tenant has no access policies" },
            { id: "c", text: "Access policies are configured correctly" },
            { id: "d", text: "The tenant is in Safe Mode" },
          ],
          correct: "a",
          explanation: "A rule that couldn't read its data is skipped and its pillar isn't scored. Grant the read entitlement to the scanning client to check it.",
        },
        {
          id: "q-nhi-fix",
          prompt: "A pipeline only deploys applications. What's the least-privilege client?",
          options: [
            { id: "a", text: "manageAppAccessAdmin, with an IP allow list for the build network" },
            { id: "b", text: "manageAPIClients, so it can rotate its own secret" },
            { id: "c", text: "Every manage* entitlement, so deploys never fail" },
            { id: "d", text: "readAppConfig only" },
          ],
          correct: "a",
          explanation: "Creating and updating applications needs manageAppAccessAdmin (IBM's createapplication). readAppConfig can't change anything; extra entitlements only widen the blast radius.",
        },
      ],
    },
  ],
};

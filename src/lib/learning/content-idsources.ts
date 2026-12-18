/**
 * Learning path: identity sources and sign-in options (Phase 7.2).
 * Checks: src/lib/server/learning/idsource-checks.ts. Facts quote IBM's "Managing identity
 * providers", "Adding a social identity provider" and "Managing sign-in options".
 */
import type { LearningPath } from "@/lib/learning/content-types";

const DOCS = "https://www.ibm.com/docs/en/security-verify?topic=";
const IDP_DOC = { label: "IBM Verify: Managing identity providers", url: `${DOCS}authentication-managing-identity-providers` };
const SOCIAL_DOC = { label: "IBM Verify: Adding a social identity provider", url: `${DOCS}providers-adding-social-identity-provider` };
const SIGNIN_DOC = { label: "IBM Verify: Managing sign-in options", url: `${DOCS}security-managing-sign-in-options` };
const API_DOC = { label: "Verify API: retrieve identity source instances", url: "https://docs.verify.ibm.com/verify/reference/getinstancesv2" };

export const IDSOURCES_101: LearningPath = {
  id: "identity-sources",
  title: "Identity sources: the doors on your sign-in page",
  audience: "Admins who add social or enterprise sign-in, or own the sign-in page",
  summary:
    "Each enabled identity source is a way to prove who you are. Learn which ones your users and admins see, what just-in-time provisioning does, and why admins need a sign-in that doesn't depend on federation.",
  status: "available",
  items: [
    {
      id: "m-signin-map",
      kind: "mission",
      title: "Map your sign-in page",
      minutes: 5,
      scenario: "healthy",
      why: "The sign-in page is built from identity source settings spread over two console pages. Seeing it in one place makes the rules obvious.",
      steps: [
        { text: "Open Sign-in & Identity Sources and compare the user and administrator sign-in previews.", href: "/identity-sources" },
        { text: "Find which source is only for administrators, and why IBM says it isn't for end users." },
        { text: "Open a source's details: note its realm, and whether JIT and linking are on." },
      ],
      checks: [],
      hints: {
        nudge: "Look at which sources appear in only one of the two previews.",
        pointer: "IBMid is for administrators only; social sources never appear for administrators.",
        solution: "Users see Cloud Directory and Acme Entra ID. Admins see those two (IBMid is hidden here). IBM: IBMid \"is not applicable for end user sign-in\".",
      },
      adminConsolePath: "Authentication → Identity providers; Security → Sign-in options",
      takeaway: "Enabled and shown sources are the sign-in page. Review both audiences.",
      sources: [IDP_DOC, SIGNIN_DOC, API_DOC],
    },
    {
      id: "lab-idp-public-signup",
      kind: "lab",
      title: "Lab: anyone with GitHub can sign up",
      minutes: 10,
      scenario: "idp-public-signup",
      ticket:
        "SEC-2533 · A GitHub sign-in was added for the developer portal. Now the main sign-in page offers 'GitHub' to everyone and strangers have accounts. Also, during an Entra outage last week no admin could sign in. Fix the sign-in options. The developer portal must keep GitHub sign-in.",
      why: "Two common mistakes: a social source with JIT shown to all users, and admins who can only sign in through one federation.",
      steps: [
        { text: "Open Sign-in & Identity Sources and read the findings.", href: "/identity-sources" },
        { text: "Hide GitHub from the end-user sign-in page, but keep it enabled (apps can still select it)." },
        { text: "Show Cloud Directory to administrators as a break-glass sign-in." },
        { text: "Check both previews again." },
      ],
      checks: [
        { id: "ids-github-kept", label: "GitHub is still enabled for the developer portal" },
        { id: "ids-github-hidden", label: "GitHub isn't offered on the main sign-in page" },
        { id: "ids-users-keep-sso", label: "Employees still see Acme Entra ID" },
        { id: "ids-admin-fallback", label: "Admins can sign in without Entra" },
      ],
      hints: {
        nudge: "Disabling GitHub would break the developer portal. What else controls whether it's shown?",
        pointer: "show_end_user decides the end-user sign-in page; show_admin_user the admin one. IBM: enabling a social source \"does not automatically enable this source for all application\".",
        solution: "GitHub: keep enabled, untick 'Show to users'. Cloud Directory: tick 'Show to administrators'.",
      },
      adminConsolePath: "Security → Sign-in options → ⋮ → Edit sign in options",
      takeaway: "Show public sources only where public sign-up is wanted, and keep a non-federated admin sign-in.",
      sources: [SOCIAL_DOC, SIGNIN_DOC, IDP_DOC],
    },
    {
      id: "quiz-identity-sources",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice on identity sources.",
      passMark: 3,
      sources: [IDP_DOC, SOCIAL_DOC, SIGNIN_DOC],
      questions: [
        {
          id: "q-ids-jit",
          prompt: "GitHub has JIT provisioning on and identity linking off. A stranger signs in with GitHub. What happens?",
          options: [
            { id: "a", text: "A shadow account is created for them in your tenant" },
            { id: "b", text: "Sign-in fails because they aren't in Cloud Directory" },
            { id: "c", text: "They're linked to the Cloud Directory user with the same email" },
            { id: "d", text: "An admin must approve the account first" },
          ],
          correct: "a",
          explanation: "IBM: JIT \"creates a shadow account in that primary realm\" when the user isn't found. Linking (off here) is what ties an external identity to an existing user.",
          conceptId: "jit_provisioning",
        },
        {
          id: "q-ids-admin",
          prompt: "Which of these can an administrator use to sign in to the Verify Administrator Console?",
          options: [
            { id: "a", text: "Cloud Directory" },
            { id: "b", text: "GitHub" },
            { id: "c", text: "Google" },
            { id: "d", text: "Facebook" },
          ],
          correct: "a",
          explanation: "IBM: a social identity provider \"cannot be used to sign in to the Verify Administrator Console.\"",
          conceptId: "sign_in_options",
        },
        {
          id: "q-ids-realm",
          prompt: "Why does Verify keep a realm on every user?",
          options: [
            { id: "a", text: "To tell apart users with the same username from different sources" },
            { id: "b", text: "To pick the data centre the user is stored in" },
            { id: "c", text: "To decide which access policy applies" },
            { id: "d", text: "To group users for certification campaigns" },
          ],
          correct: "a",
          explanation: "IBM: realm \"helps distinguish users from multiple identity providers that have the same username.\"",
          conceptId: "realm",
        },
        {
          id: "q-ids-qr",
          prompt: "QR code sign-in is off in Cloud Directory but on in a shown SAML source. Is the QR option offered to users?",
          options: [
            { id: "a", text: "Yes: it must be off in every shown source to be hidden" },
            { id: "b", text: "No: Cloud Directory's setting wins" },
            { id: "c", text: "Only to users in the SAML realm" },
            { id: "d", text: "No: QR needs every source to have it on" },
          ],
          correct: "a",
          explanation: "IBM: to hide a sign-in option \"it must be toggled off in all the identity providers that are shown\".",
          conceptId: "sign_in_options",
        },
      ],
    },
  ],
};

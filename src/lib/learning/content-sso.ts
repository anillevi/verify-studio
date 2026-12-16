/**
 * Learning path: Connecting applications (SSO). Phase 2.2 — App Wizard.
 * Pure data; checks live in src/lib/server/learning/app-checks.ts.
 */
import type { LearningPath } from "@/lib/learning/content-types";

const DOCS = "https://docs.verify.ibm.com/verify";

export const SSO_101: LearningPath = {
  id: "sso-engineer",
  title: "Connecting applications (SSO)",
  audience: "Admins connecting apps",
  summary:
    "Pick OIDC or SAML, register an app correctly, and fix the three tickets every new admin gets: redirect URI mismatch, 'not entitled', and 'user not found' after SAML.",
  status: "available",
  items: [
    {
      id: "lab-redirect-mismatch",
      kind: "lab",
      title: "Lab: sign-in fails with a redirect URI mismatch",
      minutes: 6,
      scenario: "broken-redirect-uri",
      ticket:
        "INC-4471 · Since the Expense Portal moved to expenses.acme.com, clicking 'Sign in' shows a Verify error page instead of the login form. The app team says their callback is https://expenses.acme.com/auth/callback.",
      why: "This is the most common SSO ticket. Verify only sends an authorization code to a redirect URI that exactly matches one registered on the app, so any domain, path or trailing-slash change breaks sign-in before the user even sees a password prompt.",
      steps: [
        { text: "Open the hub and find 'Expense Portal'. Click Edit and read its registered redirect URIs.", href: "/" },
        { text: "Compare them, character by character, with the callback the app team gave you." },
        { text: "Replace the old URI with the exact new one. Don't add a wildcard or keep the old domain 'just in case'." },
        { text: "Run the check." },
      ],
      checks: [
        { id: "expense-redirect-exact", label: "The exact new callback URI is registered" },
        { id: "expense-no-stale-or-wildcard", label: "No old-domain, wildcard or plain-http URIs are left" },
      ],
      hints: {
        nudge: "Three things changed between the old and the new URI. Look at the domain, the path and the end of the string.",
        pointer: "Old: https://expenses.acme-corp.com/callback/ — new: https://expenses.acme.com/auth/callback.",
        solution:
          "Hub → Expense Portal → Edit → set the redirect URIs to exactly https://expenses.acme.com/auth/callback → Save redirect URIs.",
      },
      adminConsolePath: "Applications → Expense Portal → Sign-on → Redirect URIs",
      takeaway:
        "Redirect URIs match exactly: scheme, host, port, path and trailing slash. Update them in the same change window as an app's domain move, and remove the old ones.",
      sources: [
        { label: "RFC 9700 §2.1: exact redirect URI matching", url: "https://www.rfc-editor.org/rfc/rfc9700#section-2.1" },
        { label: "Verify API: Update application", url: `${DOCS}/reference/updateapplication` },
      ],
    },
    {
      id: "lab-not-entitled",
      kind: "lab",
      title: "Lab: “Only entitled users can single sign-on”",
      minutes: 6,
      scenario: "app-not-entitled",
      ticket:
        "INC-4502 · Marcus Chen (Sales) can sign in to Verify, but opening the Sales CRM shows 'Only entitled users can single sign-on to the application.' His manager says all of Sales should have it.",
      why: "Authentication (who you are) and entitlement (what you may open) are separate. A new app's access list decides who gets in; getting it wrong either locks out a team or lets everyone in.",
      steps: [
        { text: "Open the Directory and find which groups Marcus is in.", href: "/directory" },
        { text: "On the hub, open 'Sales CRM' → Edit and read 'Who may sign in'.", href: "/" },
        { text: "Entitle the group that matches 'all of Sales'. Don't switch on access for everyone." },
        { text: "Run the check." },
      ],
      checks: [
        { id: "crm-marcus-entitled", label: "Marcus can now open the Sales CRM" },
        { id: "crm-not-everyone", label: "Access wasn't widened to everyone (contractors still can't get in)" },
      ],
      hints: {
        nudge: "The app entitles one group today. Is Marcus in it?",
        pointer: "Marcus is in APP_CRM_USERS and All-Employees. Only one of those is 'Sales'.",
        solution: "Hub → Sales CRM → Edit → Who may sign in → choose APP_CRM_USERS → Entitle group.",
      },
      adminConsolePath: "Applications → Sales CRM → Entitlements",
      takeaway:
        "Entitle groups, not individuals, and pick the narrowest group that matches the business rule. 'Everyone' is right only for tenant-wide apps.",
      sources: [
        { label: "Verify API: Update entitlements", url: `${DOCS}/reference/updateentitlements` },
        { label: "Verify API: Get entitlements", url: `${DOCS}/reference/getentitlements` },
      ],
    },
    {
      id: "lab-wrong-nameid",
      kind: "lab",
      title: "Lab: SAML works, but the app says “user not found”",
      minutes: 7,
      scenario: "wrong-nameid",
      ticket:
        "INC-4519 · Payroll SaaS: everyone gets 'user not found' after SSO. PayCo support confirms they receive a valid, signed SAML response. Their setup guide says: 'NameID must be the user's work email address.'",
      why: "A SAML login can succeed and still fail: the service provider looks the user up by the NameID. If Verify sends an opaque id and the app expects an email, nobody is found.",
      steps: [
        { text: "On the hub, open 'Payroll SaaS' → Edit and read the SAML subject NameID.", href: "/" },
        { text: "Compare it with what PayCo's guide asks for." },
        { text: "Change the format and the source attribute. Leave signing alone: PayCo says the signature is fine." },
        { text: "Run the check." },
      ],
      checks: [
        { id: "payroll-nameid-email", label: "NameID is the emailAddress format, taken from the email attribute" },
        { id: "payroll-still-signed", label: "The SAML response is still signed" },
      ],
      hints: {
        nudge: "PayCo receives a valid signed response, so the problem is what's inside it, not the signature.",
        pointer: "The NameID is 'persistent' from 'uid'. PayCo matches on email.",
        solution: "Hub → Payroll SaaS → Edit → Format: email (emailAddress), Taken from: email → Save NameID.",
      },
      adminConsolePath: "Applications → Payroll SaaS → Sign-on → Name identifier",
      takeaway:
        "Agree the NameID format and attribute with the service provider before go-live. 'User not found' after a valid SAML response is almost always a NameID or attribute mismatch.",
      sources: [
        { label: "OASIS SAML 2.0 Core §8.3: Name identifier formats", url: "https://docs.oasis-open.org/security/saml/v2.0/saml-core-2.0-os.pdf" },
        { label: "Verify API: Create application (SAML properties)", url: `${DOCS}/reference/createapplication` },
      ],
    },
    {
      id: "quiz-sso",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice locks in the decision rules you just used.",
      passMark: 4,
      sources: [{ label: "Verify API: Create application", url: `${DOCS}/reference/createapplication` }],
      questions: [
        {
          id: "q-oidc-or-saml",
          prompt:
            "You're connecting a new single-page React app your own team is building. Which protocol and setup fits best?",
          options: [
            { id: "a", text: "OIDC, Authorization Code with PKCE, public client" },
            { id: "b", text: "SAML 2.0, SP-initiated, with a signed response" },
            { id: "c", text: "OIDC, Client Credentials grant with a client secret" },
            { id: "d", text: "OIDC, Implicit grant so no back-end is needed" },
          ],
          correct: "a",
          explanation:
            "OIDC suits apps you build, and a browser app can't keep a secret, so it is a public client protected by PKCE. Client Credentials has no user; Implicit is deprecated (RFC 9700). SAML is mostly for existing enterprise SaaS.",
          conceptId: "pkce",
        },
        {
          id: "q-saas-saml",
          prompt: "A purchased HR SaaS only offers 'SAML 2.0 SSO' in its admin settings. What do you need from the vendor?",
          options: [
            { id: "a", text: "Its entity ID (provider ID) and ACS URL, plus the NameID it expects" },
            { id: "b", text: "Its client ID, client secret and redirect URI" },
            { id: "c", text: "Its JWKS URL so Verify can verify its tokens" },
            { id: "d", text: "An API client with manageAppAccessAdmin on their side" },
          ],
          correct: "a",
          explanation:
            "A SAML service provider is identified by its entity ID, receives the assertion at its ACS URL, and looks users up by the NameID. Client IDs, secrets and redirect URIs are OIDC concepts.",
          conceptId: "acs_url",
        },
        {
          id: "q-redirect-match",
          prompt: "Registered: https://app.acme.com/cb. The app sends https://app.acme.com/cb/. What happens?",
          options: [
            { id: "a", text: "Verify rejects it: the strings differ" },
            { id: "b", text: "It works: trailing slashes are ignored" },
            { id: "c", text: "It works, but Verify logs a warning" },
            { id: "d", text: "It works if PKCE is enabled" },
          ],
          correct: "a",
          explanation: "Redirect URIs are compared exactly. A trailing slash makes it a different URI.",
          conceptId: "redirect_uri",
        },
        {
          id: "q-entitled",
          prompt: "A user authenticates but sees 'Only entitled users can single sign-on to the application.' What do you change?",
          options: [
            { id: "a", text: "The app's entitlements: add the user's group" },
            { id: "b", text: "The user's password policy" },
            { id: "c", text: "The app's redirect URIs" },
            { id: "d", text: "The API client's entitlements" },
          ],
          correct: "a",
          explanation:
            "Sign-in worked, so it isn't authentication. The app's access list doesn't include the user. API client entitlements are a different thing: what a script may do with the API.",
          conceptId: "entitlements",
        },
        {
          id: "q-nameid",
          prompt: "SAML: the SP receives a valid signed response but says 'user not found'. The likeliest fix?",
          options: [
            { id: "a", text: "Change the NameID format or source attribute to what the SP matches on" },
            { id: "b", text: "Turn off response signing" },
            { id: "c", text: "Rotate the SAML signing certificate" },
            { id: "d", text: "Add the SP's ACS URL a second time" },
          ],
          correct: "a",
          explanation:
            "A valid signature means trust is fine. The SP couldn't match the identity it was given, which is the NameID (or a mapped attribute).",
          conceptId: "nameid",
        },
      ],
    },
  ],
};

/**
 * Identity source concepts (Phase 7.2). Quotes are from IBM's "Managing identity providers",
 * "Adding a social identity provider" and "Managing sign-in options".
 */
import type { ConceptEntry } from "@/lib/concepts";

export const IDSOURCE_CONCEPTS: Record<string, ConceptEntry> = {
  identity_source: {
    id: "identity_source",
    term: "Identity source (identity provider)",
    category: "Verify SaaS",
    whatItIs:
      "Where Verify checks who a user is: Cloud Directory, an enterprise SAML or OIDC IdP, an on-prem LDAP agent, or a social provider. IBM: \"If the identity provider is not enabled, it is not displayed as an option in the Sign In page.\"",
    whyItMatters: "Every enabled, shown source is a door. Know which doors your sign-in page has and who can walk through them.",
    inVerify: "Authentication → Identity providers. API: GET /v2.0/identitysources (readIdentitySources or manageIdentitySources).",
  },
  realm: {
    id: "realm",
    term: "Realm",
    category: "Verify SaaS",
    whatItIs:
      "IBM: \"an identity provider attribute that helps distinguish users from multiple identity providers that have the same username.\" Cloud Directory is cloudIdentityRealm, IBMid www.ibm.com, GitHub www.github.com.",
    whyItMatters: "alice in Cloud Directory and alice from GitHub are different users. Realms keep them apart.",
    inVerify: "Shown per user in Directory → Users & groups. Every SAML Enterprise source needs its own unique realm.",
  },
  jit_provisioning: {
    id: "jit_provisioning",
    term: "Just-in-time (JIT) provisioning",
    category: "Verify SaaS",
    whatItIs: "IBM: \"If the user account is not found in the primary identity provider, this option creates a shadow account in that primary realm.\"",
    whyItMatters:
      "On a social source, JIT means anyone with an account at that provider can create an account in your tenant just by signing in. Fine for a consumer site, risky on a workforce sign-in page.",
    inVerify: "Identity provider → Enable just-in-time provisioning (API property jitEnabled).",
  },
  identity_linking: {
    id: "identity_linking",
    term: "Identity linking",
    category: "Verify SaaS",
    whatItIs:
      "Links an external identity to an existing user through a unique user identifier. IBM: with linking, \"Shadow accounts are not created in Cloud Directory at the realm that was specified for this identity provider.\"",
    whyItMatters: "Lets existing users sign in with an external account without creating duplicate users.",
    inVerify: "Identity provider → Enable Identity linking. IBM: \"You cannot enable linking on the identity provider that is set as your default identity provider.\"",
  },
  sign_in_options: {
    id: "sign_in_options",
    term: "Sign-in options",
    category: "Verify SaaS",
    whatItIs:
      "Which enabled sources appear on the end-user and administrator sign-in pages, and whether FIDO2 or QR code sign-in is offered. IBM: \"If only one identity provider is enabled, it becomes the default sign-in option\".",
    whyItMatters:
      "Admins need a sign-in path that doesn't depend on a federation you might break. IBM: to hide FIDO2 or QR \"it must be toggled off in all the identity providers that are shown\".",
    inVerify: "Security → Sign-in options. A social source \"cannot be used to sign in to the Verify Administrator Console.\"",
  },
};

/** Seed applications for the App Wizard labs (Phase 2.2). */
import type { SandboxApp } from "@/lib/server/sandbox/state";

/** Lab: redirect URI mismatch. The app moved to a new domain; the registered URI did not. */
export const EXPENSE_APP_ID = "app-demo-expense";
export const EXPENSE_CORRECT_REDIRECT = "https://expenses.acme.com/auth/callback";
export const EXPENSE_APP: SandboxApp = {
  id: EXPENSE_APP_ID,
  name: "Expense Portal",
  companyName: "Acme Cloud Corp",
  description: "Server-rendered expenses app. Moved from expenses.acme-corp.com to expenses.acme.com.",
  templateId: "1",
  protocol: "oidc",
  applicationState: true,
  clientId: "5d0c7a1e-expe-4f0a-9b1e-portal000001",
  redirectUris: ["https://expenses.acme-corp.com/callback/"],
  grantTypes: ["authorization_code", "refresh_token"],
  requirePkce: true,
  isPublicClient: false,
  accessTokenExpiry: 3600,
  entitlementType: "default_entitlement_all",
  birthRightAccess: true,
  createdAt: "2025-06-01T10:00:00.000Z",
};

/** Lab: user not entitled. Only admins are entitled to the CRM. */
export const CRM_APP_ID = "app-demo-crm";
export const CRM_APP: SandboxApp = {
  id: CRM_APP_ID,
  name: "Sales CRM",
  companyName: "Acme Cloud Corp",
  description: "CRM for the sales team.",
  templateId: "1",
  protocol: "oidc",
  applicationState: true,
  clientId: "8e1f2c3d-crm0-4a5b-8c9d-salescrm0001",
  redirectUris: ["https://crm.acme.com/oauth/callback"],
  grantTypes: ["authorization_code"],
  requirePkce: true,
  accessTokenExpiry: 3600,
  entitlementType: "assigned_only",
  birthRightAccess: false,
  entitledGroupIds: ["grp-admins"],
  entitledUserIds: [],
  createdAt: "2025-02-11T10:00:00.000Z",
};

/** Lab: wrong NameID. The SP matches users by email, Verify sends a persistent opaque id. */
export const PAYROLL_APP_ID = "app-demo-payroll";
export const NAMEID_EMAIL_URN = "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress";
export const NAMEID_PERSISTENT_URN = "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent";
export const PAYROLL_APP: SandboxApp = {
  id: PAYROLL_APP_ID,
  name: "Payroll SaaS",
  companyName: "PayCo",
  description: "Third-party payroll service. Its SAML guide says: 'NameID must be the user's work email address'.",
  templateId: "1",
  protocol: "saml",
  applicationState: true,
  providerId: "https://sso.payco.example/saml/acme",
  acsUrl: "https://sso.payco.example/saml/acme/acs",
  nameIdFormat: NAMEID_PERSISTENT_URN,
  subjectNameIdSource: "attr-uid",
  signAssertion: true,
  signResponse: true,
  entitlementType: "default_entitlement_all",
  birthRightAccess: true,
  createdAt: "2024-11-20T10:00:00.000Z",
};

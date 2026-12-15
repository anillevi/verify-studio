export interface DirectoryUserSummary {
  id: string;
  externalId?: string;
  userName: string;
  unqualifiedUserName?: string;
  displayName: string;
  email?: string;
  emails?: { value: string; type?: string; primary?: boolean }[];
  givenName?: string;
  middleName?: string;
  familyName?: string;
  active: boolean;
  locked: boolean;
  realm: string;
  userCategory?: string;
  twoFactorAuthentication?: boolean;
  preferredLanguage?: string;
  timezone?: string;
  title?: string;
  department?: string;
  organization?: string;
  division?: string;
  employeeNumber?: string;
  costCenter?: string;
  manager?: string;
  phoneNumber?: string;
  phoneNumbers?: { value: string; type?: string }[];
  pwdChangedTime?: string;
  pwdAccountLockedTime?: string;
  pwdExpirationTime?: string;
  pwdReset?: boolean;
  metaCreated?: string;
  metaLastModified?: string;
  customAttributes?: { name: string; values: string[] }[];
  groups: { id: string; displayName: string }[];
  raw?: Record<string, unknown>;
}

export interface UserAuthActivityRecord {
  id: string;
  timeMs: number;
  timestampIso: string;
  type: string;
  subtype?: string;
  result: "success" | "failure" | "info";
  applicationName?: string;
  ip?: string;
  location?: string;
  cause?: string;
  correlationId?: string;
}

export interface DirectoryGroupSummary {
  id: string;
  displayName: string;
  description?: string;
  memberCount: number;
  members: {
    id: string;
    displayName: string;
    userName?: string;
    email?: string;
    realm?: string;
    type?: string;
  }[];
}

export interface DirectoryOAuthGrant {
  id: string;
  clientId: string;
  applicationName?: string;
  grantType?: string;
  scopes: string[];
  created?: string;
  expires?: string;
  state?: string;
}

export interface MfaFactorRecord {
  id: string;
  type: "totp" | "smsotp" | "emailotp" | "fido2" | "signature" | "questions" | "other";
  label: string;
  target?: string;
  enabled: boolean;
  validated: boolean;
  created?: string;
  lastUsed?: string;
  attempts?: number;
  rawType?: string;
}

export function escapeScimString(input: string): string {
  return input.replace(/\\/g, "\\\\").replace(/"/g, '\\"').trim();
}

export function buildScimUserFilter(query: string): string | undefined {
  const q = escapeScimString(query);
  if (!q) return undefined;
  return `userName co "${q}" or emails.value co "${q}" or name.givenName co "${q}" or name.familyName co "${q}"`;
}

export function normalizeScimUser(raw: Record<string, unknown>, idx = 0): DirectoryUserSummary {
  const nameObj = (raw.name as Record<string, unknown> | undefined) ?? {};
  const ibmExt =
    (raw["urn:ietf:params:scim:schemas:extension:ibm:2.0:User"] as
      | Record<string, unknown>
      | undefined) ?? {};
  const entExt =
    (raw["urn:ietf:params:scim:schemas:extension:enterprise:2.0:User"] as
      | Record<string, unknown>
      | undefined) ?? {};

  const emails = Array.isArray(raw.emails) ? (raw.emails as Record<string, unknown>[]) : [];
  const primaryEmail =
    emails.find((e) => e.primary === true)?.value ?? emails[0]?.value;

  const phones = Array.isArray(raw.phoneNumbers)
    ? (raw.phoneNumbers as Record<string, unknown>[])
    : [];
  const primaryPhone = phones[0]?.value;

  const rawGroups = Array.isArray(raw.groups) ? (raw.groups as Record<string, unknown>[]) : [];
  const groups = rawGroups.map((g, gi) => ({
    id: String(g.value ?? g.id ?? `grp-${gi}`),
    displayName: String(g.displayName ?? g.display ?? g.value ?? "Group"),
  }));

  const pwdLocked =
    typeof ibmExt.pwdAccountLockedTime === "string" && ibmExt.pwdAccountLockedTime.length > 0
      ? ibmExt.pwdAccountLockedTime
      : undefined;

  const givenName = typeof nameObj.givenName === "string" ? nameObj.givenName : undefined;
  const middleName = typeof nameObj.middleName === "string" ? nameObj.middleName : undefined;
  const familyName = typeof nameObj.familyName === "string" ? nameObj.familyName : undefined;
  const userName = String(raw.userName ?? `user-${idx}`);
  const displayName =
    typeof raw.displayName === "string" && raw.displayName.trim()
      ? raw.displayName
      : [givenName, familyName].filter(Boolean).join(" ") || userName;

  const metaObj = (raw.meta as Record<string, unknown> | undefined) ?? {};
  const managerObj = entExt.manager as Record<string, unknown> | undefined;
  const rawCustomAttrs = Array.isArray(ibmExt.customAttributes)
    ? (ibmExt.customAttributes as Record<string, unknown>[])
    : [];
  const customAttributes = rawCustomAttrs
    .map((ca) => ({
      name: String(ca.name ?? ""),
      values: Array.isArray(ca.values)
        ? ca.values.map(String)
        : ca.value !== undefined
          ? [String(ca.value)]
          : [],
    }))
    .filter((ca) => ca.name);

  return {
    id: String(raw.id ?? `u-${idx}`),
    externalId: typeof raw.externalId === "string" ? raw.externalId : undefined,
    userName,
    unqualifiedUserName:
      typeof ibmExt.unqualifiedUserName === "string"
        ? ibmExt.unqualifiedUserName
        : undefined,
    displayName,
    email: typeof primaryEmail === "string" ? primaryEmail : undefined,
    emails: emails
      .filter((e) => typeof e.value === "string")
      .map((e) => ({
        value: String(e.value),
        type: typeof e.type === "string" ? e.type : undefined,
        primary: Boolean(e.primary),
      })),
    givenName,
    middleName,
    familyName,
    active: raw.active !== undefined ? Boolean(raw.active) : true,
    locked: Boolean(pwdLocked) || ibmExt.accountLocked === true,
    realm: typeof ibmExt.realm === "string" ? ibmExt.realm : "cloudIdentityRealm",
    userCategory:
      typeof ibmExt.userCategory === "string" ? ibmExt.userCategory : "regular",
    twoFactorAuthentication:
      ibmExt.twoFactorAuthentication !== undefined
        ? Boolean(ibmExt.twoFactorAuthentication)
        : undefined,
    preferredLanguage:
      typeof raw.preferredLanguage === "string" ? raw.preferredLanguage : undefined,
    timezone: typeof raw.timezone === "string" ? raw.timezone : undefined,
    title: typeof raw.title === "string" ? raw.title : undefined,
    department:
      typeof entExt.department === "string" ? entExt.department : undefined,
    organization:
      typeof entExt.organization === "string" ? entExt.organization : undefined,
    division: typeof entExt.division === "string" ? entExt.division : undefined,
    employeeNumber:
      typeof entExt.employeeNumber === "string" ? entExt.employeeNumber : undefined,
    costCenter:
      typeof entExt.costCenter === "string" ? entExt.costCenter : undefined,
    manager:
      typeof managerObj?.displayName === "string"
        ? managerObj.displayName
        : typeof managerObj?.value === "string"
          ? managerObj.value
          : typeof entExt.manager === "string"
            ? entExt.manager
            : undefined,
    phoneNumber: typeof primaryPhone === "string" ? primaryPhone : undefined,
    phoneNumbers: phones
      .filter((p) => typeof p.value === "string")
      .map((p) => ({
        value: String(p.value),
        type: typeof p.type === "string" ? p.type : undefined,
      })),
    pwdChangedTime:
      typeof ibmExt.pwdChangedTime === "string" ? ibmExt.pwdChangedTime : undefined,
    pwdAccountLockedTime: pwdLocked,
    pwdExpirationTime:
      typeof ibmExt.pwdExpirationTime === "string" ? ibmExt.pwdExpirationTime : undefined,
    pwdReset: ibmExt.pwdReset !== undefined ? Boolean(ibmExt.pwdReset) : undefined,
    metaCreated: typeof metaObj.created === "string" ? metaObj.created : undefined,
    metaLastModified:
      typeof metaObj.lastModified === "string" ? metaObj.lastModified : undefined,
    customAttributes: customAttributes.length > 0 ? customAttributes : undefined,
    groups,
    raw,
  };
}

export function normalizeScimGroup(raw: Record<string, unknown>, idx = 0): DirectoryGroupSummary {
  const ibmExt =
    (raw["urn:ietf:params:scim:schemas:extension:ibm:2.0:Group"] as
      | Record<string, unknown>
      | undefined) ?? {};
  const membersField = raw.members ?? ibmExt.members;
  const rawMembers: Record<string, unknown>[] = Array.isArray(membersField)
    ? (membersField as Record<string, unknown>[])
    : membersField &&
        typeof membersField === "object" &&
        Array.isArray((membersField as Record<string, unknown>).Resources)
      ? ((membersField as Record<string, unknown>).Resources as Record<string, unknown>[])
      : membersField &&
          typeof membersField === "object" &&
          Array.isArray((membersField as Record<string, unknown>).members)
        ? ((membersField as Record<string, unknown>).members as Record<string, unknown>[])
        : [];
  const members = rawMembers.map((m, mi) => {
    const nameObj = (m.name as Record<string, unknown> | undefined) ?? {};
    const given = typeof nameObj.givenName === "string" ? nameObj.givenName : "";
    const family = typeof nameObj.familyName === "string" ? nameObj.familyName : "";
    const fullName = [given, family].filter(Boolean).join(" ");
    const formattedName =
      typeof nameObj.formatted === "string" && nameObj.formatted.trim()
        ? nameObj.formatted.trim()
        : fullName;

    const emails = Array.isArray(m.emails) ? (m.emails as Record<string, unknown>[]) : [];
    const primaryEmail =
      emails.find((e) => e.primary === true)?.value ?? emails[0]?.value;
    const memberIbmExt =
      (m["urn:ietf:params:scim:schemas:extension:ibm:2.0:User"] as
        | Record<string, unknown>
        | undefined) ?? {};
    const userName = typeof m.userName === "string" ? m.userName : undefined;
    const displayName =
      (typeof m.displayName === "string" && m.displayName.trim()
        ? m.displayName.trim()
        : undefined) ??
      (typeof m.display === "string" && m.display.trim() ? m.display.trim() : undefined) ??
      (formattedName || undefined) ??
      userName ??
      String(m.value ?? m.id ?? `Member ${mi + 1}`);

    return {
      id: String(m.value ?? m.id ?? `mem-${mi}`),
      displayName,
      userName,
      email: typeof primaryEmail === "string" ? primaryEmail : undefined,
      realm: typeof memberIbmExt.realm === "string" ? memberIbmExt.realm : undefined,
      type: typeof m.type === "string" ? m.type : "user",
    };
  });

  return {
    id: String(raw.id ?? `grp-${idx}`),
    displayName: String(raw.displayName ?? `Group ${idx + 1}`),
    description:
      typeof ibmExt.description === "string"
        ? ibmExt.description
        : typeof raw.description === "string"
          ? raw.description
          : undefined,
    memberCount: members.length,
    members,
  };
}

// --- IN-MEMORY DEMO DIRECTORY STATE (SHARED BY DIRECTORY CONSOLE & MFA RESCUE) ---

interface DemoDirectoryStore {
  users: DirectoryUserSummary[];
  groups: DirectoryGroupSummary[];
  grantsByUser: Record<string, DirectoryOAuthGrant[]>;
  factorsByUser: Record<string, MfaFactorRecord[]>;
}

const globalForDir = globalThis as unknown as {
  __verifyStudioDemoDir?: DemoDirectoryStore;
};

function createInitialDemoDir(): DemoDirectoryStore {
  const users: DirectoryUserSummary[] = [
    {
      id: "demo-u-elena",
      userName: "elena.rostova@acme-corp.com",
      displayName: "Elena Rostova",
      email: "elena.rostova@acme-corp.com",
      givenName: "Elena",
      familyName: "Rostova",
      active: true,
      locked: false,
      realm: "cloudIdentityRealm",
      userCategory: "regular",
      title: "Staff Security Engineer",
      department: "Platform Engineering",
      phoneNumber: "+1-512-555-0142",
      pwdChangedTime: "2026-10-18T14:22:00Z",
      groups: [
        { id: "grp-admins", displayName: "Verify-Admins" },
        { id: "grp-eng", displayName: "APP_PORTAL_ADMIN" },
        { id: "grp-mfa", displayName: "MFA-Passkey-Pilots" },
      ],
    },
    {
      id: "demo-u-marcus",
      userName: "marcus.chen@acme-corp.com",
      displayName: "Marcus Chen",
      email: "marcus.chen@acme-corp.com",
      givenName: "Marcus",
      familyName: "Chen",
      active: true,
      locked: true,
      realm: "cloudIdentityRealm",
      userCategory: "regular",
      title: "Regional Sales Director",
      department: "Enterprise Sales",
      phoneNumber: "+1-415-555-0198",
      pwdChangedTime: "2026-08-03T09:15:00Z",
      pwdAccountLockedTime: "2026-12-05T17:40:00Z",
      groups: [
        { id: "grp-sales", displayName: "APP_CRM_USERS" },
        { id: "grp-all", displayName: "All-Employees" },
      ],
    },
    {
      id: "demo-u-priya",
      userName: "priya.nair@acme-corp.com",
      displayName: "Priya Nair",
      email: "priya.nair@acme-corp.com",
      givenName: "Priya",
      familyName: "Nair",
      active: true,
      locked: false,
      realm: "cloudIdentityRealm",
      userCategory: "regular",
      title: "Identity Architect",
      department: "IAM & Zero Trust",
      phoneNumber: "+1-206-555-0174",
      pwdChangedTime: "2026-11-29T16:05:00Z",
      groups: [
        { id: "grp-admins", displayName: "Verify-Admins" },
        { id: "grp-all", displayName: "All-Employees" },
      ],
    },
    {
      id: "demo-u-contractor",
      userName: "david.park@partner-vendor.io",
      displayName: "David Park (Contractor)",
      email: "david.park@partner-vendor.io",
      givenName: "David",
      familyName: "Park",
      active: false,
      locked: false,
      realm: "cloudIdentityRealm",
      userCategory: "external",
      title: "External Integration Consultant",
      department: "Partner Ops",
      groups: [{ id: "grp-partner", displayName: "Partner-Portal-ReadOnly" }],
    },
  ];

  const groups: DirectoryGroupSummary[] = [
    {
      id: "grp-admins",
      displayName: "Verify-Admins",
      description: "Privileged IAM & Verify Studio administrators",
      memberCount: 2,
      members: [
        { id: "demo-u-elena", displayName: "Elena Rostova", type: "user" },
        { id: "demo-u-priya", displayName: "Priya Nair", type: "user" },
      ],
    },
    {
      id: "grp-eng",
      displayName: "APP_PORTAL_ADMIN",
      description: "Admin role mapped into Partner Portal OIDC claims",
      memberCount: 1,
      members: [{ id: "demo-u-elena", displayName: "Elena Rostova", type: "user" }],
    },
    {
      id: "grp-sales",
      displayName: "APP_CRM_USERS",
      description: "Sales CRM SAML & OIDC access group",
      memberCount: 1,
      members: [{ id: "demo-u-marcus", displayName: "Marcus Chen", type: "user" }],
    },
    {
      id: "grp-all",
      displayName: "All-Employees",
      description: "Birthright Cloud Directory employee group",
      memberCount: 2,
      members: [
        { id: "demo-u-marcus", displayName: "Marcus Chen", type: "user" },
        { id: "demo-u-priya", displayName: "Priya Nair", type: "user" },
      ],
    },
  ];

  const grantsByUser: Record<string, DirectoryOAuthGrant[]> = {
    "demo-u-elena": [
      {
        id: "grant-elena-01",
        clientId: "7a4e91c2-3b8f-49d1-a210-reactspa001",
        applicationName: "Partner Portal SPA (React + Vite)",
        grantType: "authorization_code",
        scopes: ["openid", "profile", "email", "offline_access"],
        created: "2026-12-05T15:10:00Z",
        expires: "2026-12-12T15:10:00Z",
        state: "ACTIVE",
      },
      {
        id: "grant-elena-02",
        clientId: "9b12cc01-8812-40a0-91b2-nextjs002",
        applicationName: "Internal Ops Console (Next.js)",
        grantType: "authorization_code",
        scopes: ["openid", "profile", "email"],
        created: "2026-12-04T11:20:00Z",
        expires: "2026-12-05T23:20:00Z",
        state: "ACTIVE",
      },
    ],
    "demo-u-marcus": [
      {
        id: "grant-marcus-01",
        clientId: "7a4e91c2-3b8f-49d1-a210-reactspa001",
        applicationName: "Partner Portal SPA (React + Vite)",
        grantType: "authorization_code",
        scopes: ["openid", "email"],
        created: "2026-12-01T08:45:00Z",
        expires: "2026-12-08T08:45:00Z",
        state: "ACTIVE",
      },
    ],
    "demo-u-priya": [],
    "demo-u-contractor": [],
  };

  const factorsByUser: Record<string, MfaFactorRecord[]> = {
    "demo-u-elena": [
      {
        id: "fac-elena-fido2",
        type: "fido2",
        label: "MacBook Pro Touch ID Passkey",
        target: "Platform Passkey (Synced)",
        enabled: true,
        validated: true,
        created: "2026-09-12T10:00:00Z",
        lastUsed: "2026-12-05T17:12:00Z",
        rawType: "fido2",
      },
      {
        id: "fac-elena-totp",
        type: "totp",
        label: "IBM Verify Authenticator (TOTP)",
        target: "SHA1 · 6 digits · 30s",
        enabled: true,
        validated: true,
        created: "2026-04-02T14:30:00Z",
        lastUsed: "2026-11-28T09:05:00Z",
        rawType: "totp",
      },
    ],
    "demo-u-marcus": [
      {
        id: "fac-marcus-totp",
        type: "totp",
        label: "Lost iPhone 15 Pro (TOTP)",
        target: "SHA1 · 6 digits · 30s",
        enabled: true,
        validated: true,
        created: "2025-11-10T11:00:00Z",
        lastUsed: "2026-12-04T20:14:00Z",
        attempts: 5,
        rawType: "totp",
      },
      {
        id: "fac-marcus-sms",
        type: "smsotp",
        label: "SMS OTP Backup",
        target: "+1-415-***-0198",
        enabled: true,
        validated: true,
        created: "2025-11-10T11:05:00Z",
        lastUsed: "2026-10-01T13:20:00Z",
        rawType: "smsotp",
      },
      {
        id: "fac-marcus-email",
        type: "emailotp",
        label: "Email OTP",
        target: "marcus.chen@acme-corp.com",
        enabled: true,
        validated: true,
        created: "2025-11-10T11:06:00Z",
        rawType: "emailotp",
      },
    ],
    "demo-u-priya": [
      {
        id: "fac-priya-sig",
        type: "signature",
        label: "IBM Verify Mobile Push (iPhone 16)",
        target: "Biometric Push + Number Match",
        enabled: true,
        validated: true,
        created: "2026-06-15T12:00:00Z",
        lastUsed: "2026-12-05T16:50:00Z",
        rawType: "signature",
      },
    ],
    "demo-u-contractor": [],
  };

  return { users, groups, grantsByUser, factorsByUser };
}

export function getDemoDirectoryStore(): DemoDirectoryStore {
  if (!globalForDir.__verifyStudioDemoDir) {
    globalForDir.__verifyStudioDemoDir = createInitialDemoDir();
  }
  return globalForDir.__verifyStudioDemoDir;
}

/**
 * MFA Rescue facts and rules, shared by the client and the server.
 *
 * Delete paths and entitlements are from IBM's API reference (checked
 * 2026-12-17): every factor delete needs manageEnrollMFAMethodAnyUser to act on
 * someone else's enrolment (manageEnrollMFAMethod only covers your own).
 */
import type { MfaFactorRecord } from "@/lib/server/verify-scim";

const REF = "https://docs.verify.ibm.com/verify/reference";

export interface FactorTypeInfo {
  type: MfaFactorRecord["type"];
  name: string;
  /** Documented DELETE path, with {id}. Null when no delete is documented. */
  deletePath: string | null;
  docUrl: string;
  /** Teaching note: how strong is it, and why. */
  strength: "phishing-resistant" | "strong" | "fallback";
  explain: string;
}

export const FACTOR_TYPES: Record<MfaFactorRecord["type"], FactorTypeInfo> = {
  fido2: {
    type: "fido2",
    name: "Passkey / FIDO2",
    deletePath: "/v2.0/factors/fido2/registrations/{id}",
    docUrl: `${REF}/deletefidoregistration_v20`,
    strength: "phishing-resistant",
    explain:
      "A key pair bound to the site's origin. A fake login page can't use it, which is why NIST requires this kind of authenticator for AAL3.",
  },
  signature: {
    type: "signature",
    name: "IBM Verify app (signature / push)",
    deletePath: "/v1.0/authnmethods/signatures/{id}",
    docUrl: `${REF}/deletesignaturemethod`,
    strength: "strong",
    explain:
      "The phone signs a challenge with a device key. Strong, but a user can still approve a push they didn't start — attackers rely on this ('MFA fatigue').",
  },
  totp: {
    type: "totp",
    name: "Authenticator app code (TOTP)",
    deletePath: "/v2.0/factors/totp/{id}",
    docUrl: `${REF}/deletetotpenrollment_20`,
    strength: "strong",
    explain: "A 6-digit code from a shared secret on the device. Resists replay, but a user can be tricked into typing it into a fake page.",
  },
  smsotp: {
    type: "smsotp",
    name: "SMS code",
    deletePath: "/v2.0/factors/smsotp/{id}",
    docUrl: `${REF}/deletesmsotpenrollment_20`,
    strength: "fallback",
    explain:
      "Depends on the phone number, not the phone. SIM swaps move the number to an attacker; NIST treats phone-network codes as 'restricted'.",
  },
  emailotp: {
    type: "emailotp",
    name: "Email code",
    deletePath: "/v2.0/factors/emailotp/{id}",
    docUrl: `${REF}/deleteemailotpenrollment_20`,
    strength: "fallback",
    explain: "Only as strong as the mailbox. If the mailbox is protected by this same account, it isn't a second factor at all.",
  },
  questions: {
    type: "questions",
    name: "Knowledge questions",
    deletePath: "/v2.0/factors/questions/{id}",
    docUrl: `${REF}/deletekqenrollment_20`,
    strength: "fallback",
    explain: "Answers are often findable online. IBM notes this feature must be enabled by support.",
  },
  other: {
    type: "other",
    name: "Other method",
    deletePath: null,
    docUrl: `${REF}/listfactorenrollments_20`,
    strength: "fallback",
    explain: "Verify Studio doesn't recognise this type, so it won't guess a delete endpoint for it.",
  },
};

export const FACTOR_DELETE_ENTITLEMENT = "manageEnrollMFAMethodAnyUser";

/** Resolve a documented delete path for a factor, or null (never guess). */
export function factorDeletePath(type: string | undefined, id: string): string | null {
  const info = FACTOR_TYPES[(type ?? "other") as MfaFactorRecord["type"]];
  if (!info?.deletePath || !id) return null;
  return info.deletePath.replace("{id}", encodeURIComponent(id));
}

/* ---------- Caller verification policy ---------- */

export type VerificationMethod = "callback" | "video" | "manager" | "in-person";

export const VERIFICATION_METHODS: Record<VerificationMethod, string> = {
  callback: "Called back on the number in the HR record (not the number they called from)",
  video: "Video call, face matched to the badge photo",
  manager: "Manager confirmed the request through a separate channel",
  "in-person": "Seen in person with a badge",
};

export interface CallerVerification {
  method: VerificationMethod | "";
  ticket: string;
  /** Which device the caller says is lost (free text, logged). */
  deviceConfirmed: boolean;
}

/** Ticket ids like INC-1043, SEC-218, RITM0012345. */
const TICKET_RE = /^[A-Z][A-Z0-9]{1,9}-?\d{3,10}$/;

export interface VerificationProblem {
  field: keyof CallerVerification;
  message: string;
}

/** Server-enforced rules: an out-of-band check, a real ticket, and the device confirmed. */
export function checkCallerVerification(v: Partial<CallerVerification> | undefined): VerificationProblem[] {
  const out: VerificationProblem[] = [];
  if (!v?.method || !(v.method in VERIFICATION_METHODS))
    out.push({ field: "method", message: "Record how you verified the caller out of band." });
  if (!v?.ticket || !TICKET_RE.test(v.ticket.trim().toUpperCase()))
    out.push({ field: "ticket", message: "Enter the ticket number (for example INC-1043)." });
  if (!v?.deviceConfirmed)
    out.push({ field: "deviceConfirmed", message: "Confirm with the caller which device is lost or broken." });
  return out;
}

/* ---------- Risk of an action, for the two-step confirmation ---------- */

export interface RescueRisk {
  level: "normal" | "high";
  reasons: string[];
}

/**
 * Removing a factor is high-risk when it leaves the user with no strong
 * factor, or with nothing at all (the next sign-in would let whoever holds the
 * password enrol a new device).
 */
export function assessFactorRemoval(factor: Pick<MfaFactorRecord, "id" | "type">, all: Pick<MfaFactorRecord, "id" | "type">[]): RescueRisk {
  const left = all.filter((f) => f.id !== factor.id);
  const reasons: string[] = [];
  if (left.length === 0) reasons.push("This is the user's last authenticator: the next person to sign in with their password can enrol a new one.");
  else if (!left.some((f) => FACTOR_TYPES[f.type]?.strength !== "fallback"))
    reasons.push("After this, only fallback methods (SMS, email, questions) remain.");
  if (FACTOR_TYPES[factor.type]?.strength === "phishing-resistant")
    reasons.push("You are removing a phishing-resistant passkey; make sure the caller really lost it.");
  return { level: reasons.length ? "high" : "normal", reasons };
}

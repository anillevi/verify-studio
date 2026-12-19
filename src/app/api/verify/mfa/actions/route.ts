import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  isSafeModeBlocked,
  safeModeBlockedPayload,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId } from "@/lib/server/sandbox/tenant";
import { loadCallerFactors } from "@/lib/server/mfa-factors";
import { consumeConfirmation, issueConfirmation, recordAudit, type RescueAction } from "@/lib/server/helpdesk-audit";
import {
  FACTOR_DELETE_ENTITLEMENT,
  VERIFICATION_METHODS,
  assessFactorRemoval,
  checkCallerVerification,
  factorDeletePath,
  type CallerVerification,
  type RescueRisk,
} from "@/lib/mfa/rescue-policy";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

interface Body {
  tenantId?: string;
  demoMode?: boolean;
  phase?: "preview" | "execute";
  action: RescueAction;
  userId: string;
  factorId?: string;
  verification?: Partial<CallerVerification>;
  confirmationId?: string;
  typedUserName?: string;
}

const UNLOCK_PATCH = {
  schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
  Operations: [
    { op: "replace", path: "active", value: true },
    { op: "remove", path: "urn:ietf:params:scim:schemas:extension:ibm:2.0:User:pwdAccountLockedTime" },
  ],
};

const bad = (status: number, messageId: string, messageDescription: string, extra?: object) =>
  NextResponse.json({ messageId, messageDescription, ...extra }, { status });

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return bad(400, "VS_BAD_JSON", "Request body must be JSON.");
  }
  const tenantId = resolveTenantId(body);
  const isDemo = isSandboxTenantId(tenantId);
  const phase = body.phase ?? "execute";
  const { action, userId, factorId } = body;

  if (action !== "unlock_user" && action !== "delete_factor") return bad(400, "INVALID_ACTION", "Unsupported action.");
  if (!userId) return bad(400, "MISSING_USER_ID", "userId is required.");
  if (action === "delete_factor" && !factorId) return bad(400, "MISSING_FACTOR_ID", "factorId is required.");

  const v = body.verification;
  const base = {
    tenantId,
    action,
    userId,
    factorId,
    ticket: v?.ticket?.trim().toUpperCase(),
    verification: v?.method ? VERIFICATION_METHODS[v.method as keyof typeof VERIFICATION_METHODS] : undefined,
  };

  // 1. Caller verification is enforced here, not only by disabled buttons.
  const problems = checkCallerVerification(v);
  if (problems.length) {
    recordAudit({ ...base, phase: "refused", detail: problems.map((p) => p.message).join(" ") });
    return bad(400, "VS_CALLER_NOT_VERIFIED", "Verify the caller before any rescue action.", { problems });
  }

  // 2. Read the current state so the preview and the risk are about the real user.
  let caller;
  try {
    caller = await loadCallerFactors(tenantId, userId);
  } catch (err) {
    const e = err as VerifyApiErrorPayload;
    return bad(e?.status ?? 502, e?.messageId ?? "USER_FETCH_ERROR", e?.messageDescription ?? "Could not read the user from IBM Verify.");
  }
  const userName = caller.user.userName;

  let method: "PATCH" | "DELETE";
  let apiPath: string;
  let risk: RescueRisk;
  let requestBody: unknown;
  const notes: string[] = [];
  if (action === "unlock_user") {
    method = "PATCH";
    apiPath = `/v2.0/Users/${encodeURIComponent(userId)}`;
    requestBody = UNLOCK_PATCH;
    risk = { level: "normal", reasons: [] };
    if (!caller.user.locked && caller.user.active !== false) notes.push("This account isn't locked or disabled; unlocking would change nothing.");
    if (caller.user.active === false) notes.push("This account is disabled: the PATCH sets the documented SCIM active attribute back to true (verified on a live tenant).");
    notes.push(
      "IBM's reference lists pwdAccountLockedTime as read-only and documents no unlock call, so this PATCH is unverified. The Admin Console path is Users & groups → user → Unlock."
    );
  } else {
    const factor = caller.factors.find((f) => f.id === factorId);
    if (!factor) {
      recordAudit({ ...base, userName, phase: "refused", detail: "Factor not found on this user." });
      return bad(404, "VS_FACTOR_NOT_FOUND", "That authenticator isn't enrolled for this user (anymore).");
    }
    const p = factorDeletePath(factor.type, factor.id);
    if (!p) {
      recordAudit({ ...base, userName, factorType: factor.rawType ?? factor.type, phase: "refused", detail: "No documented delete endpoint." });
      return bad(422, "VS_FACTOR_TYPE_UNKNOWN", `Verify Studio doesn't know a documented delete call for '${factor.rawType ?? factor.type}', so it won't guess one.`);
    }
    method = "DELETE";
    apiPath = p;
    risk = assessFactorRemoval(factor, caller.factors);
    notes.push(`Needs the ${FACTOR_DELETE_ENTITLEMENT} entitlement on the API client.`);
  }
  const request = `${method} ${apiPath}`;
  const factorType = caller.factors.find((f) => f.id === factorId)?.type;

  if (phase === "preview") {
    const confirmationId = issueConfirmation(tenantId, action, userId, factorId, risk.level, userName);
    recordAudit({ ...base, userName, factorType, request, phase: "previewed", detail: risk.reasons.join(" ") || undefined });
    return NextResponse.json({
      ok: true,
      phase: "preview",
      request,
      requestBody,
      risk,
      notes,
      confirmationId,
      requiresTypedUserName: risk.level === "high",
      safeModeBlocked: isSafeModeBlocked(tenantId, isDemo),
    });
  }

  // 3. Execute: Safe Mode, then the single-use confirmation from a preview.
  if (isSafeModeBlocked(tenantId, isDemo)) {
    recordAudit({ ...base, userName, factorType, request, phase: "refused", detail: "Safe Mode is on." });
    return NextResponse.json(safeModeBlockedPayload(), {
      status: 403,
      headers: { "x-verify-upstream": `MFA Rescue (${action}) [BLOCKED: SAFE MODE]` },
    });
  }
  const confirm = consumeConfirmation(body.confirmationId, tenantId, action, userId, factorId, body.typedUserName);
  if (!confirm.ok) {
    recordAudit({ ...base, userName, factorType, request, phase: "refused", detail: confirm.message });
    return bad(409, confirm.messageId, confirm.message);
  }

  try {
    const { headers } = await verifyApiRequest(tenantId, apiPath, {
      method,
      ...(action === "unlock_user"
        ? {
            headers: { Accept: "application/scim+json", "Content-Type": "application/scim+json" },
            body: JSON.stringify(UNLOCK_PATCH),
          }
        : {}),
    });
    recordAudit({ ...base, userName, factorType, request, phase: "executed" });
    const message =
      action === "unlock_user" ? `Unlocked ${userName} (${base.ticket}).` : `Removed ${factorType} authenticator ${factorId} from ${userName} (${base.ticket}).`;
    return NextResponse.json(
      { ok: true, action, factorId, message, isDemo },
      { headers: buildVerifyProxyResponseHeaders(request, headers) }
    );
  } catch (err) {
    const e = err as VerifyApiErrorPayload;
    recordAudit({ ...base, userName, factorType, request, phase: "failed", detail: e?.messageDescription });
    return NextResponse.json(
      {
        messageId: e?.messageId ?? "MFA_RESCUE_ERROR",
        messageDescription: e?.messageDescription ?? "Failed to execute MFA rescue action in IBM Verify.",
      },
      { status: e?.status ?? 502, headers: buildVerifyProxyResponseHeaders(request, e?.upstreamHeaders) }
    );
  }
}

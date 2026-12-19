import { NextResponse } from "next/server";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { normalizePolicy } from "@/lib/policy/normalize";
import { unreachableRules } from "@/lib/policy/eval";
import type { AccessPolicy } from "@/lib/policy/types";

export const dynamic = "force-dynamic";

type Err = { status?: number; messageId?: string; messageDescription?: string };

export interface PoliciesPayload {
  sandbox: boolean;
  policies: (AccessPolicy & { unreachable: string[] })[];
}

/**
 * GET /api/verify/access-policies — every policy with its rules, normalised for the
 * simulator. GET /v5.0/policyvault/accesspolicy (readAccessPolicies or manageAccessPolicies).
 */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  try {
    const r = await verifyApiRequest<{ policies?: unknown[] }>(tenantId, "/v5.0/policyvault/accesspolicy");
    const policies = (r.data.policies ?? []).map(normalizePolicy).map((p) => ({ ...p, unreachable: unreachableRules(p) }));
    if (!isSandboxTenantId(tenantId)) recordLiveEvidence(tenantId, "viewed", "policies");
    return NextResponse.json({ sandbox: isSandboxTenantId(tenantId), policies } satisfies PoliciesPayload);
  } catch (e) {
    const err = e as Err;
    const hint = err.status === 403 ? " The API client needs readAccessPolicies (or manageAccessPolicies)." : "";
    return NextResponse.json(
      { messageId: err.messageId ?? "VS_POLICIES_ERROR", messageDescription: (err.messageDescription ?? "Couldn't read access policies.") + hint },
      { status: err.status ?? 502 },
    );
  }
}

interface PutBody {
  tenantId?: string;
  demoMode?: boolean;
  policyId?: string;
  /** Raw rules in the GET shape, in the new order. */
  rules?: unknown[];
}

/**
 * PUT /api/verify/access-policies — practice tenant only. Live tenants are simulate-only:
 * IBM's updateaccesspolicy may create a new revision and changes sign-in for every app
 * that uses the policy, so Verify Studio leaves live edits to the admin console.
 */
export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as PutBody;
  const tenantId = resolveTenantId(body);
  if (!isSandboxTenantId(tenantId)) {
    return NextResponse.json(
      { messageId: "VS_POLICIES_LIVE_READ_ONLY", messageDescription: "Live access policies are simulate-only here. Make the change in Security → Access policies → Edit draft, then publish." },
      { status: 403 },
    );
  }
  if (!body.policyId || !Array.isArray(body.rules) || body.rules.length > 50) {
    return NextResponse.json({ messageId: "VS_POLICIES_BAD_REQUEST", messageDescription: "Send policyId and up to 50 rules." }, { status: 400 });
  }
  try {
    const r = await verifyApiRequest<unknown>(tenantId, `/v5.0/policyvault/accesspolicy/${encodeURIComponent(body.policyId)}`, {
      method: "PUT",
      body: JSON.stringify({ rules: body.rules }),
    });
    return NextResponse.json({ policy: normalizePolicy(r.data) });
  } catch (e) {
    const err = e as Err;
    return NextResponse.json({ messageId: err.messageId ?? "VS_POLICIES_ERROR", messageDescription: err.messageDescription ?? "Couldn't save." }, { status: err.status ?? 502 });
  }
}

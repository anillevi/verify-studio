import { NextResponse } from "next/server";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { verifyAttributePreview } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId } from "@/lib/server/sandbox/tenant";
import { auditPreview, gateLivePreview, previewBody, recentPreviewAudit } from "@/lib/server/attrfn-preview";
import { callEffects, parseExpression } from "@/lib/attrfn/run";

export const dynamic = "force-dynamic";

interface Body {
  tenantId?: string;
  demoMode?: boolean;
  expression?: string;
  datatype?: string;
  currentValue?: string;
  /** Live tenants: preview by uid. Practice tenant: uid or a SCIM user. */
  uid?: string;
  user?: unknown;
  idsuser?: unknown;
}

/**
 * POST /api/verify/attribute-functions/preview — runs the expression on the tenant with
 * POST /v1.0/attributequery/preview (stores nothing). Live tenants: pure expressions only,
 * no Safe Mode unlock needed; anything else is refused. Every live attempt is audited.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const tenantId = resolveTenantId(body);
  const expression = String(body.expression ?? "");
  if (!expression.trim()) {
    return NextResponse.json({ messageId: "VS_ATTRFN_BAD_REQUEST", messageDescription: "Send an expression." }, { status: 400 });
  }
  const live = !isSandboxTenantId(tenantId);
  const parsed = parseExpression(expression);
  const calls = parsed.ast ? [...new Set(callEffects(parsed.ast).map((c) => c.name))] : [];

  if (live) {
    const gate = gateLivePreview(expression);
    if (!gate.ok) {
      auditPreview({ tenantId, allowed: false, messageId: gate.messageId, expressionLength: expression.length, calls });
      return NextResponse.json({ messageId: gate.messageId, messageDescription: gate.message, refused: gate.refused }, { status: 403 });
    }
    if (body.user !== undefined || body.idsuser !== undefined) {
      return NextResponse.json(
        { messageId: "VS_ATTRFN_LIVE_UID_ONLY", messageDescription: "On a live tenant, preview with a real user's id (uid)." },
        { status: 400 }
      );
    }
  }

  const input = previewBody({ ...body, expression, uid: body.uid });
  try {
    const res = await verifyAttributePreview<Record<string, unknown>>(tenantId, input);
    if (live) {
      auditPreview({ tenantId, allowed: true, expressionLength: expression.length, calls });
      recordLiveEvidence(tenantId, "attrfn-previewed", String(Date.now()));
    }
    return NextResponse.json({ result: res.data, endpoint: "POST /v1.0/attributequery/preview" });
  } catch (e) {
    const err = e as { status?: number; messageId?: string; messageDescription?: string };
    if (live) auditPreview({ tenantId, allowed: true, messageId: err.messageId ?? "VS_ATTRFN_PREVIEW_FAILED", expressionLength: expression.length, calls });
    return NextResponse.json(
      { messageId: err.messageId ?? "VS_ATTRFN_PREVIEW_FAILED", messageDescription: err.messageDescription ?? "The preview failed." },
      { status: err.status ?? 502 }
    );
  }
}

/** GET — this tenant's recent preview attempts (no expressions are kept, only lengths and call names). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const tenantId = url.searchParams.get("tenantId") ?? "";
  return NextResponse.json({ audit: tenantId ? recentPreviewAudit(tenantId) : [] });
}

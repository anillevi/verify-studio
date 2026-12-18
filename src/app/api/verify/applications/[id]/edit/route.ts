import { NextResponse } from "next/server";
import { buildVerifyProxyResponseHeaders, isSafeModeBlocked, safeModeBlockedPayload, verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId } from "@/lib/server/sandbox/tenant";
import { applyEdit, checkRequest, recordToRequest, type AppEdit } from "@/lib/server/app-edit";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/verify/applications/{id}/edit  { tenantId?, demoMode?, edit: AppEdit }
 * Reads the app, changes one setting and PUTs the documented body back
 * (docs: updateapplication). Safe Mode is enforced on live tenants.
 */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = (await req.json()) as { tenantId?: string; demoMode?: boolean; edit?: AppEdit };
  const tenantId = resolveTenantId(body);
  const label = `PUT /v1.0/applications/${id}`;
  if (isSafeModeBlocked(tenantId, isSandboxTenantId(tenantId))) {
    return NextResponse.json(safeModeBlockedPayload(), { status: 403, headers: { "x-verify-upstream": `${label} [BLOCKED: SAFE MODE]` } });
  }
  const edit = body.edit;
  if (!edit || !["redirectUris", "samlNameId", "hardening"].includes(edit.kind)) {
    return NextResponse.json({ messageId: "VS_INVALID_EDIT", messageDescription: "Unknown edit." }, { status: 400 });
  }
  try {
    const path = `/v1.0/applications/${encodeURIComponent(id)}`;
    const current = await verifyApiRequest<Record<string, unknown>>(tenantId, path);
    const changed = applyEdit(recordToRequest(current.data), edit);
    if (!changed.body) return NextResponse.json({ messageId: "VS_INVALID_EDIT", messageDescription: changed.error }, { status: 400 });
    const issues = checkRequest(changed.body);
    if (issues.length) {
      return NextResponse.json(
        { messageId: "VS_SCHEMA_INVALID", messageDescription: issues.map((i) => `${i.path}: ${i.message}`).join("; "), issues },
        { status: 400 }
      );
    }
    const { headers } = await verifyApiRequest(tenantId, path, { method: "PUT", body: JSON.stringify(changed.body) });
    return NextResponse.json({ ok: true, id }, { headers: buildVerifyProxyResponseHeaders(label, headers) });
  } catch (err) {
    const e = err as VerifyApiErrorPayload;
    return NextResponse.json(
      { messageId: e?.messageId ?? "VERIFY_API_ERROR", messageDescription: e?.messageDescription ?? "Failed to update the application." },
      { status: e?.status ?? 502, headers: buildVerifyProxyResponseHeaders(label, e?.upstreamHeaders) }
    );
  }
}

import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId } from "@/lib/server/sandbox/tenant";
import { DATATYPES } from "@/lib/attrfn/run";
import { gateLivePreviewClient } from "@/lib/attrfn/gate";
import { isLabOwnedResource, recordLiveEvidence } from "@/lib/server/learning/session";
import { isTenantWritable, safeModeBlockedPayload } from "@/lib/server/safe-mode";

export const dynamic = "force-dynamic";

interface Body {
  tenantId?: string;
  demoMode?: boolean;
  id?: string;
  expression?: string;
  datatype?: string;
}

/**
 * POST /api/verify/attribute-functions/save — saves the function to the attribute with
 * PUT /v1.0/attributes/{id} (name, sourceType and datatype required).
 * Practice tenant: any attribute. Live tenants: only a `vs-learn-` attribute an open
 * live lab planted, with an expression the preview gate allows, and writes unlocked.
 * Other live attributes are refused: change those in the Admin Console, where the change is reviewed.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const tenantId = resolveTenantId(body);
  const id = String(body.id ?? "");
  const datatype = String(body.datatype ?? "");
  if (!id || typeof body.expression !== "string" || !(DATATYPES as string[]).includes(datatype)) {
    return NextResponse.json({ messageId: "VS_ATTRFN_BAD_REQUEST", messageDescription: "Send id, expression and a valid datatype." }, { status: 400 });
  }
  const live = !isSandboxTenantId(tenantId);
  if (live) {
    if (!isLabOwnedResource(tenantId, "attribute", id)) {
      return NextResponse.json(
        { messageId: "VS_ATTRFN_LIVE_SAVE_DISABLED", messageDescription: "On a live tenant the playground only saves the attribute a live lab created. Use Directory → Attributes for the others." },
        { status: 403 }
      );
    }
    const gate = gateLivePreviewClient(body.expression);
    if (!gate.ok) return NextResponse.json({ messageId: gate.messageId, messageDescription: gate.message }, { status: 422 });
    if (!isTenantWritable(tenantId)) {
      const p = safeModeBlockedPayload();
      return NextResponse.json({ messageId: p.messageId, messageDescription: p.messageDescription }, { status: p.status });
    }
  }
  const path = `/v1.0/attributes/${encodeURIComponent(id)}`;
  try {
    const cur = await verifyApiRequest<Record<string, unknown>>(tenantId, path);
    await verifyApiRequest(tenantId, path, {
      method: "PUT",
      body: JSON.stringify({ ...cur.data, datatype, function: { custom: body.expression } }),
    });
    if (live) recordLiveEvidence(tenantId, "attrfn-saved", id);
    return NextResponse.json({ ok: true, calls: [`GET ${path}`, `PUT ${path}`] });
  } catch (e) {
    const err = e as { status?: number; messageId?: string; messageDescription?: string };
    return NextResponse.json({ messageId: err.messageId ?? "VS_ATTRFN_SAVE_FAILED", messageDescription: err.messageDescription ?? "Save failed." }, { status: err.status ?? 502 });
  }
}

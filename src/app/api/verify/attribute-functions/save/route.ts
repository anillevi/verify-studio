import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId } from "@/lib/server/sandbox/tenant";
import { DATATYPES } from "@/lib/attrfn/run";

export const dynamic = "force-dynamic";

interface Body {
  tenantId?: string;
  demoMode?: boolean;
  id?: string;
  expression?: string;
  datatype?: string;
}

/**
 * POST /api/verify/attribute-functions/save — practice tenant only. Saves the function to
 * the attribute with PUT /v1.0/attributes/{id} (name, sourceType and datatype required).
 * Live tenants are refused: change attributes in the Admin Console, where the change is reviewed.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const tenantId = resolveTenantId(body);
  if (!isSandboxTenantId(tenantId)) {
    return NextResponse.json(
      { messageId: "VS_ATTRFN_LIVE_SAVE_DISABLED", messageDescription: "The playground only saves to the practice tenant. Use Directory → Attributes for live tenants." },
      { status: 403 }
    );
  }
  const id = String(body.id ?? "");
  const datatype = String(body.datatype ?? "");
  if (!id || typeof body.expression !== "string" || !(DATATYPES as string[]).includes(datatype)) {
    return NextResponse.json({ messageId: "VS_ATTRFN_BAD_REQUEST", messageDescription: "Send id, expression and a valid datatype." }, { status: 400 });
  }
  const path = `/v1.0/attributes/${encodeURIComponent(id)}`;
  try {
    const cur = await verifyApiRequest<Record<string, unknown>>(tenantId, path);
    await verifyApiRequest(tenantId, path, {
      method: "PUT",
      body: JSON.stringify({ ...cur.data, datatype, function: { custom: body.expression } }),
    });
    return NextResponse.json({ ok: true, calls: [`GET ${path}`, `PUT ${path}`] });
  } catch (e) {
    const err = e as { status?: number; messageId?: string; messageDescription?: string };
    return NextResponse.json({ messageId: err.messageId ?? "VS_ATTRFN_SAVE_FAILED", messageDescription: err.messageDescription ?? "Save failed." }, { status: err.status ?? 502 });
  }
}

import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId } from "@/lib/server/sandbox/tenant";
import { parseFlowModel } from "@/lib/flows/parse";
import { FLOW_LIST_PATH, flowErrorBody } from "@/lib/server/flows";

export const dynamic = "force-dynamic";

interface Body {
  tenantId?: string;
  demoMode?: boolean;
  reference?: string;
  /** The fixed model: an export file or a task list. */
  model?: unknown;
}

const BOUNDARY = "----VerifyStudioFlow";

/** multipart/form-data with the documented "model" file field (JSON). */
function multipartModel(model: unknown): string {
  return [
    `--${BOUNDARY}`,
    'Content-Disposition: form-data; name="model"; filename="model.json"',
    "Content-Type: application/json",
    "",
    JSON.stringify(model),
    `--${BOUNDARY}--`,
    "",
  ].join("\r\n");
}

/**
 * POST /api/verify/flows/publish — practice tenant only. Saves the fixed model
 * (PUT /v1.0/config/models/{reference}, multipart) and publishes it
 * (POST …/{reference}/publish), so a lab can be finished end to end. Live tenants are
 * refused: change and publish flows in the Flow designer, where the trace view helps.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  const tenantId = resolveTenantId(body);
  if (!isSandboxTenantId(tenantId)) {
    return NextResponse.json(
      {
        messageId: "VS_FLOWS_LIVE_PUBLISH_DISABLED",
        messageDescription: "Flow Linter only publishes on the practice tenant. Use the Flow designer for live tenants.",
      },
      { status: 403 }
    );
  }
  const reference = String(body.reference ?? "").trim();
  if (!reference || body.model === undefined) {
    return NextResponse.json({ messageId: "VS_FLOWS_BAD_REQUEST", messageDescription: "Send reference and model." }, { status: 400 });
  }
  let file: unknown;
  try {
    const parsed = parseFlowModel(body.model, "sandbox", reference);
    file = { reference, propertiesSchemaVersion: parsed.propertiesSchemaVersion ?? 1, model: parsed.tasks };
  } catch (e) {
    return NextResponse.json({ messageId: "VS_FLOWS_BAD_MODEL", messageDescription: (e as Error).message }, { status: 400 });
  }
  const base = `${FLOW_LIST_PATH}/${encodeURIComponent(reference)}`;
  const calls: string[] = [];
  try {
    calls.push(`PUT ${base}?showErrors=true`);
    await verifyApiRequest(tenantId, `${base}?showErrors=true`, {
      method: "PUT",
      body: multipartModel(file),
      headers: { "Content-Type": `multipart/form-data; boundary=${BOUNDARY}` },
    });
    calls.push(`POST ${base}/publish`);
    await verifyApiRequest(tenantId, `${base}/publish`, { method: "POST" });
    return NextResponse.json({ published: true, calls });
  } catch (e) {
    const { status, body: b } = flowErrorBody(e);
    const raw = (e as { raw?: { errors?: unknown } }).raw;
    return NextResponse.json({ ...b, errors: raw?.errors ?? [], calls }, { status });
  }
}

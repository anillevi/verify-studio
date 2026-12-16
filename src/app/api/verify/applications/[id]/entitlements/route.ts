import { NextResponse } from "next/server";
import { buildVerifyProxyResponseHeaders, isSafeModeBlocked, safeModeBlockedPayload, verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { entitlementUpdateSchema } from "@/lib/verify-api/schemas/application";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Documented path (docs: getentitlements / updateentitlements). */
const upstream = (id: string) => `/v1.0/owner/applications/${encodeURIComponent(id)}/entitlements`;

function fail(err: unknown, label: string, fallback: string) {
  const e = err as VerifyApiErrorPayload;
  return NextResponse.json(
    { messageId: e?.messageId ?? "VERIFY_API_ERROR", messageDescription: e?.messageDescription ?? fallback },
    { status: e?.status ?? 502, headers: buildVerifyProxyResponseHeaders(label, e?.upstreamHeaders) }
  );
}

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const label = `GET /v1.0/owner/applications/${id}/entitlements`;
  try {
    const { data, headers } = await verifyApiRequest<Record<string, unknown>>(tenantId, upstream(id));
    return NextResponse.json(data, { headers: buildVerifyProxyResponseHeaders(label, headers) });
  } catch (err) {
    return fail(err, label, "Failed to read who may sign in to this application.");
  }
}

/** POST { tenantId?, demoMode?, update: EntitlementBean } */
export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = (await req.json()) as { tenantId?: string; demoMode?: boolean; update?: unknown };
  const tenantId = resolveTenantId(body);
  const label = `POST /v1.0/owner/applications/${id}/entitlements`;
  if (isSafeModeBlocked(tenantId, isSandboxTenantId(tenantId))) {
    return NextResponse.json(safeModeBlockedPayload(), { status: 403, headers: { "x-verify-upstream": `${label} [BLOCKED: SAFE MODE]` } });
  }
  const parsed = entitlementUpdateSchema.safeParse(body.update);
  if (!parsed.success) {
    return NextResponse.json(
      { messageId: "VS_SCHEMA_INVALID", messageDescription: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") },
      { status: 400 }
    );
  }
  try {
    const { data, headers } = await verifyApiRequest(tenantId, upstream(id), { method: "POST", body: JSON.stringify(parsed.data) });
    return NextResponse.json(data ?? { ok: true }, { headers: buildVerifyProxyResponseHeaders(label, headers) });
  } catch (err) {
    return fail(err, label, "Failed to change who may sign in to this application.");
  }
}

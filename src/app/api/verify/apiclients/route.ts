import { API_CLIENTS_ALL } from "@/lib/server/posture-collect";
import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  isSafeModeBlocked,
  safeModeBlockedPayload,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export interface ApiClientSummary {
  id: string;
  clientName: string;
  description?: string;
  enabled: boolean;
  entitlements: string[];
  ipFilterOp: "allow" | "deny" | null;
  ipFilters: string[];
}

function mapClient(raw: Record<string, unknown>, idx: number): ApiClientSummary {
  const ipObj = raw.ipFilterOp as Record<string, unknown> | string | null | undefined;
  // Older responses nest filters under ipFilterOp.ipFilters; the documented shape is flat.
  const ipFilters = Array.isArray(raw.ipFilters)
    ? (raw.ipFilters as unknown[]).map(String)
    : ipObj && typeof ipObj === "object" && Array.isArray(ipObj.ipFilters)
      ? (ipObj.ipFilters as unknown[]).map(String)
      : [];
  const op = typeof ipObj === "string" && (ipObj === "allow" || ipObj === "deny") ? ipObj : ipFilters.length ? "allow" : null;
  return {
    id: String(raw.id ?? raw.clientId ?? `client-${idx}`),
    clientName: String(raw.clientName ?? raw.name ?? "Unnamed client"),
    description: typeof raw.description === "string" ? raw.description : undefined,
    enabled: raw.enabled !== false,
    entitlements: Array.isArray(raw.entitlements) ? (raw.entitlements as unknown[]).map(String) : [],
    ipFilterOp: op,
    ipFilters,
  };
}

function errorResponse(err: unknown, label: string, fallback: string) {
  const apiErr = err as VerifyApiErrorPayload;
  return NextResponse.json(
    {
      messageId: apiErr?.messageId ?? "VERIFY_API_ERROR",
      messageDescription: apiErr?.messageDescription ?? fallback,
    },
    { status: apiErr?.status ?? 502, headers: buildVerifyProxyResponseHeaders(label, apiErr?.upstreamHeaders) }
  );
}

/** GET /api/verify/apiclients → GET /v1.0/apiclients (readAPIClients or manageAPIClients). */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  try {
    const { data, headers } = await verifyApiRequest<{
      apiClients?: Record<string, unknown>[];
      _embedded?: { apiClients?: Record<string, unknown>[] };
    }>(tenantId, API_CLIENTS_ALL);
    const raw = data?.apiClients ?? data?._embedded?.apiClients ?? [];
    return NextResponse.json(
      { apiClients: raw.map(mapClient), isDemo: isSandboxTenantId(tenantId) },
      { headers: buildVerifyProxyResponseHeaders("GET /v1.0/apiclients", headers) }
    );
  } catch (err) {
    return errorResponse(err, "GET /v1.0/apiclients", "Failed to list API clients.");
  }
}

interface WriteBody {
  tenantId?: string;
  demoMode?: boolean;
  /** Present for an update (PUT /v1.0/apiclients/{clientId}). */
  clientId?: string;
  clientName?: string;
  description?: string;
  enabled?: boolean;
  entitlements?: string[];
  ipFilterOp?: "allow" | "deny" | null;
  ipFilters?: string[];
}

/**
 * POST /api/verify/apiclients: create (no clientId) or update (clientId set).
 * Only the documented fields are forwarded; a client-supplied secret is ignored
 * so Verify always generates one.
 */
export async function POST(req: Request) {
  let body: WriteBody;
  try {
    body = (await req.json()) as WriteBody;
  } catch {
    return NextResponse.json({ messageId: "INVALID_JSON", messageDescription: "Body must be JSON." }, { status: 400 });
  }
  const tenantId = resolveTenantId(body);
  const isDemo = isSandboxTenantId(tenantId);
  const isUpdate = Boolean(body.clientId);
  const label = isUpdate ? `PUT /v1.0/apiclients/${body.clientId}` : "POST /v1.0/apiclients";
  if (isSafeModeBlocked(tenantId, isDemo)) {
    return NextResponse.json(safeModeBlockedPayload(), { status: 403 });
  }
  const payload: Record<string, unknown> = {
    clientName: body.clientName,
    enabled: body.enabled,
    entitlements: body.entitlements,
    ...(body.description ? { description: body.description } : {}),
    ipFilterOp: body.ipFilterOp ?? null,
    ...(body.ipFilterOp ? { ipFilters: body.ipFilters ?? [] } : {}),
  };
  try {
    const { data, status, headers } = await verifyApiRequest<Record<string, unknown>>(
      tenantId,
      isUpdate ? `/v1.0/apiclients/${encodeURIComponent(body.clientId!)}` : "/v1.0/apiclients",
      { method: isUpdate ? "PUT" : "POST", body: JSON.stringify(payload), headers: { "Content-Type": "application/json" } }
    );
    const out: Record<string, unknown> = { ok: true, status };
    if (!isUpdate) {
      // IBM createapiclient: 201 with an empty body. "You must perform a GET operation on
      // the returned location header to get the generated client ID and secret."
      // (Live tenant 2026-12-18: Location .../apisecurity/v1.0/apiclients/{id}.) The
      // practice tenant returns the record in the body instead.
      let record = data && typeof data === "object" && Object.keys(data).length > 0 ? data : undefined;
      const newId = headers.get("location")?.split("/").filter(Boolean).pop();
      if (!record && newId) {
        const got = await verifyApiRequest<Record<string, unknown>>(tenantId, `/v1.0/apiclients/${encodeURIComponent(newId)}`);
        record = got.data;
      }
      if (record) {
        out.apiClient = mapClient(record, 0);
        // Shown once to the user; never logged or stored by Verify Studio.
        if (typeof record.clientSecret === "string") out.clientSecret = record.clientSecret;
      }
    }
    return NextResponse.json(out, { status: isUpdate ? 200 : 201, headers: buildVerifyProxyResponseHeaders(label, headers) });
  } catch (err) {
    return errorResponse(err, label, isUpdate ? "Failed to update the API client." : "Failed to create the API client.");
  }
}

/**
 * DELETE /api/verify/apiclients?tenantId=…&clientId=… → DELETE /v1.0/apiclients/{clientId}
 * (IBM deleteapiclient, manageAPIClients; "A successful response is returned even if the
 * object does not exist"). Live tenants need a Safe Mode unlock like every write.
 */
export async function DELETE(req: Request) {
  const sp = new URL(req.url).searchParams;
  const tenantId = resolveTenantIdFromSearch(sp);
  const clientId = sp.get("clientId")?.trim();
  if (!clientId) {
    return NextResponse.json({ messageId: "VS_APICLIENT_ID_REQUIRED", messageDescription: "clientId is required." }, { status: 400 });
  }
  const label = `DELETE /v1.0/apiclients/${clientId}`;
  if (isSafeModeBlocked(tenantId, isSandboxTenantId(tenantId))) {
    return NextResponse.json(safeModeBlockedPayload(), { status: 403 });
  }
  try {
    const { headers } = await verifyApiRequest(tenantId, `/v1.0/apiclients/${encodeURIComponent(clientId)}`, { method: "DELETE" });
    return NextResponse.json({ ok: true, clientId }, { headers: buildVerifyProxyResponseHeaders(label, headers) });
  } catch (err) {
    return errorResponse(err, label, "Failed to delete the API client.");
  }
}

import { NextResponse } from "next/server";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { fetchBothDiscoveryDocs, verifyApiRequest } from "@/lib/server/verify-client";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { sandboxDiscovery } from "@/lib/server/sandbox/oauth-lab";
import { appAuthConfig, checklistScore, endpointCaps, fapiChecklist, tenantFeatures, type AppAuthConfig, type CheckItem } from "@/lib/oauth/readiness";

export const dynamic = "force-dynamic";

export interface ReadinessPayload {
  sandbox: boolean;
  endpoints: { oauth2?: string; legacy?: string };
  features: ReturnType<typeof tenantFeatures>;
  apps: (AppAuthConfig & { checklist: CheckItem[]; score: { passed: number; total: number } })[];
  warnings: string[];
}

/**
 * GET /api/verify/protocol-lab/readiness — read-only. Both public discovery documents,
 * plus each OIDC app's documented settings (GET /v1.0/applications/{id}; needs
 * manageAppAccessAdmin) scored against FAPI 2.0. No secrets are returned.
 */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const sandbox = isSandboxTenantId(tenantId);
  const warnings: string[] = [];

  let docs: { oauth2?: Record<string, unknown>; legacy?: Record<string, unknown> };
  let endpoints: ReadinessPayload["endpoints"] = {};
  if (sandbox) {
    docs = sandboxDiscovery();
    endpoints = { oauth2: String(docs.oauth2!.issuer), legacy: String(docs.legacy!.issuer) };
  } else {
    const tenant = await getTenantWithSecret(tenantId);
    if (!tenant) return NextResponse.json({ messageId: "TENANT_NOT_FOUND", messageDescription: "Tenant not found." }, { status: 404 });
    const r = await fetchBothDiscoveryDocs(tenant.tenantUrl);
    docs = r;
    endpoints = { oauth2: r.oauth2 ? String(r.oauth2.issuer) : undefined, legacy: r.legacy ? String(r.legacy.issuer) : undefined };
    if (!r.oauth2) warnings.push("Couldn't read /oauth2/.well-known/openid-configuration.");
    if (!r.legacy) warnings.push("Couldn't read /oidc/endpoint/default/.well-known/openid-configuration.");
  }
  const features = tenantFeatures(docs.oauth2 ? endpointCaps(docs.oauth2) : undefined, docs.legacy ? endpointCaps(docs.legacy) : undefined);

  const apps: ReadinessPayload["apps"] = [];
  try {
    const { data } = await verifyApiRequest<{ _embedded?: { applications?: Record<string, unknown>[] } }>(tenantId, "/v1.0/applications?limit=100");
    // The list returns HAL summaries without providers, so every app is read and SAML ones are skipped.
    const list = data?._embedded?.applications ?? [];
    const ids = list.map((a) => String(a.id ?? (a._links as { self?: { href?: string } } | undefined)?.self?.href?.split("/").pop() ?? "")).filter(Boolean);
    const details = await Promise.allSettled(ids.slice(0, 50).map((id) => verifyApiRequest<Record<string, unknown>>(tenantId, `/v1.0/applications/${encodeURIComponent(id)}`)));
    details.forEach((d, i) => {
      if (d.status !== "fulfilled") return;
      const cfg = appAuthConfig({ id: ids[i], ...d.value.data });
      if (!cfg) return;
      const checklist = fapiChecklist(cfg);
      apps.push({ ...cfg, checklist, score: checklistScore(checklist) });
    });
    if (ids.length > 50) warnings.push(`Checked the first 50 of ${ids.length} apps.`);
  } catch (e) {
    const err = e as { status?: number; messageDescription?: string };
    warnings.push(err.status === 403 ? "The API client needs manageAppAccessAdmin to read app settings." : err.messageDescription ?? "Couldn't read applications.");
  }
  apps.sort((a, b) => a.score.passed / (a.score.total || 1) - b.score.passed / (b.score.total || 1));
  const payload: ReadinessPayload = { sandbox, endpoints, features, apps, warnings };
  if (!sandbox) recordLiveEvidence(tenantId, "viewed", "protocol-readiness");
  return NextResponse.json(payload);
}

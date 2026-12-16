import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import type { VerifyThemeRecord } from "@/lib/theme-studio";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = resolveTenantIdFromSearch(searchParams);
  const isDemo = isSandboxTenantId(tenantId);

  try {
    const { data, headers } = await verifyApiRequest<Record<string, unknown>>(
      tenantId,
      "/v1.0/branding/themes"
    );
    const rawList =
      (data?.themeRegistrations as Record<string, unknown>[] | undefined) ??
      (data?.themes as Record<string, unknown>[] | undefined) ??
      (Array.isArray(data) ? (data as unknown as Record<string, unknown>[]) : []);

    const themes: VerifyThemeRecord[] = rawList.map((t, idx) => ({
      id: String(t.id ?? `theme-${idx}`),
      name: String(t.name ?? `Theme ${idx + 1}`),
      description: typeof t.description === "string" ? t.description : undefined,
      isDefault: Boolean(t.isDefault) || String(t.id) === "master",
      lastModified: typeof t.lastModified === "string" ? t.lastModified : undefined,
    }));

    return NextResponse.json(
      { themes, accessible: true, isDemo },
      { headers: buildVerifyProxyResponseHeaders("GET /v1.0/branding/themes", headers) }
    );
  } catch (err) {
    const msg =
      err && typeof err === "object" && "messageDescription" in err
        ? String((err as { messageDescription: unknown }).messageDescription)
        : "Requires Manage/Read themes entitlement on your API client.";
    return NextResponse.json(
      {
        themes: [],
        accessible: false,
        warning: msg,
        isDemo,
      },
      { headers: buildVerifyProxyResponseHeaders("GET /v1.0/branding/themes") }
    );
  }
}

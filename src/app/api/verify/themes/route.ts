import { NextResponse } from "next/server";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { THEMES_PATH } from "@/lib/server/themes";

export const dynamic = "force-dynamic";

export interface ThemeRegistration {
  id: string;
  name: string;
  description?: string;
}

/** GET /api/verify/themes — GET /v1.0/branding/themes (readTemplates or manageTemplates). */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const sandbox = isSandboxTenantId(tenantId);
  try {
    const { data } = await verifyApiRequest<{ themeRegistrations?: Record<string, unknown>[] }>(tenantId, THEMES_PATH);
    const themes: ThemeRegistration[] = (data?.themeRegistrations ?? []).map((t) => ({
      id: String(t.id),
      name: String(t.name ?? t.id),
      ...(typeof t.description === "string" ? { description: t.description } : {}),
    }));
    if (!sandbox) recordLiveEvidence(tenantId, "viewed", "themes");
    return NextResponse.json({ themes, sandbox });
  } catch (e) {
    const err = e as { status?: number; messageId?: string; messageDescription?: string };
    return NextResponse.json(
      {
        messageId: err.messageId ?? "VS_THEMES_ERROR",
        messageDescription: err.messageDescription ?? "Couldn't list themes.",
        hint: err.status === 403 ? "The API client needs readTemplates (or manageTemplates)." : undefined,
      },
      { status: err.status ?? 502 }
    );
  }
}

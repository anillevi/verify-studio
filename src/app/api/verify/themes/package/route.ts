import { NextResponse } from "next/server";
import { verifyApiGetBytes } from "@/lib/server/verify-client";
import { resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { THEMES_PATH } from "@/lib/server/themes";

export const dynamic = "force-dynamic";

/**
 * GET /api/verify/themes/package?themeId=…&customizedOnly=true — the theme as a .zip
 * (GET /v1.0/branding/themes/{themeId}; readTemplates or manageTemplates). Read-only.
 * themeId=master is IBM's original package.
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const tenantId = resolveTenantIdFromSearch(sp);
  const themeId = sp.get("themeId") ?? "";
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(themeId)) {
    return NextResponse.json({ messageId: "VS_THEMES_BAD_REQUEST", messageDescription: "Send a themeId." }, { status: 400 });
  }
  const customizedOnly = sp.get("customizedOnly") === "true";
  try {
    const r = await verifyApiGetBytes(tenantId, `${THEMES_PATH}/${encodeURIComponent(themeId)}?customized_only=${customizedOnly}`, "application/octet-stream");
    return new NextResponse(r.bytes as BodyInit, {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${themeId}${customizedOnly ? "-customized" : ""}.zip"`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    const err = e as { status?: number; messageId?: string; messageDescription?: string };
    const none = err.status === 404 && customizedOnly;
    return NextResponse.json(
      {
        messageId: err.messageId ?? "VS_THEMES_ERROR",
        messageDescription: none ? "This theme has no customised files yet: it uses IBM's defaults everywhere." : err.messageDescription ?? "Download failed.",
        noCustomizations: none,
      },
      { status: err.status ?? 502 }
    );
  }
}

import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { DEMO_DIRECTORY_ATTRIBUTES } from "@/lib/server/demo-crypto";
import type { VerifyApiErrorPayload, VerifyDirectoryAttribute } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const demoMode = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (demoMode) {
    return NextResponse.json({
      attributes: DEMO_DIRECTORY_ATTRIBUTES,
      isDemo: true,
    });
  }

  if (!tenantId) {
    return NextResponse.json(
      {
        attributes: DEMO_DIRECTORY_ATTRIBUTES,
        isDemo: true,
      },
      { status: 200 }
    );
  }

  try {
    const { data, headers } = await verifyApiRequest<
      VerifyDirectoryAttribute[] | { attributes?: Record<string, unknown>[]; resources?: Record<string, unknown>[] }
    >(tenantId, "/v1.0/attributes");

    const rawList = Array.isArray(data)
      ? data
      : (data?.attributes ?? data?.resources ?? []);

    const attributes: VerifyDirectoryAttribute[] = rawList.map((item, idx) => {
      const r = item as Record<string, unknown>;
      const schemaAttr = (r.schemaAttribute as Record<string, unknown> | undefined) ?? {};
      const name = String(r.name ?? schemaAttr.name ?? `attr_${idx}`);
      return {
        id: String(r.id ?? name),
        name,
        description: String(r.description ?? schemaAttr.name ?? "Cloud Directory attribute"),
        schemaAttributeName: String(schemaAttr.name ?? r.schemaAttributeName ?? name),
        scimName: typeof schemaAttr.scimName === "string" ? schemaAttr.scimName : undefined,
        dataType: typeof r.datatype === "string" ? r.datatype : "string",
      };
    });

    return NextResponse.json(
      {
        attributes: attributes.length > 0 ? attributes : DEMO_DIRECTORY_ATTRIBUTES,
        isDemo: false,
      },
      { headers: buildVerifyProxyResponseHeaders("GET /v1.0/attributes", headers) }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "VERIFY_ATTRIBUTES_ERROR",
        messageDescription:
          apiErr?.messageDescription ?? "Failed to fetch attributes from /v1.0/attributes.",
        raw: apiErr?.raw,
        fallbackAttributes: DEMO_DIRECTORY_ATTRIBUTES,
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders("GET /v1.0/attributes", apiErr?.upstreamHeaders),
      }
    );
  }
}

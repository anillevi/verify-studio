import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import {
  normalizeRawFlowJson,
  SAMPLE_VERIFY_FLOWS,
  type VerifyFlowDocument,
} from "@/lib/flow-linter";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const isDemo = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (isDemo || !tenantId) {
    return NextResponse.json({
      liveFlows: [],
      sampleFlows: SAMPLE_VERIFY_FLOWS,
      liveAccessible: true,
      isDemo: true,
    });
  }

  const endpoints = ["/v1.0/flows", "/v1.0/workflows"];
  let primaryHeaders: Headers | undefined;
  let lastWarning = "Requires Read flows entitlement or Flow Designer enabled on this tenant.";

  for (const ep of endpoints) {
    try {
      const res = await verifyApiRequest<Record<string, unknown>>(tenantId, ep);
      primaryHeaders = res.headers;
      const rawList =
        (res.data?.flows as Record<string, unknown>[] | undefined) ??
        ((res.data?._embedded as Record<string, unknown> | undefined)?.flows as
          | Record<string, unknown>[]
          | undefined) ??
        (Array.isArray(res.data) ? (res.data as unknown as Record<string, unknown>[]) : []);

      const liveFlows: VerifyFlowDocument[] = [];
      for (const item of rawList.slice(0, 10)) {
        try {
          liveFlows.push(normalizeRawFlowJson(item, "live"));
        } catch {
          // Wrap minimal summary flow
          liveFlows.push({
            id: String(item.id ?? `live-flow-${liveFlows.length}`),
            name: String(item.name ?? "Verify Flow"),
            version: typeof item.version === "string" ? item.version : undefined,
            description: typeof item.description === "string" ? item.description : undefined,
            source: "live",
            nodes: [
              { id: "start", label: String(item.name ?? "Flow Start"), kind: "start" },
              { id: "end", label: "Flow End", kind: "end" },
            ],
            edges: [{ id: "e1", from: "start", to: "end", label: "summary" }],
            raw: item,
          });
        }
      }

      return NextResponse.json(
        {
          liveFlows,
          sampleFlows: SAMPLE_VERIFY_FLOWS,
          liveAccessible: true,
          isDemo: false,
        },
        { headers: buildVerifyProxyResponseHeaders(`GET ${ep}`, primaryHeaders) }
      );
    } catch (err) {
      lastWarning =
        err && typeof err === "object" && "messageDescription" in err
          ? String((err as { messageDescription: unknown }).messageDescription)
          : lastWarning;
    }
  }

  return NextResponse.json(
    {
      liveFlows: [],
      sampleFlows: SAMPLE_VERIFY_FLOWS,
      liveAccessible: false,
      liveWarning: lastWarning,
      isDemo: false,
    },
    { headers: buildVerifyProxyResponseHeaders("GET /v1.0/flows", primaryHeaders) }
  );
}

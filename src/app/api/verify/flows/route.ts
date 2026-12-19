import { NextResponse } from "next/server";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { getSandboxState } from "@/lib/server/sandbox/state";
import { parseFlowList, parseFlowModel } from "@/lib/flows/parse";
import { FLOW_LIST_PATH, flowErrorBody } from "@/lib/server/flows";

export const dynamic = "force-dynamic";

/**
 * GET /api/verify/flows                 → list (FlowsDetails rows)
 * GET /api/verify/flows?reference=<ref> → one model with includeModelData + showErrors, parsed
 * Read-only on live tenants. On the practice tenant, ?reference also records that it was linted.
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const tenantId = resolveTenantIdFromSearch(sp);
  const reference = sp.get("reference");
  try {
    if (!reference) {
      const res = await verifyApiRequest<unknown>(tenantId, FLOW_LIST_PATH);
      return NextResponse.json({ ...parseFlowList(res.data), call: `GET ${FLOW_LIST_PATH}` });
    }
    const path = `${FLOW_LIST_PATH}/${encodeURIComponent(reference)}?includeModelData=true&showErrors=true`;
    const res = await verifyApiRequest<unknown>(tenantId, path);
    const flow = parseFlowModel(res.data, isSandboxTenantId(tenantId) ? "sandbox" : "live", reference);
    if (isSandboxTenantId(tenantId)) {
      const s = getSandboxState();
      if (!s.flowLint.linted.includes(flow.reference)) s.flowLint.linted.push(flow.reference);
    } else {
      recordLiveEvidence(tenantId, "flow-linted", flow.reference);
    }
    return NextResponse.json({ flow, call: `GET ${path}` });
  } catch (e) {
    const { status, body } = flowErrorBody(e);
    return NextResponse.json(body, { status });
  }
}

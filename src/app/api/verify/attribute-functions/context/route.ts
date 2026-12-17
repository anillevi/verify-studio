import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/verify-client";
import { isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";
import { getSandboxState } from "@/lib/server/sandbox/state";
import { practiceUser } from "@/lib/server/sandbox/attrfn-lab";

export const dynamic = "force-dynamic";

interface TestUser {
  id: string;
  label: string;
  /** SCIM user. Practice tenant only; live users are previewed by uid so their data stays on the tenant. */
  scim?: Record<string, unknown>;
}

interface AttrWithFn {
  id: string;
  name: string;
  datatype: string;
  description?: string;
  custom: string;
}

/**
 * GET /api/verify/attribute-functions/context — test users and the attributes that have
 * a custom function, for the playground. Read-only on every tenant.
 * Live: GET /v2.0/Users?count=10 (labels only) and GET /v1.0/attributes.
 */
export async function GET(req: Request) {
  const tenantId = resolveTenantIdFromSearch(new URL(req.url).searchParams);
  const sandbox = isSandboxTenantId(tenantId);
  let users: TestUser[] = [];
  let attributes: AttrWithFn[] = [];
  const warnings: string[] = [];

  if (sandbox) {
    const s = getSandboxState();
    users = s.directory.users.map((u) => ({ id: u.id, label: `${u.displayName} — ${u.department ?? "no department"}`, scim: practiceUser(u) }));
    attributes = s.attributes.map((a) => ({ id: a.id, name: a.name, datatype: a.datatype, description: a.description, custom: a.function.custom }));
    return NextResponse.json({ sandbox, users, attributes, warnings });
  }

  await Promise.all([
    (async () => {
      try {
        const res = await verifyApiRequest<{ Resources?: Record<string, unknown>[] }>(tenantId, "/v2.0/Users?count=10", {
          headers: { Accept: "application/scim+json" },
        });
        users = (res.data?.Resources ?? []).map((r) => ({
          id: String(r.id ?? ""),
          label: String(r.userName ?? r.id ?? "user"),
        }));
      } catch (e) {
        warnings.push(`Users: ${(e as { messageDescription?: string }).messageDescription ?? "couldn't list users"} (needs readUsers).`);
      }
    })(),
    (async () => {
      try {
        const res = await verifyApiRequest<unknown>(tenantId, "/v1.0/attributes");
        const list = (Array.isArray(res.data) ? res.data : []) as Record<string, unknown>[];
        attributes = list
          .filter((a) => typeof (a.function as { custom?: unknown } | undefined)?.custom === "string")
          .map((a) => ({
            id: String(a.id),
            name: String(a.name),
            datatype: String(a.datatype ?? "string"),
            description: typeof a.description === "string" ? a.description : undefined,
            custom: String((a.function as { custom: string }).custom),
          }));
      } catch (e) {
        warnings.push(`Attributes: ${(e as { messageDescription?: string }).messageDescription ?? "couldn't list attributes"} (needs readAttributes).`);
      }
    })(),
  ]);
  return NextResponse.json({ sandbox, users, attributes, warnings });
}

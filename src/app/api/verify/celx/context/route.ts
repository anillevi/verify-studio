import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { DEMO_DIRECTORY_ATTRIBUTES } from "@/lib/server/demo-crypto";
import { getDemoDirectoryStore, normalizeScimUser } from "@/lib/server/verify-scim";
import type { VerifyDirectoryAttribute } from "@/lib/types";

export const dynamic = "force-dynamic";

export interface CelxPersonaFixture {
  id: string;
  label: string;
  context: Record<string, unknown>;
}

function userToCelxContext(u: ReturnType<typeof normalizeScimUser>): Record<string, unknown> {
  const groupNames = u.groups.map((g) => g.displayName);
  return {
    user: {
      id: u.id,
      userName: u.userName,
      displayName: u.displayName,
      email: u.email ?? u.userName,
      givenName: u.givenName ?? "",
      familyName: u.familyName ?? "",
      realm: u.realm,
      userCategory: u.userCategory ?? "regular",
      department: u.department ?? "Engineering",
      title: u.title ?? "",
      active: u.active,
    },
    groupIds: groupNames,
    email: u.email ?? u.userName,
    preferred_username: u.userName,
    ctx: {
      ipAddress: "203.0.113.42",
      country: "US",
      amr: ["pwd"],
    },
    request: {
      clientId: "7a4e91c2-3b8f-49d1-a210-reactspa001",
      scopes: ["openid", "profile", "email"],
    },
  };
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = searchParams.get("tenantId");
  const isDemo = searchParams.get("demoMode") === "true" || tenantId === "__demo__";

  if (isDemo || !tenantId) {
    const store = getDemoDirectoryStore();
    const personas: CelxPersonaFixture[] = store.users.map((u) => ({
      id: u.id,
      label: `${u.displayName} (${u.userCategory || "regular"})`,
      context: userToCelxContext(u),
    }));
    return NextResponse.json({
      attributes: DEMO_DIRECTORY_ATTRIBUTES,
      personas,
      functionsCount: 2,
      isDemo: true,
    });
  }

  let primaryHeaders: Headers | undefined;
  let attributes: VerifyDirectoryAttribute[] = [];
  let personas: CelxPersonaFixture[] = [];
  let functionsCount = 0;

  await Promise.all([
    // 1. Live Directory Attributes
    (async () => {
      try {
        const res = await verifyApiRequest<unknown>(tenantId, "/v1.0/attributes");
        primaryHeaders = res.headers;
        const raw = res.data;
        const list = Array.isArray(raw)
          ? raw
          : ((raw as Record<string, unknown>)?.attributes as Record<string, unknown>[]) ?? [];
        attributes = list.map((a: Record<string, unknown>, i: number) => ({
          id: String(a.id ?? a.name ?? `attr-${i}`),
          name: String(a.name ?? "attribute"),
          description: String(a.description ?? ""),
          schemaAttributeName: String(
            (a.schemaAttribute as Record<string, unknown> | undefined)?.name ??
              a.schemaAttributeName ??
              a.name ??
              ""
          ),
          dataType: typeof a.datatype === "string" ? a.datatype : "string",
        }));
      } catch {
        attributes = DEMO_DIRECTORY_ATTRIBUTES;
      }
    })(),

    // 2. Sample live Cloud Directory users (sanitized)
    (async () => {
      try {
        const res = await verifyApiRequest<Record<string, unknown>>(
          tenantId,
          "/v2.0/Users?count=5",
          { headers: { Accept: "application/scim+json" } }
        );
        if (!primaryHeaders) primaryHeaders = res.headers;
        const list = Array.isArray(res.data?.Resources)
          ? (res.data.Resources as Record<string, unknown>[])
          : [];
        personas = list.map((raw, idx) => {
          const norm = normalizeScimUser(raw, idx);
          return {
            id: norm.id,
            label: `${norm.displayName} (${norm.realm})`,
            context: userToCelxContext(norm),
          };
        });
      } catch {
        // fallback to demo personas below
      }
    })(),

    // 3. Attribute functions count (best-effort)
    (async () => {
      try {
        const res = await verifyApiRequest<Record<string, unknown>>(
          tenantId,
          "/v1.0/attributefunctions"
        );
        const list =
          (res.data?.functions as unknown[] | undefined) ??
          (res.data?.attributeFunctions as unknown[] | undefined) ??
          (Array.isArray(res.data) ? res.data : []);
        functionsCount = list.length;
      } catch {
        functionsCount = 0;
      }
    })(),
  ]);

  if (personas.length === 0) {
    const store = getDemoDirectoryStore();
    personas = store.users.map((u) => ({
      id: u.id,
      label: `${u.displayName} (Sample)`,
      context: userToCelxContext(u),
    }));
  }

  return NextResponse.json(
    {
      attributes,
      personas,
      functionsCount,
      isDemo: false,
    },
    {
      headers: buildVerifyProxyResponseHeaders(
        "GET /v1.0/attributes + /v2.0/Users?count=5 (CELx Context)",
        primaryHeaders
      ),
    }
  );
}

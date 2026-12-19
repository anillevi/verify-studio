import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import {
  buildScimUserFilter,
  normalizeScimGroup,
  normalizeScimUser,
} from "@/lib/server/verify-scim";
import type { VerifyApiErrorPayload } from "@/lib/types";
import { normalizeScimPage, parseScimFilter } from "@/lib/directory/scim-filter";
import { recordLiveEvidence } from "@/lib/server/learning/session";
import { isSandboxTenantId, resolveTenantIdFromSearch } from "@/lib/server/sandbox/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const tenantId = resolveTenantIdFromSearch(searchParams);
  const isDemo = isSandboxTenantId(tenantId);
  const query = (searchParams.get("q") ?? "").trim();
  const resource = searchParams.get("resource") === "groups" ? "groups" : "users";

  if (resource === "groups") {
    try {
      const qs = new URLSearchParams({ count: "50" });
      if (query) {
        qs.set("filter", `displayName co "${query.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);
      }
      const { data, headers } = await verifyApiRequest<Record<string, unknown>>(
        tenantId,
        `/v2.0/Groups?${qs.toString()}`,
        { headers: { Accept: "application/scim+json" } }
      );
      const list = Array.isArray(data?.Resources)
        ? (data.Resources as Record<string, unknown>[])
        : [];

      // IBM Verify's GET /v2.0/Groups list endpoint omits members until
      // each group is hydrated via GET /v2.0/Groups/{id}?memberAttributes=...
      const memberAttributes = [
        "userName",
        "id",
        "displayName",
        "emails",
        "name",
        "urn:ietf:params:scim:schemas:extension:ibm:2.0:User:realm",
        "urn:ietf:params:scim:schemas:extension:ibm:2.0:User:userCategory",
      ].join(",");
      const hydrateLimit = 25;

      const hydratedList = await Promise.all(
        list.map(async (rawGroup, idx) => {
          const groupId = typeof rawGroup.id === "string" ? rawGroup.id.trim() : "";
          const alreadyHasMembers =
            Array.isArray(rawGroup.members) && rawGroup.members.length > 0;

          if (!alreadyHasMembers && idx < hydrateLimit && groupId) {
            try {
              // Omit membershipType=firstLevelGroups so Verify returns direct user + group members;
              // fall back to bare /v2.0/Groups/{id} if members array is still empty.
              const detailQs = new URLSearchParams({
                memberAttributes,
                memberCount: "200",
                limit: "200",
              });
              let detail = await verifyApiRequest<Record<string, unknown>>(
                tenantId,
                `/v2.0/Groups/${encodeURIComponent(groupId)}?${detailQs.toString()}`,
                { headers: { Accept: "application/scim+json" } }
              );
              const firstMembers = detail.data?.members;
              const hasFirstMembers = Array.isArray(firstMembers) && firstMembers.length > 0;
              if (!hasFirstMembers) {
                const bare = await verifyApiRequest<Record<string, unknown>>(
                  tenantId,
                  `/v2.0/Groups/${encodeURIComponent(groupId)}`,
                  { headers: { Accept: "application/scim+json" } }
                );
                if (Array.isArray(bare.data?.members) && bare.data.members.length > 0) {
                  detail = bare;
                }
              }
              if (detail.data && typeof detail.data === "object") {
                return { ...rawGroup, ...detail.data, id: groupId };
              }
            } catch {
              // Fall back to summary group record if member hydration fails
            }
          }
          return rawGroup;
        })
      );

      const groups = hydratedList.map((g, i) => normalizeScimGroup(g, i));
      return NextResponse.json(
        {
          groups,
          totalResults: typeof data?.totalResults === "number" ? data.totalResults : groups.length,
          isDemo,
        },
        {
          headers: buildVerifyProxyResponseHeaders(
            "GET /v2.0/Groups (+ member hydration)",
            headers
          ),
        }
      );
    } catch (err) {
      const apiErr = err as VerifyApiErrorPayload;
      return NextResponse.json(
        {
          messageId: apiErr?.messageId ?? "SCIM_GROUPS_ERROR",
          messageDescription:
            apiErr?.messageDescription ??
            "Failed to query /v2.0/Groups. Ensure Read groups entitlement is enabled on your API client.",
        },
        {
          status: apiErr?.status ?? 502,
          headers: buildVerifyProxyResponseHeaders("GET /v2.0/Groups", apiErr?.upstreamHeaders),
        }
      );
    }
  }

  // Raw SCIM filter (the filter tutor) takes precedence over the simple search box.
  const rawFilter = (searchParams.get("filter") ?? "").trim();
  if (rawFilter) {
    const parsed = parseScimFilter(rawFilter);
    if (!parsed.ok) {
      return NextResponse.json(
        {
          messageId: "VS_SCIM_FILTER_INVALID",
          messageDescription: parsed.issues.find((i) => i.severity === "error")?.message ?? "Invalid SCIM filter.",
          issues: parsed.issues,
        },
        { status: 400 }
      );
    }
  }
  const page = normalizeScimPage(searchParams.get("startIndex"), searchParams.get("count"), 25, 100);

  try {
    const qs = new URLSearchParams({ startIndex: String(page.startIndex), count: String(page.count) });
    const filter = rawFilter || buildScimUserFilter(query);
    if (filter) qs.set("filter", filter);
    const requestPath = `/v2.0/Users?${qs.toString()}`;

    const { data, headers } = await verifyApiRequest<Record<string, unknown>>(
      tenantId,
      requestPath,
      { headers: { Accept: "application/scim+json" } }
    );
    const list = Array.isArray(data?.Resources)
      ? (data.Resources as Record<string, unknown>[])
      : [];
    const users = list.map((u, i) => normalizeScimUser(u, i));
    if (!isDemo && rawFilter) recordLiveEvidence(tenantId, "scim-filters", rawFilter);
    return NextResponse.json(
      {
        users,
        totalResults: typeof data?.totalResults === "number" ? data.totalResults : users.length,
        startIndex: typeof data?.startIndex === "number" ? data.startIndex : page.startIndex,
        itemsPerPage: typeof data?.itemsPerPage === "number" ? data.itemsPerPage : users.length,
        requestPath,
        isDemo,
      },
      { headers: buildVerifyProxyResponseHeaders("GET /v2.0/Users", headers) }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "SCIM_USERS_ERROR",
        messageDescription:
          apiErr?.messageDescription ??
          "Failed to query /v2.0/Users. Ensure Read users entitlement is enabled on your API client.",
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders("GET /v2.0/Users", apiErr?.upstreamHeaders),
      }
    );
  }
}

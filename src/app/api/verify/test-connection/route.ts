import { NextResponse } from "next/server";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import {
  buildVerifyProxyResponseHeaders,
  testVerifyTenantConnection,
} from "@/lib/server/verify-client";
import { sandboxDiscovery } from "@/lib/server/sandbox/oauth-lab";
import { SANDBOX_TENANT_ID } from "@/lib/server/sandbox/tenant";
import type { ConnectionTestResult, OidcDiscoveryDoc } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      tenantId?: string;
      demoMode?: boolean;
      tenantUrl?: string;
      clientId?: string;
      clientSecret?: string;
    };

    if (body.demoMode || body.tenantId === SANDBOX_TENANT_ID) {
      // The practice tenant is in-process: there is no token to request. Report its own
      // discovery document (the one the Protocol Lab reads) and the scopes it grants.
      const { legacy } = sandboxDiscovery();
      const issuer = String(legacy.issuer);
      const result: ConnectionTestResult = {
        ok: true,
        latencyMs: 0,
        tokenEndpoint: String(legacy.token_endpoint),
        discoveryEndpoint: `${issuer}/.well-known/openid-configuration`,
        scopes: ["openid", "manageApplications", "readApplications", "readAttributes", "readUsers", "readGroups"],
        tokenExpiresIn: 7200,
        discovery: legacy as unknown as OidcDiscoveryDoc,
      };
      return NextResponse.json(result);
    }

    let tenantUrl = body.tenantUrl?.trim() ?? "";
    let clientId = body.clientId?.trim() ?? "";
    let clientSecret = body.clientSecret?.trim() ?? "";
    let cacheKey: string | undefined;

    if (body.tenantId) {
      const saved = await getTenantWithSecret(body.tenantId);
      if (!saved) {
        return NextResponse.json(
          {
            ok: false,
            latencyMs: 0,
            tokenEndpoint: "",
            scopes: [],
            error: {
              status: 404,
              messageId: "TENANT_NOT_FOUND",
              messageDescription: "Saved tenant profile could not be found.",
            },
          } satisfies ConnectionTestResult,
          { status: 404 }
        );
      }
      tenantUrl = tenantUrl || saved.tenantUrl;
      clientId = clientId || saved.clientId;
      clientSecret = clientSecret || saved.clientSecret;
      cacheKey = saved.id;
    }

    if (!tenantUrl || !clientId || !clientSecret) {
      return NextResponse.json(
        {
          ok: false,
          latencyMs: 0,
          tokenEndpoint: "",
          scopes: [],
          error: {
            status: 400,
            messageId: "MISSING_CREDENTIALS",
            messageDescription:
              "Tenant Base URL, API Client ID, and API Client Secret are required to test the connection.",
          },
        } satisfies ConnectionTestResult,
        { status: 400 }
      );
    }

    const { upstreamHeaders, ...result } = await testVerifyTenantConnection({
      tenantUrl,
      clientId,
      clientSecret,
      cacheKey,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: buildVerifyProxyResponseHeaders(
        "POST /v1.0/endpoint/default/token + /.well-known/openid-configuration",
        upstreamHeaders
      ),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        latencyMs: 0,
        tokenEndpoint: "",
        scopes: [],
        error: {
          status: 500,
          messageId: "PROXY_ERROR",
          messageDescription: err instanceof Error ? err.message : "Connection test failed",
        },
      } satisfies ConnectionTestResult,
      { status: 500 }
    );
  }
}

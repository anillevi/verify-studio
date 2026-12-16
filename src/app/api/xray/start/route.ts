import { NextResponse } from "next/server";
import { isEndpointOnTenantHost, validateTenantUrl } from "@/lib/tenant-url";
import {
  generatePkceBundle,
  savePendingOidcSession,
} from "@/lib/server/xray-session-store";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import { fetchOidcDiscovery } from "@/lib/server/verify-client";
import { DEMO_DISCOVERY_DOC, mintDemoOidcTokens } from "@/lib/server/demo-crypto";
import type { LiveOidcRunResult, ProtocolTraceStep } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_OIDC_PREFIXES = new Set(["/oidc/endpoint/default", "/v1.0/endpoint/default"]);

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      tenantId?: string;
      demoMode?: boolean;
      appName?: string;
      clientId: string;
      clientSecret?: string;
      scopes?: string[];
      accessTokenFormat?: "jwt" | "opaque";
      endpointVersion?: string;
    };

    const scopes =
      body.scopes && body.scopes.length > 0 ? body.scopes : ["openid", "profile", "email"];
    const clientId = (body.clientId || "7a4e91c2-3b8f-49d1-a210-reactspa001").trim();
    const appName = (body.appName || "OIDC Test App").trim();
    const redirectUri = `${new URL(req.url).origin}/api/xray/callback`;

    const { codeVerifier, codeChallenge, state, nonce } = generatePkceBundle();

    // Built-in Demo Mode: run a full realistic 3-party PKCE flow with real RS256-signed demo tokens
    if (body.demoMode || !body.tenantId || body.tenantId === "__demo__") {
      const minted = await mintDemoOidcTokens({
        clientId,
        nonce,
        scopes,
        accessTokenFormat: body.accessTokenFormat ?? "jwt",
      });

      const fakeCode = `vrfy_authz_${state.slice(0, 14)}`;
      const authorizeUrl = `${DEMO_DISCOVERY_DOC.authorization_endpoint}?client_id=${encodeURIComponent(clientId)}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scopes.join(" "))}&state=${state}&nonce=${nonce}&code_challenge=${codeChallenge}&code_challenge_method=S256`;

      const trace: ProtocolTraceStep[] = [
        {
          id: "step-pkce",
          stepNumber: 1,
          title: "Generate PKCE Verifier, Challenge, State & Nonce",
          from: "app",
          to: "app",
          channel: "local",
          durationMs: 2,
          summary:
            "Your app creates high-entropy random values locally and hashes code_verifier with SHA-256 to derive code_challenge.",
          securityCheck:
            "code_verifier stays strictly on your app/session; only its one-way S256 hash travels through the browser.",
          params: {
            code_challenge_method: "S256",
            code_challenge: codeChallenge,
            state,
            nonce,
          },
        },
        {
          id: "step-authorize",
          stepNumber: 2,
          title: "Redirect Browser to IBM Verify /authorize",
          from: "browser",
          to: "verify",
          channel: "front-channel",
          method: "GET",
          url: authorizeUrl,
          status: 302,
          durationMs: 118,
          summary:
            "The user's browser is redirected to IBM Verify SaaS where Cloud Directory credentials & MFA are verified.",
          securityCheck:
            "Verify checks that redirect_uri matches the app's registered list byte-for-byte and confirms user entitlement.",
          params: {
            client_id: clientId,
            response_type: "code",
            redirect_uri: redirectUri,
            scope: scopes.join(" "),
            code_challenge: codeChallenge,
            state,
            nonce,
          },
        },
        {
          id: "step-callback",
          stepNumber: 3,
          title: "Verify Redirects Back with Authorization Code",
          from: "verify",
          to: "browser",
          channel: "front-channel",
          method: "GET",
          url: `${redirectUri}?code=${fakeCode}&state=${state}`,
          status: 302,
          durationMs: 34,
          summary:
            "Verify redirects the browser to your callback URL carrying a short-lived, single-use authorization code and the original state.",
          securityCheck:
            "Your app compares returned state === stored state to block CSRF / login-mixup attacks before exchanging the code.",
          params: {
            code: fakeCode,
            state,
          },
        },
        {
          id: "step-token",
          stepNumber: 4,
          title: "Back-Channel Token Exchange at /token",
          from: "app",
          to: "verify",
          channel: "back-channel",
          method: "POST",
          url: DEMO_DISCOVERY_DOC.token_endpoint,
          status: 200,
          durationMs: 86,
          summary:
            "Your app posts the authorization code + original code_verifier directly to Verify over TLS to receive id_token and access_token.",
          securityCheck:
            "IBM Verify computes SHA256(code_verifier) === code_challenge (PKCE) and signs the ID Token with its RS256 private key.",
          params: {
            grant_type: "authorization_code",
            code: fakeCode,
            redirect_uri: redirectUri,
            client_id: clientId,
            code_verifier: codeVerifier,
          },
          responsePreview: {
            token_type: "Bearer",
            expires_in: minted.expiresIn,
            scope: scopes.join(" "),
            has_id_token: Boolean(minted.idToken),
            access_token_format: body.accessTokenFormat ?? "jwt",
          },
        },
        {
          id: "step-userinfo",
          stepNumber: 5,
          title: "Fetch User Profile from /userinfo",
          from: "app",
          to: "verify",
          channel: "back-channel",
          method: "GET",
          url: DEMO_DISCOVERY_DOC.userinfo_endpoint,
          status: 200,
          durationMs: 49,
          summary:
            "Your app calls Verify's /userinfo endpoint with Authorization: Bearer <access_token> to retrieve live Cloud Directory claims.",
          securityCheck:
            "Verify validates the access token's active grant and filters returned attributes by the granted scopes.",
          responsePreview: minted.userinfo,
        },
      ];

      const runResult: LiveOidcRunResult = {
        startedAt: new Date().toISOString(),
        appName,
        clientId,
        scopes,
        codeVerifier,
        codeChallenge,
        state,
        nonce,
        idToken: minted.idToken,
        accessToken: minted.accessToken,
        tokenType: "Bearer",
        expiresIn: minted.expiresIn,
        userinfo: minted.userinfo,
        trace,
        isDemo: true,
      };

      return NextResponse.json({
        mode: "demo",
        runResult,
      });
    }

    // Live Tenant Mode: build real IBM Verify /authorize URL + store PKCE session
    const tenant = await getTenantWithSecret(body.tenantId);
    if (!tenant) {
      return NextResponse.json(
        { messageDescription: "Selected tenant was not found." },
        { status: 404 }
      );
    }

    const urlCheck = validateTenantUrl(tenant.tenantUrl);
    if (!urlCheck.ok) {
      return NextResponse.json(
        { messageId: "TENANT_URL_NOT_ALLOWED", messageDescription: urlCheck.reason },
        { status: 400 }
      );
    }
    const baseUrl = urlCheck.url;
    const prefix = ALLOWED_OIDC_PREFIXES.has(body.endpointVersion ?? "")
      ? (body.endpointVersion as string)
      : "/oidc/endpoint/default";
    let authorizationEndpoint = `${baseUrl}${prefix}/authorize`;
    let tokenEndpoint = `${baseUrl}${prefix}/token`;
    let userinfoEndpoint = `${baseUrl}${prefix}/userinfo`;

    try {
      const disc = await fetchOidcDiscovery(baseUrl);
      // Only trust discovered endpoints that live on the tenant's own host.
      const onHost = (u?: string) => (u && isEndpointOnTenantHost(u, baseUrl) ? u : undefined);
      authorizationEndpoint = onHost(disc.discovery.authorization_endpoint) || authorizationEndpoint;
      tokenEndpoint = onHost(disc.discovery.token_endpoint) || tokenEndpoint;
      userinfoEndpoint = onHost(disc.discovery.userinfo_endpoint) || userinfoEndpoint;
    } catch {
      // Fallback to conventional endpoints
    }

    savePendingOidcSession({
      state,
      nonce,
      codeVerifier,
      codeChallenge,
      appName,
      clientId,
      clientSecret: body.clientSecret?.trim() || undefined,
      scopes,
      redirectUri,
      authorizationEndpoint,
      tokenEndpoint,
      userinfoEndpoint,
      createdAtMs: Date.now(),
    });

    const authUrl = new URL(authorizationEndpoint);
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("scope", scopes.join(" "));
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("nonce", nonce);
    authUrl.searchParams.set("code_challenge", codeChallenge);
    authUrl.searchParams.set("code_challenge_method", "S256");

    return NextResponse.json({
      mode: "live",
      authorizeUrl: authUrl.toString(),
      redirectUri,
      pkce: {
        codeVerifier,
        codeChallenge,
        state,
        nonce,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        messageDescription:
          err instanceof Error ? err.message : "Unable to start OIDC flow",
      },
      { status: 500 }
    );
  }
}

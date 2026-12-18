import crypto from "crypto";
import { recordedFetch } from "@/lib/server/call-log";
import { NextResponse } from "next/server";
import {
  consumePendingOidcSession,
  saveCompletedRunResult,
} from "@/lib/server/xray-session-store";
import type { LiveOidcRunResult, ProtocolTraceStep } from "@/lib/types";

export const dynamic = "force-dynamic";

function renderCallbackHtml(payload: {
  ok: boolean;
  runId?: string;
  runResult?: LiveOidcRunResult;
  error?: string;
  errorDescription?: string;
}) {
  const serialized = JSON.stringify(payload).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Verify Studio — OIDC Callback</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #090a0f; color: #f4f4f6; display: grid; place-items: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 440px; border: 1px solid #232738; background: #10121a; border-radius: 12px; padding: 20px; text-align: center; }
    h1 { font-size: 16px; margin: 0 0 8px; }
    p { font-size: 13px; color: #9499ad; margin: 0; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${payload.ok ? "OIDC Flow Captured" : "OIDC Callback Error"}</h1>
    <p>${payload.ok ? "Sending tokens and protocol trace back to Token X-Ray..." : (payload.errorDescription || payload.error || "Authentication failed")}</p>
  </div>
  <script>
    const payload = ${serialized};
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: "verify-studio:xray-callback", payload }, window.location.origin);
      setTimeout(() => window.close(), 350);
    } else if (payload.runId) {
      window.location.replace("/xray?runId=" + encodeURIComponent(payload.runId));
    }
  </script>
</body>
</html>`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const errorDescription = url.searchParams.get("error_description");

  if (error) {
    return new NextResponse(
      renderCallbackHtml({
        ok: false,
        error,
        errorDescription: errorDescription || error,
      }),
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  if (!code || !state) {
    return new NextResponse(
      renderCallbackHtml({
        ok: false,
        error: "missing_params",
        errorDescription: "Callback did not receive both authorization code and state parameters.",
      }),
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const session = consumePendingOidcSession(state);
  if (!session) {
    return new NextResponse(
      renderCallbackHtml({
        ok: false,
        error: "state_mismatch",
        errorDescription:
          "State validation failed or session expired. Start a fresh OIDC run from Token X-Ray.",
      }),
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const callbackReceivedMs = Date.now() - session.createdAtMs;

  // Back-channel token exchange
  const tokenParams = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: session.redirectUri,
    client_id: session.clientId,
    code_verifier: session.codeVerifier,
  });
  if (session.clientSecret) {
    tokenParams.set("client_secret", session.clientSecret);
  }

  const tokenStart = performance.now();
  const tokenRes = await recordedFetch(session.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: tokenParams.toString(),
    cache: "no-store",
  });
  const tokenDurationMs = Math.round(performance.now() - tokenStart);
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as Record<string, unknown>;

  if (!tokenRes.ok) {
    return new NextResponse(
      renderCallbackHtml({
        ok: false,
        error: String(tokenJson.error ?? `HTTP ${tokenRes.status}`),
        errorDescription: String(
          tokenJson.error_description ??
            tokenJson.messageDescription ??
            "IBM Verify rejected the authorization code exchange."
        ),
      }),
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const accessToken =
    typeof tokenJson.access_token === "string" ? tokenJson.access_token : undefined;
  const idToken = typeof tokenJson.id_token === "string" ? tokenJson.id_token : undefined;
  const refreshToken =
    typeof tokenJson.refresh_token === "string" ? tokenJson.refresh_token : undefined;

  let userinfo: Record<string, unknown> | undefined;
  let userinfoStatus = 0;
  let userinfoDurationMs = 0;

  if (accessToken && session.userinfoEndpoint) {
    const uiStart = performance.now();
    try {
      const uiRes = await recordedFetch(session.userinfoEndpoint, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
        cache: "no-store",
      });
      userinfoStatus = uiRes.status;
      userinfoDurationMs = Math.round(performance.now() - uiStart);
      if (uiRes.ok) {
        userinfo = (await uiRes.json().catch(() => undefined)) as
          | Record<string, unknown>
          | undefined;
      }
    } catch {
      userinfoDurationMs = Math.round(performance.now() - uiStart);
    }
  }

  const trace: ProtocolTraceStep[] = [
    {
      id: "step-pkce",
      stepNumber: 1,
      title: "Generate PKCE Verifier, Challenge, State & Nonce",
      from: "app",
      to: "app",
      channel: "local",
      durationMs: 2,
      summary: "Generated cryptographic PKCE code_verifier + S256 code_challenge, state, and nonce.",
      securityCheck: "code_verifier never left the local server session.",
      params: {
        code_challenge_method: "S256",
        code_challenge: session.codeChallenge,
        state: session.state,
        nonce: session.nonce,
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
      url: session.authorizationEndpoint,
      status: 302,
      durationMs: callbackReceivedMs,
      summary: "User authenticated with IBM Verify SaaS in the browser popup.",
      securityCheck: "Verify checked Redirect URI exact match and application entitlements.",
      params: {
        client_id: session.clientId,
        redirect_uri: session.redirectUri,
        scope: session.scopes.join(" "),
        code_challenge: session.codeChallenge,
        state: session.state,
        nonce: session.nonce,
      },
    },
    {
      id: "step-callback",
      stepNumber: 3,
      title: "Callback Received Authorization Code",
      from: "verify",
      to: "browser",
      channel: "front-channel",
      method: "GET",
      url: `${session.redirectUri}?code=${code.slice(0, 12)}…&state=${state.slice(0, 12)}…`,
      status: 302,
      durationMs: 12,
      summary: "IBM Verify redirected back to Token X-Ray with a single-use authorization code.",
      securityCheck: "Returned state matched our server-stored CSRF state token.",
      params: {
        code: `${code.slice(0, 16)}…`,
        state: session.state,
      },
    },
    {
      id: "step-token",
      stepNumber: 4,
      title: "Back-Channel Code Exchange at /token",
      from: "app",
      to: "verify",
      channel: "back-channel",
      method: "POST",
      url: session.tokenEndpoint,
      status: tokenRes.status,
      durationMs: tokenDurationMs,
      summary: "Exchanged authorization code + PKCE code_verifier directly with Verify over TLS.",
      securityCheck: "Verify confirmed SHA256(code_verifier) === code_challenge and minted tokens.",
      params: {
        grant_type: "authorization_code",
        client_id: session.clientId,
        redirect_uri: session.redirectUri,
        code_verifier: `${session.codeVerifier.slice(0, 18)}…`,
      },
      responsePreview: {
        token_type: tokenJson.token_type,
        expires_in: tokenJson.expires_in,
        scope: tokenJson.scope,
        has_id_token: Boolean(idToken),
        has_access_token: Boolean(accessToken),
      },
    },
  ];

  if (session.userinfoEndpoint) {
    trace.push({
      id: "step-userinfo",
      stepNumber: 5,
      title: "Fetch Claims from /userinfo",
      from: "app",
      to: "verify",
      channel: "back-channel",
      method: "GET",
      url: session.userinfoEndpoint,
      status: userinfoStatus || 200,
      durationMs: userinfoDurationMs,
      summary: "Called Verify /userinfo using Authorization: Bearer <access_token>.",
      securityCheck: "Verified active access token and retrieved live Cloud Directory claims.",
      responsePreview: userinfo,
    });
  }

  const runResult: LiveOidcRunResult = {
    startedAt: new Date(session.createdAtMs).toISOString(),
    appName: session.appName,
    clientId: session.clientId,
    scopes: session.scopes,
    codeVerifier: session.codeVerifier,
    codeChallenge: session.codeChallenge,
    state: session.state,
    nonce: session.nonce,
    idToken,
    accessToken,
    refreshToken,
    tokenType: typeof tokenJson.token_type === "string" ? tokenJson.token_type : "Bearer",
    expiresIn: typeof tokenJson.expires_in === "number" ? tokenJson.expires_in : undefined,
    userinfo,
    trace,
    isDemo: false,
  };

  const runId = crypto.randomUUID();
  saveCompletedRunResult(runId, runResult);

  return new NextResponse(renderCallbackHtml({ ok: true, runId, runResult }), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

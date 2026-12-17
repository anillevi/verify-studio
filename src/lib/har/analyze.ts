/** Turn a HAR into hops, a sequence trace, and diagnostics. */
import type { ProtocolTraceStep, XRayDiagnostic } from "@/lib/types";
import type { HarAuthHop, HarAutopsyReport, HarDocument, HarExtractedScenario } from "@/lib/har/types";
import { VERIFY_DOMAIN_LABELS } from "@/lib/har/types";
import {
  SENSITIVE_HEADER_RE,
  SENSITIVE_PARAM_RE,
  extractCorrelationId,
  extractVerifyErrorFields,
  getHeaderMap,
  inferDomainAndCategory,
  inferMissingEntitlementHint,
  isPollingPendingHop,
  isVerifyHost,
  isVerifyRelevantEntry,
  parseEntryParams,
} from "@/lib/har/classify";

export function analyzeHarDocument(
  har: HarDocument,
  filename: string,
  activeTenantUrl?: string
): HarAutopsyReport {
  const entries = Array.isArray(har?.log?.entries) ? har.log.entries : [];
  let activeTenantHost: string | undefined;
  if (activeTenantUrl) {
    try {
      activeTenantHost = new URL(activeTenantUrl).host;
    } catch {}
  }

  const relevantEntries = entries.filter((e) => isVerifyRelevantEntry(e, activeTenantHost));
  const filteredNoiseCount = Math.max(0, entries.length - relevantEntries.length);

  const scenario: HarExtractedScenario = {
    protocol: "unknown",
    domainsObserved: [],
    scopes: [],
    hasPkce: false,
    entitlementDenied: false,
    correlationIds: [],
    collapsedPollsCount: 0,
  };

  let corsFailureFound = false;
  let sameSiteWarningHost: string | undefined;
  let startHost: string | undefined;
  let callbackHost: string | undefined;
  let tokenReturnedOpaque = false;

  const rawHops: HarAuthHop[] = relevantEntries.map((entry, idx) => {
    const parsedUrl = new URL(entry.request.url);
    const host = parsedUrl.host;
    const path = parsedUrl.pathname;
    const reqHeaders = getHeaderMap(entry.request.headers);
    const respHeaders = getHeaderMap(entry.response?.headers);
    const params = parseEntryParams(entry);
    const responseText = entry.response?.content?.text ?? "";
    const redirectLocation = entry.response?.redirectURL || respHeaders["location"] || undefined;
    const durationMs = Math.round(entry.time ?? 0);

    const info = inferDomainAndCategory(
      entry,
      host,
      path,
      params,
      respHeaders,
      responseText,
      activeTenantHost
    );

    if (!scenario.domainsObserved.includes(info.domain)) {
      scenario.domainsObserved.push(info.domain);
    }

    if (isVerifyHost(host, activeTenantHost) && !scenario.verifyHost) {
      scenario.verifyHost = host;
    } else if (!isVerifyHost(host, activeTenantHost) && !scenario.appHost) {
      scenario.appHost = host;
    }

    if (info.category === "cors-failure") corsFailureFound = true;

    const setCookie = respHeaders["set-cookie"] ?? "";
    if (
      setCookie &&
      !/samesite=none/i.test(setCookie) &&
      (info.category === "oidc-authorize" || info.category === "oidc-callback")
    ) {
      sameSiteWarningHost = host;
    }

    if (info.category === "oidc-authorize" && reqHeaders["referer"]) {
      try {
        startHost = new URL(reqHeaders["referer"]).host;
      } catch {}
    }
    if (info.category === "oidc-callback") {
      callbackHost = host;
    }

    let capturedToken: HarAuthHop["capturedToken"];

    if (info.category === "oidc-authorize") {
      scenario.protocol = "oidc";
      if (params.client_id) scenario.clientId = params.client_id;
      if (params.redirect_uri) scenario.redirectUri = params.redirect_uri;
      if (params.response_type) scenario.responseType = params.response_type;
      if (params.scope) {
        scenario.scopes = params.scope.trim().split(/\s+/).filter(Boolean);
      }
      if (params.code_challenge) {
        scenario.hasPkce = true;
        scenario.codeChallengeMethod = params.code_challenge_method || "plain";
      }
      if (params.state) scenario.stateSent = params.state;
      if (params.nonce) scenario.nonce = params.nonce;

      if (redirectLocation) {
        try {
          const redir = new URL(redirectLocation);
          const err = redir.searchParams.get("error");
          const desc = redir.searchParams.get("error_description");
          if (err) {
            scenario.errorCode = err;
            scenario.errorDescription = desc || err;
          }
        } catch {}
      }
    }

    if (info.category === "oidc-callback") {
      if (scenario.protocol === "unknown") scenario.protocol = "oidc";
      if (params.state) scenario.stateReturned = params.state;
      if (params.error) {
        scenario.errorCode = params.error;
        scenario.errorDescription = params.error_description || params.error;
      }
    }

    if (info.category === "oidc-token" && responseText) {
      scenario.protocol = "oidc";
      try {
        const tokenJson = JSON.parse(responseText) as Record<string, unknown>;
        if (typeof tokenJson.error === "string") {
          scenario.errorCode = tokenJson.error;
          scenario.errorDescription =
            typeof tokenJson.error_description === "string"
              ? tokenJson.error_description
              : tokenJson.error;
        }
        if (typeof tokenJson.id_token === "string") {
          scenario.capturedIdToken = tokenJson.id_token;
          capturedToken = { kind: "id_token", raw: tokenJson.id_token };
        }
        if (typeof tokenJson.access_token === "string") {
          scenario.capturedAccessToken = tokenJson.access_token;
          if (!capturedToken) {
            capturedToken = { kind: "access_token", raw: tokenJson.access_token };
          }
          if (tokenJson.access_token.split(".").length !== 3) {
            tokenReturnedOpaque = true;
          }
        }
      } catch {}
    }

    if (info.category === "saml-request") {
      scenario.protocol = "saml";
      if (params.SAMLRequest) {
        scenario.capturedSamlRequest = params.SAMLRequest;
        capturedToken = { kind: "saml_request", raw: params.SAMLRequest };
      }
      if (params.RelayState) scenario.samlRelayState = params.RelayState;
    }

    if (info.category === "saml-acs") {
      scenario.protocol = "saml";
      scenario.samlAcsUrl = `${parsedUrl.origin}${parsedUrl.pathname}`;
      if (params.SAMLResponse) {
        scenario.capturedSamlResponse = params.SAMLResponse;
        capturedToken = { kind: "saml_response", raw: params.SAMLResponse };
      }
      if (params.RelayState) scenario.samlRelayState = params.RelayState;
    }

    const extractedErr = extractVerifyErrorFields(responseText);
    if (/only entitled users can single sign-on/i.test(responseText)) {
      scenario.entitlementDenied = true;
      scenario.errorCode = "CSIAQ0185E / ENTITLEMENT_DENIED";
      scenario.errorDescription =
        "Only entitled users can single sign-on to the application.";
    } else if (!scenario.errorCode && (extractedErr.messageId || extractedErr.messageDescription)) {
      scenario.errorCode = extractedErr.messageId;
      scenario.errorDescription = extractedErr.messageDescription;
    }

    const correlationId = extractCorrelationId(reqHeaders, respHeaders, responseText);
    const retryAfter = respHeaders["retry-after"];

    const safeReqHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(reqHeaders)) {
      safeReqHeaders[k] = SENSITIVE_HEADER_RE.test(k) ? `[present · ${v.length} chars]` : v;
    }
    const safeRespHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(respHeaders)) {
      safeRespHeaders[k] = SENSITIVE_HEADER_RE.test(k) ? `[present · ${v.length} chars]` : v;
    }

    const rawBody = entry.request.postData?.text;
    const redactedBody = rawBody
      ? rawBody
          .replace(/"(password|client_secret|clientSecret|otp|totp|pin)"\s*:\s*"[^"]+"/gi, '"$1": "[REDACTED]"')
          .replace(/(password|client_secret|code_verifier|otp)=([^&\s]+)/gi, "$1=[REDACTED]")
          .slice(0, 1200)
      : undefined;

    return {
      id: `har-hop-${idx + 1}`,
      index: idx + 1,
      startedDateTime: entry.startedDateTime ?? new Date().toISOString(),
      durationMs,
      method: (entry.request.method ?? "GET").toUpperCase(),
      url: entry.request.url,
      host,
      path,
      status: entry.response?.status ?? 0,
      statusText: entry.response?.statusText ?? "",
      domain: info.domain,
      category: info.category,
      from: info.from,
      to: info.to,
      channel: info.channel,
      label: info.label,
      isError: info.isError,
      isSlow: durationMs >= 2000,
      correlationId,
      verifyMessageId: extractedErr.messageId,
      verifyMessageDescription: extractedErr.messageDescription,
      retryAfter,
      redirectLocation,
      params,
      requestHeaders: safeReqHeaders,
      responseHeaders: safeRespHeaders,
      requestBodyPreview: redactedBody,
      responsePreview: responseText ? responseText.slice(0, 1200) : undefined,
      capturedToken,
    };
  });

  // Collapse repetitive MFA/QR PENDING polling loops into single summary hops
  const hops: HarAuthHop[] = [];
  for (const hop of rawHops) {
    const prev = hops[hops.length - 1];
    if (
      prev &&
      isPollingPendingHop(prev) &&
      isPollingPendingHop(hop) &&
      prev.host === hop.host &&
      prev.path === hop.path
    ) {
      prev.pollCount = (prev.pollCount ?? 1) + 1;
      prev.durationMs += hop.durationMs;
      prev.label = `${prev.label.replace(/\s*\(\d+× polled\)$/, "")} (${prev.pollCount}× polled)`;
      scenario.collapsedPollsCount += 1;
    } else {
      hops.push(hop);
    }
  }

  // Re-index after collapsing and collect correlation IDs
  hops.forEach((h, i) => {
    h.index = i + 1;
    h.id = `har-hop-${i + 1}`;
    if (h.correlationId) {
      scenario.correlationIds.push({
        hopIndex: h.index,
        id: h.correlationId,
        endpoint: `${h.method} ${h.path}`,
        status: h.status,
      });
    }
  });

  if (scenario.protocol === "unknown" && hops.length > 0) {
    scenario.protocol = "rest-api";
  }

  // Sequence Diagram steps
  const traceSteps: ProtocolTraceStep[] = hops.map((hop, idx) => ({
    id: hop.id,
    stepNumber: idx + 1,
    title: hop.label,
    from: hop.from,
    to: hop.to,
    channel: hop.channel,
    method: hop.method,
    url: hop.url,
    status: hop.status,
    durationMs: hop.durationMs,
    summary: hop.isError
      ? `Failed at HTTP ${hop.status} ${hop.verifyMessageId ? `(${hop.verifyMessageId}) ` : ""}on ${hop.host}${hop.path}.`
      : hop.pollCount
        ? `Collapsed ${hop.pollCount} consecutive pending polls to ${hop.path} (${hop.durationMs} ms cumulative).`
        : `HTTP ${hop.status} on ${hop.host}${hop.path}${hop.redirectLocation ? ` → ${hop.redirectLocation.slice(0, 75)}` : ""}.`,
    securityCheck: hop.isError
      ? hop.verifyMessageDescription || "Failure captured at this hop. Inspect findings and correlation ID below."
      : hop.correlationId
        ? `Correlation ID: ${hop.correlationId}`
        : `Verify ${VERIFY_DOMAIN_LABELS[hop.domain]} API call.`,
    params: Object.fromEntries(
      Object.entries(hop.params).map(([k, v]) => [
        k,
        SENSITIVE_PARAM_RE.test(k) ? `${v.slice(0, 20)}… (${v.length} chars)` : v,
      ])
    ),
  }));

  // Universal + Domain-Specific Verify SaaS Diagnostics Engine
  const diagnostics: XRayDiagnostic[] = [];

  if (hops.length === 0) {
    diagnostics.push({
      id: "har-no-verify-hops",
      severity: "warning",
      title: "No IBM Verify requests detected",
      explanation: `Parsed ${entries.length} browser requests, but none matched IBM Verify hosts or auth/API paths.`,
      whyItMatters:
        "If 'Preserve log' was unchecked in DevTools, redirects across Verify are wiped before exporting.",
      fix: "Ask the customer to enable 'Preserve log' in DevTools Network tab, reproduce the issue, then export the HAR.",
    });
  }

  // --- Universal Verify Platform Checks (429 Rate Limit, 403 Permissions, 401 Auth, 409 SCIM, Slow API, MFA Failures) ---
  const rateLimitedHops = hops.filter((h) => h.status === 429);
  if (rateLimitedHops.length > 0) {
    const first = rateLimitedHops[0];
    diagnostics.push({
      id: "har-rate-limit-429",
      severity: "error",
      title: `IBM Verify rate limit hit (HTTP 429 on ${rateLimitedHops.length} request${rateLimitedHops.length > 1 ? "s" : ""})`,
      explanation: `${first.method} ${first.path} returned 429 Too Many Requests${first.retryAfter ? ` (Retry-After: ${first.retryAfter}s)` : ""}.`,
      whyItMatters:
        "Verify enforces tenant API rate limits to protect service stability; burst loops or uncached tokens quickly exhaust quotas.",
      fix: "Respect the Retry-After header with exponential backoff and cache client_credentials tokens until 60s before expiry.",
    });
  }

  const forbiddenHops = hops.filter(
    (h) => h.status === 403 && h.category !== "verify-error" && !scenario.entitlementDenied
  );
  for (const fh of forbiddenHops.slice(0, 3)) {
    const missingEnt = inferMissingEntitlementHint(fh.path, fh.method);
    diagnostics.push({
      id: `har-403-${fh.index}`,
      severity: "error",
      title: `Forbidden (HTTP 403) on ${fh.method} ${fh.path}`,
      explanation:
        fh.verifyMessageDescription ||
        `${fh.verifyMessageId ? `[${fh.verifyMessageId}] ` : ""}Caller lacks required Verify permission for this endpoint.`,
      whyItMatters:
        "IBM Verify enforces granular API Client and admin entitlements per REST resource.",
      fix: `Grant the "${missingEnt}" entitlement to the calling API Client or admin role in Security -> API Access.`,
    });
  }

  const unauthorizedHops = hops.filter((h) => h.status === 401);
  if (unauthorizedHops.length > 0) {
    const u = unauthorizedHops[0];
    diagnostics.push({
      id: "har-401-unauth",
      severity: "error",
      title: `Unauthorized (HTTP 401) on ${u.method} ${u.path}`,
      explanation:
        u.verifyMessageDescription || "Bearer access token or Verify session was expired, revoked, or missing.",
      whyItMatters:
        "Expired OAuth tokens or dropped session cookies cause Verify REST APIs to immediately reject requests with 401.",
      fix: "Verify the client refreshes access tokens before expiry and sends Authorization: Bearer <token>.",
    });
  }

  const conflictHops = hops.filter((h) => h.status === 409);
  for (const ch of conflictHops.slice(0, 2)) {
    diagnostics.push({
      id: `har-409-${ch.index}`,
      severity: "warning",
      title: `Resource conflict (HTTP 409) on ${ch.method} ${ch.path}`,
      explanation:
        ch.verifyMessageDescription || "Target Cloud Directory user, group, or resource already exists.",
      whyItMatters:
        "SCIM POST requests fail with 409 when userName or unique schema attributes collide with an existing record.",
      fix: "Query with a SCIM filter first (GET /v2.0/Users?filter=...) and issue PUT/PATCH instead of POST if the record exists.",
    });
  }

  const mfaFailedHops = hops.filter((h) => h.domain === "mfa" && h.isError);
  for (const mh of mfaFailedHops.slice(0, 2)) {
    diagnostics.push({
      id: `har-mfa-fail-${mh.index}`,
      severity: "error",
      title: `MFA / Factor failure on ${mh.path}${mh.verifyMessageId ? ` (${mh.verifyMessageId})` : ""}`,
      explanation:
        mh.verifyMessageDescription ||
        `Factor verification returned HTTP ${mh.status} or terminal failure state.`,
      whyItMatters:
        "MFA timeouts, wrong OTPs, or unapproved push/FIDO2 challenges abort the Verify authentication policy.",
      fix: "Check the user's enrolled authenticators, device clock sync (TOTP), push notification delivery, or correlation ID in Verify Reports.",
    });
  }

  if (scenario.collapsedPollsCount > 0) {
    diagnostics.push({
      id: "har-polls-collapsed",
      severity: "info",
      title: `Collapsed ${scenario.collapsedPollsCount} repetitive MFA / QR polling requests`,
      explanation:
        "Consecutive PENDING verification polls were merged into a single timeline row so you can focus on state transitions.",
      whyItMatters:
        "MFA push and QR login flows poll Verify every 1–3 seconds; long poll runs usually mean the user didn't see or approve the notification on their phone.",
    });
  }

  const slowHops = hops.filter((h) => h.isSlow && !h.pollCount);
  if (slowHops.length > 0) {
    const slowest = [...slowHops].sort((a, b) => b.durationMs - a.durationMs)[0];
    diagnostics.push({
      id: "har-slow-verify-api",
      severity: "warning",
      title: `Slow Verify API response detected (${slowest.durationMs} ms)`,
      explanation: `${slowest.method} ${slowest.path} took ${slowest.durationMs} ms${slowest.correlationId ? ` (Correlation ID: ${slowest.correlationId})` : ""}.`,
      whyItMatters:
        "Latency spikes over 2 seconds on Verify endpoints can trigger upstream gateway timeouts or user retries.",
      fix: "Include the Correlation ID from the incident brief if escalating latency to IBM Support.",
    });
  }

  // --- OIDC / SAML Specific Checks ---
  if (scenario.entitlementDenied) {
    diagnostics.push({
      id: "har-entitlement-denied",
      severity: "error",
      title: "User not entitled to this IBM Verify application",
      explanation:
        "Verify authenticated the user, then blocked SSO with 'Only entitled users can single sign-on to the application.'",
      whyItMatters:
        "New Verify SaaS apps restrict access until users or groups are explicitly entitled.",
      fix: "In Verify Admin Console (Application -> Entitlements), grant 'Automatic access for all users and groups' or assign the customer's user/group.",
    });
  }

  if (
    scenario.errorCode &&
    /redirect_uri/i.test(`${scenario.errorCode} ${scenario.errorDescription ?? ""}`)
  ) {
    diagnostics.push({
      id: "har-redirect-mismatch",
      severity: "error",
      title: "Redirect URI mismatch (invalid_redirect_uri)",
      explanation: `Verify rejected redirect_uri="${scenario.redirectUri ?? "unknown"}" (${scenario.errorDescription || scenario.errorCode}).`,
      whyItMatters:
        "OIDC mandates byte-for-byte Redirect URI matching. A trailing slash, http vs https difference, or localhost vs 127.0.0.1 causes immediate rejection.",
      fix: "Add the exact redirect_uri string above to the app's Redirect URIs in IBM Verify, or fix the app's callback URL.",
    });
  } else if (
    scenario.errorCode &&
    !scenario.entitlementDenied &&
    !diagnostics.some((d) => d.severity === "error")
  ) {
    diagnostics.push({
      id: "har-verify-error",
      severity: "error",
      title: `Verify returned error: ${scenario.errorCode}`,
      explanation: scenario.errorDescription || "An error response was captured in the HAR trace.",
      whyItMatters:
        "This is the exact error identifier returned by IBM Verify SaaS during the customer's session.",
      fix: "Inspect the highlighted red hop and attach its Correlation ID if escalating.",
    });
  }

  if (scenario.protocol === "oidc" && !scenario.hasPkce) {
    diagnostics.push({
      id: "har-missing-pkce",
      severity: "warning",
      title: "PKCE code_challenge missing from /authorize",
      explanation:
        "The captured /authorize request did not include a code_challenge parameter.",
      whyItMatters:
        "If the Verify application has 'Require PKCE' enabled (required for public SPAs), Verify rejects the authorization request or token exchange.",
      fix: "Enable PKCE (S256) in the customer's OIDC client library, or verify the app's requirePkceVerification setting.",
    });
  } else if (scenario.hasPkce && scenario.codeChallengeMethod?.toLowerCase() === "plain") {
    diagnostics.push({
      id: "har-pkce-plain",
      severity: "warning",
      title: "Weak PKCE method 'plain' used instead of S256",
      explanation: "The /authorize request used code_challenge_method=plain.",
      whyItMatters:
        "Plain PKCE exposes the raw verifier in browser URLs; IBM Verify recommends SHA-256 (S256).",
      fix: "Switch the client's PKCE configuration to code_challenge_method=S256.",
    });
  }

  if (
    scenario.protocol === "oidc" &&
    scenario.scopes.length > 0 &&
    !scenario.scopes.includes("openid")
  ) {
    diagnostics.push({
      id: "har-missing-openid",
      severity: "warning",
      title: "Missing 'openid' scope on /authorize",
      explanation: `Requested scopes were [${scenario.scopes.join(", ")}] without 'openid'.`,
      whyItMatters:
        "Without 'openid', Verify treats the flow as pure OAuth 2.0 and will not issue an id_token.",
      fix: "Include 'openid' in the client's scope parameter (e.g., 'openid profile email').",
    });
  }

  if (
    scenario.stateSent &&
    scenario.stateReturned &&
    scenario.stateSent !== scenario.stateReturned
  ) {
    diagnostics.push({
      id: "har-state-mismatch",
      severity: "error",
      title: "OIDC state mismatch between /authorize and callback",
      explanation: `Sent state="${scenario.stateSent.slice(0, 16)}…" but callback received "${scenario.stateReturned.slice(0, 16)}…".`,
      whyItMatters:
        "State mismatch triggers CSRF protection failures in OIDC SDKs, commonly caused by multiple login tabs or cookie loss.",
      fix: "Check whether the user started login on a different host/subdomain than the callback URL.",
    });
  }

  if (startHost && callbackHost && startHost !== callbackHost) {
    diagnostics.push({
      id: "har-host-drift",
      severity: "warning",
      title: "Hostname drift between login start and callback",
      explanation: `Login began on "${startHost}" but Verify redirected back to "${callbackHost}".`,
      whyItMatters:
        "Session storage and cookies set on localhost are invisible on 127.0.0.1, causing state/PKCE lookup failures.",
      fix: "Standardize both browser origin and registered redirect_uri on the exact same hostname.",
    });
  }

  if (corsFailureFound) {
    diagnostics.push({
      id: "har-cors-failure",
      severity: "error",
      title: "CORS preflight failure captured",
      explanation: "An HTTP OPTIONS preflight request failed during the trace.",
      whyItMatters:
        "Browser SPAs cannot call back-channel-only Verify APIs directly without CORS headers.",
      fix: "Proxy confidential/admin Verify calls through a backend route rather than calling them directly from browser JS.",
    });
  }

  if (tokenReturnedOpaque) {
    diagnostics.push({
      id: "har-opaque-token",
      severity: "info",
      title: "Verify returned an opaque access token (not a JWT)",
      explanation: "The captured /token response contains a non-JWT opaque access_token.",
      whyItMatters:
        "Verify issues opaque access tokens by default; downstream APIs expecting a JWT will fail to decode it.",
      fix: "Set Access Token Type to JWT in Verify or validate opaque tokens via /introspect.",
    });
  }

  if (sameSiteWarningHost && diagnostics.some((d) => d.severity === "error")) {
    diagnostics.push({
      id: "har-samesite-cookie",
      severity: "info",
      title: "Cross-site cookie SameSite check",
      explanation: `Set-Cookie header on ${sameSiteWarningHost} did not explicitly include SameSite=None; Secure.`,
      whyItMatters:
        "Modern browsers drop non-SameSite=None cookies on cross-site POST callbacks.",
      fix: "Set SameSite=Lax (GET redirects) or SameSite=None; Secure (POST callbacks).",
    });
  }

  if (hops.length > 0 && !diagnostics.some((d) => d.severity === "error")) {
    diagnostics.push({
      id: "har-spine-clean",
      severity: "pass",
      title: `Captured ${hops.length} Verify API hops with no HTTP errors`,
      explanation:
        scenario.capturedIdToken || scenario.capturedSamlResponse
          ? "Extracted live auth artifacts ready for cryptographic inspection in Token X-Ray."
          : "No HTTP 4xx/5xx error was detected in the filtered Verify timeline.",
      whyItMatters:
        "If the customer still hit an app-side issue, inspect individual hop responses or diff against live app config.",
    });
  }

  return {
    filename,
    totalEntries: entries.length,
    filteredNoiseCount,
    hops,
    traceSteps,
    scenario,
    diagnostics,
  };
}

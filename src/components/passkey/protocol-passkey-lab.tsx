"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Copy,
  Fingerprint,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ProtocolCapabilitiesPayload } from "@/app/api/verify/protocol-lab/capabilities/route";
import { cn } from "@/lib/utils";

interface DpopResult {
  dpopProof: string;
  alg: string;
  jkt: string;
  publicJwk: Record<string, unknown>;
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  verified: boolean;
}

interface DecodedAuthData {
  ok: boolean;
  error?: string;
  byteLength?: number;
  rpIdHashHex?: string;
  flagsByteHex?: string;
  flags?: {
    up: boolean;
    uv: boolean;
    be: boolean;
    bs: boolean;
    at: boolean;
    ed: boolean;
  };
  signCount?: number;
}

// Realistic 37-byte WebAuthn authenticatorData sample (SHA-256 rpIdHash + flags 0x1d (UP+UV+BE+BS) + signCount 4)
const SAMPLE_AUTHDATA_B64URL =
  "SZYN5YgOjGh0NBcPZHZgW4_krrmihjLHmVzzuoMdl2MdAAAABA";

function decodeAuthenticatorData(input: string): DecodedAuthData {
  const cleaned = input.trim();
  if (!cleaned) return { ok: false, error: "Paste base64url or hex authenticatorData." };

  let bytes: Uint8Array;
  try {
    if (/^[0-9a-fA-F]+$/.test(cleaned) && cleaned.length % 2 === 0 && cleaned.length >= 74) {
      bytes = new Uint8Array(cleaned.length / 2);
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
      }
    } else {
      const b64 = cleaned.replace(/-/g, "+").replace(/_/g, "/");
      const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
      const bin = atob(b64 + pad);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    }
  } catch {
    return { ok: false, error: "Could not decode input as base64url or hex." };
  }

  if (bytes.length < 37) {
    return {
      ok: false,
      error: `authenticatorData must be at least 37 bytes (got ${bytes.length}).`,
    };
  }

  const rpIdHashHex = Array.from(bytes.slice(0, 32))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const flagsByte = bytes[32];
  const signCount =
    ((bytes[33] << 24) >>> 0) + (bytes[34] << 16) + (bytes[35] << 8) + bytes[36];

  return {
    ok: true,
    byteLength: bytes.length,
    rpIdHashHex,
    flagsByteHex: `0x${flagsByte.toString(16).padStart(2, "0")}`,
    flags: {
      up: Boolean(flagsByte & 0x01),
      uv: Boolean(flagsByte & 0x04),
      be: Boolean(flagsByte & 0x08),
      bs: Boolean(flagsByte & 0x10),
      at: Boolean(flagsByte & 0x40),
      ed: Boolean(flagsByte & 0x80),
    },
    signCount,
  };
}

function randomBase64Url(byteLen = 32): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  let bin = "";
  arr.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function computeS256Challenge(verifier: string): Promise<string> {
  const enc = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", enc);
  const bytes = new Uint8Array(digest);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function ProtocolPasskeyLab() {
  const { activeTenant, tenantsLoading, demoMode, experienceMode } = useStudio();

  const [caps, setCaps] = useState<ProtocolCapabilitiesPayload | null>(null);
  const [loadingCaps, setLoadingCaps] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // DPoP State
  const [dpopHtm, setDpopHtm] = useState("POST");
  const [dpopHtu, setDpopHtu] = useState("https://demo.verify.ibm.com/oidc/endpoint/default/token");
  const [dpopAlg, setDpopAlg] = useState<"ES256" | "RS256">("ES256");
  const [dpopAccessToken, setDpopAccessToken] = useState("");
  const [dpopNonce, setDpopNonce] = useState("");
  const [dpopLoading, setDpopLoading] = useState(false);
  const [dpopResult, setDpopResult] = useState<DpopResult | null>(null);

  // PAR State
  const [parClientId, setParClientId] = useState("your-verify-oidc-client-id");
  const [parRedirectUri, setParRedirectUri] = useState("https://app.example.com/auth/callback");
  const [parScopes, setParScopes] = useState("openid profile email");
  const [parVerifier, setParVerifier] = useState("");
  const [parChallenge, setParChallenge] = useState("");
  const [parState, setParState] = useState("");
  const [parNonce, setParNonce] = useState("");

  // Token Exchange (RFC 8693) State
  const [txMode, setTxMode] = useState<"delegation" | "impersonation">("delegation");
  const [txSubjectToken, setTxSubjectToken] = useState("eyJhbGciOiJSUzI1NiJ9.<user-access-token>.sig");
  const [txActorToken, setTxActorToken] = useState("eyJhbGciOiJSUzI1NiJ9.<downstream-service-token>.sig");
  const [txAudience, setTxAudience] = useState("https://billing-api.internal.example.com");
  const [txScope, setTxScope] = useState("billing:read invoices:export");

  // WebAuthn / Passkey State
  const [authDataInput, setAuthDataInput] = useState(SAMPLE_AUTHDATA_B64URL);
  const [browserWebAuthn, setBrowserWebAuthn] = useState<{
    supported: boolean;
    platformAuth: boolean | null;
    conditionalUi: boolean | null;
  }>({ supported: false, platformAuth: null, conditionalUi: null });

  const loadCapabilities = useCallback(async () => {
    setLoadingCaps(true);
    try {
      const isDemo = demoMode || !activeTenant;
      const query = isDemo
        ? "?demoMode=true"
        : `?tenantId=${encodeURIComponent(activeTenant.id)}`;
      const res = await studioFetch(`/api/verify/protocol-lab/capabilities${query}`, {
        method: "GET",
        verifyLabel: "GET /.well-known/openid-configuration + /v2.0/factors/fido2/relyingparties",
        demoMode: isDemo,
        tenantLabel: isDemo ? "Demo Tenant" : activeTenant.label,
      });
      const json = (await res.json()) as { capabilities?: ProtocolCapabilitiesPayload };
      if (res.ok && json.capabilities) {
        setCaps(json.capabilities);
        setDpopHtu(json.capabilities.tokenEndpoint);
      }
    } finally {
      setLoadingCaps(false);
    }
  }, [activeTenant, demoMode]);

  useEffect(() => {
    if (tenantsLoading) return;
    void loadCapabilities();
  }, [tenantsLoading, loadCapabilities]);

  const regeneratePkce = useCallback(async () => {
    const v = randomBase64Url(32);
    const c = await computeS256Challenge(v);
    setParVerifier(v);
    setParChallenge(c);
    setParState(randomBase64Url(16));
    setParNonce(randomBase64Url(16));
  }, []);

  useEffect(() => {
    void regeneratePkce();
  }, [regeneratePkce]);

  useEffect(() => {
    if (typeof window === "undefined" || !("PublicKeyCredential" in window)) {
      setBrowserWebAuthn({ supported: false, platformAuth: false, conditionalUi: false });
      return;
    }
    const pkc = window.PublicKeyCredential as unknown as {
      isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean>;
      isConditionalMediationAvailable?: () => Promise<boolean>;
    };
    Promise.all([
      pkc.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false) ??
        Promise.resolve(false),
      pkc.isConditionalMediationAvailable?.().catch(() => false) ?? Promise.resolve(false),
    ]).then(([platformAuth, conditionalUi]) => {
      setBrowserWebAuthn({ supported: true, platformAuth, conditionalUi });
    });
  }, []);

  const mintDpop = async () => {
    setDpopLoading(true);
    try {
      const res = await studioFetch("/api/verify/protocol-lab/dpop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          htm: dpopHtm,
          htu: dpopHtu,
          alg: dpopAlg,
          accessToken: dpopAccessToken || undefined,
          nonce: dpopNonce || undefined,
        }),
        verifyLabel: `Mint & verify DPoP proof (${dpopAlg})`,
        demoMode: true,
        tenantLabel: caps?.tenantLabel ?? "Local Crypto",
      });
      const json = (await res.json()) as DpopResult;
      if (res.ok && json.dpopProof) {
        setDpopResult(json);
      }
    } finally {
      setDpopLoading(false);
    }
  };

  const decodedAuthData = useMemo(
    () => decodeAuthenticatorData(authDataInput),
    [authDataInput]
  );

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const parEndpoint =
    caps?.parEndpoint ?? `${caps?.issuer ?? "https://demo.verify.ibm.com/oidc/endpoint/default"}/par`;

  const parCurl = [
    `# Step 1: Back-channel Pushed Authorization Request (RFC 9126)`,
    `curl -sS -X POST "${parEndpoint}" \\`,
    `  -H "Content-Type: application/x-www-form-urlencoded" \\`,
    `  -u "${parClientId}:<client_secret>" \\`,
    `  --data-urlencode "response_type=code" \\`,
    `  --data-urlencode "client_id=${parClientId}" \\`,
    `  --data-urlencode "redirect_uri=${parRedirectUri}" \\`,
    `  --data-urlencode "scope=${parScopes}" \\`,
    `  --data-urlencode "code_challenge=${parChallenge}" \\`,
    `  --data-urlencode "code_challenge_method=S256" \\`,
    `  --data-urlencode "state=${parState}" \\`,
    `  --data-urlencode "nonce=${parNonce}"`,
    ``,
    `# Step 2: Redirect browser with tamper-proof request_uri only:`,
    `# ${caps?.authorizationEndpoint ?? "https://demo.verify.ibm.com/oidc/endpoint/default/authorize"}?client_id=${encodeURIComponent(parClientId)}&request_uri=urn:ietf:params:oauth:request_uri:6esc_11ACC5bwc014ltc14eY22c`,
  ].join("\n");

  const tokenExchangeCurl = [
    `# RFC 8693 OAuth 2.0 Token Exchange (${txMode === "delegation" ? "Delegation with actor_token" : "Impersonation"})`,
    `curl -sS -X POST "${caps?.tokenEndpoint ?? "https://demo.verify.ibm.com/oidc/endpoint/default/token"}" \\`,
    `  -H "Content-Type: application/x-www-form-urlencoded" \\`,
    `  -u "<service_client_id>:<service_client_secret>" \\`,
    `  --data-urlencode "grant_type=urn:ietf:params:oauth:grant-type:token-exchange" \\`,
    `  --data-urlencode "subject_token=${txSubjectToken}" \\`,
    `  --data-urlencode "subject_token_type=urn:ietf:params:oauth:token-type:access_token" \\`,
    ...(txMode === "delegation"
      ? [
          `  --data-urlencode "actor_token=${txActorToken}" \\`,
          `  --data-urlencode "actor_token_type=urn:ietf:params:oauth:token-type:access_token" \\`,
        ]
      : []),
    `  --data-urlencode "audience=${txAudience}" \\`,
    `  --data-urlencode "scope=${txScope}" \\`,
    `  --data-urlencode "requested_token_type=urn:ietf:params:oauth:token-type:jwt"`,
  ].join("\n");

  const dpopCurl = dpopResult
    ? [
        `curl -sS -X ${dpopHtm} "${dpopHtu}" \\`,
        `  -H "DPoP: ${dpopResult.dpopProof}" \\`,
        ...(dpopAccessToken
          ? [`  -H "Authorization: DPoP ${dpopAccessToken.trim()}" \\`]
          : [
              `  -H "Content-Type: application/x-www-form-urlencoded" \\`,
              `  --data-urlencode "grant_type=authorization_code" \\`,
              `  --data-urlencode "code=<auth_code>"`,
            ]),
      ].join("\n")
    : "";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Fingerprint className="h-4 w-4" />
            <span>Auth &amp; modern protocols · OAuth 2.1 + FIDO2</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            OAuth 2.1 Modern Protocol &amp; Passkey Lab
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Probe live tenant OAuth 2.1 &amp; FIDO2 readiness, mint verified DPoP (RFC 9449) proofs,
            construct PAR (RFC 9126) &amp; Token Exchange (RFC 8693) flows, and inspect WebAuthn
            Passkey authenticatorData flags.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadCapabilities()}
          disabled={loadingCaps}
        >
          {loadingCaps ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Refresh capabilities
        </Button>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">Next-generation OAuth 2.1 &amp; phishing-resistant auth</p>
            <p>
              <strong>DPoP</strong> binds tokens to a client-held asymmetric key so stolen bearer
              tokens cannot be replayed. <strong>PAR</strong> moves authorization parameters off the
              browser URL bar to a back-channel POST. <strong>RFC 8693</strong> safely delegates user
              identity across microservices, and <strong>Passkeys (FIDO2)</strong> eliminate
              phishable passwords and SMS OTPs.
            </p>
          </div>
        </div>
      ) : null}

      {/* Live Tenant Protocol Readiness Matrix */}
      {caps ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Live Tenant Protocol Readiness — {caps.tenantLabel}
            </CardTitle>
            <CardDescription className="font-mono text-xs truncate">
              Issuer: {caps.issuer}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              {
                name: "PKCE (S256)",
                ready: caps.pkceMethods.includes("S256"),
                detail: caps.pkceMethods.join(", "),
              },
              {
                name: "PAR (RFC 9126)",
                ready: caps.supportsPar,
                detail: caps.supportsPar ? "Endpoint advertised" : "Not in discovery",
              },
              {
                name: "DPoP (RFC 9449)",
                ready: caps.supportsDpop,
                detail: caps.supportsDpop ? caps.dpopAlgs.join(", ") : "Not advertised",
              },
              {
                name: "Token Exchange",
                ready: caps.supportsTokenExchange,
                detail: caps.supportsTokenExchange ? "RFC 8693 enabled" : "Check app grants",
              },
              {
                name: "FIDO2 / Passkeys",
                ready: caps.fido2Accessible,
                detail: caps.fido2Accessible
                  ? `${caps.fido2RelyingParties.length} relying party(s)`
                  : "Scope needed",
              },
            ].map((item) => (
              <div
                key={item.name}
                className="rounded-lg border border-border bg-surface-sunken px-3 py-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{item.name}</span>
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full shrink-0",
                      item.ready ? "bg-emerald-500" : "bg-amber-500"
                    )}
                  />
                </div>
                <div className="text-[11px] font-mono text-muted-foreground truncate">
                  {item.detail}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Protocol Labs */}
      <Tabs defaultValue="dpop" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="dpop" className="gap-1.5">
            <KeyRound className="h-3.5 w-3.5" />
            DPoP (RFC 9449)
          </TabsTrigger>
          <TabsTrigger value="par" className="gap-1.5">
            <Send className="h-3.5 w-3.5" />
            PAR (RFC 9126)
          </TabsTrigger>
          <TabsTrigger value="exchange" className="gap-1.5">
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Token Exchange (RFC 8693)
          </TabsTrigger>
          <TabsTrigger value="passkey" className="gap-1.5">
            <Fingerprint className="h-3.5 w-3.5" />
            Passkey / FIDO2 Inspector
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: DPoP */}
        <TabsContent value="dpop" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                DPoP Proof JWT Generator &amp; Verifier (RFC 9449)
                <ConceptPopover term="dpop_proof" />
              </CardTitle>
              <CardDescription>
                Generates a fresh ephemeral asymmetric keypair (ES256 or RS256), computes its RFC
                7638 JWK Thumbprint (<code className="font-mono">jkt</code>), and signs + verifies a
                real <code className="font-mono">typ: &quot;dpop+jwt&quot;</code> proof bound to your
                Verify endpoint.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <Label>HTTP method (htm)</Label>
                  <Input value={dpopHtm} onChange={(e) => setDpopHtm(e.target.value)} />
                </div>
                <div className="sm:col-span-7 space-y-1.5">
                  <Label>Target URI (htu — query stripped per RFC 9449)</Label>
                  <Input
                    value={dpopHtu}
                    onChange={(e) => setDpopHtu(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="sm:col-span-3 space-y-1.5">
                  <Label>Signing algorithm</Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["ES256", "RS256"] as const).map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setDpopAlg(a)}
                        className={cn(
                          "h-9 rounded-md border text-xs font-mono font-semibold cursor-pointer",
                          dpopAlg === a
                            ? "border-2 border-[var(--border-selected)] bg-[var(--surface-selected)] text-foreground"
                            : "border-border bg-card text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Access token (optional — computes SHA-256 ath claim)</Label>
                  <Input
                    value={dpopAccessToken}
                    onChange={(e) => setDpopAccessToken(e.target.value)}
                    placeholder="Paste access_token for resource-server DPoP calls..."
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Server DPoP-Nonce (optional)</Label>
                  <Input
                    value={dpopNonce}
                    onChange={(e) => setDpopNonce(e.target.value)}
                    placeholder="Value from Verify DPoP-Nonce response header"
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <Button onClick={() => void mintDpop()} disabled={dpopLoading}>
                {dpopLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Mint &amp; verify DPoP proof JWT
              </Button>

              {dpopResult ? (
                <div className="space-y-3 pt-2 border-t border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" />
                      Cryptographically verified ({dpopResult.alg}) · jkt:{" "}
                      <code className="font-mono">{dpopResult.jkt}</code>
                      <ConceptPopover term="jwk_thumbprint" />
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void copyText("dpop-jwt", dpopResult.dpopProof)}
                    >
                      {copiedKey === "dpop-jwt" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy DPoP JWT
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-muted-foreground">
                        Protected Header (embedded public JWK)
                      </div>
                      <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                        {JSON.stringify(dpopResult.header, null, 2)}
                      </pre>
                    </div>
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-muted-foreground">
                        Claims Payload (cnf.jkt binding)
                      </div>
                      <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                        {JSON.stringify(dpopResult.payload, null, 2)}
                      </pre>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-muted-foreground">
                        Ready-to-run cURL with DPoP header
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText("dpop-curl", dpopCurl)}
                        className="text-xs text-primary hover:underline cursor-pointer"
                      >
                        {copiedKey === "dpop-curl" ? "Copied" : "Copy cURL"}
                      </button>
                    </div>
                    <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                      {dpopCurl}
                    </pre>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: PAR */}
        <TabsContent value="par" className="space-y-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  Pushed Authorization Request (PAR — RFC 9126) Builder
                  <ConceptPopover term="par_request_uri" />
                </CardTitle>
                <CardDescription>
                  Push PKCE S256 &amp; OIDC authorization parameters directly over a confidential
                  back-channel POST so sensitive scopes and state never appear in browser history.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => void regeneratePkce()}>
                <RefreshCw className="h-3.5 w-3.5" />
                New PKCE / state
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label>Client ID</Label>
                  <Input
                    value={parClientId}
                    onChange={(e) => setParClientId(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Redirect URI</Label>
                  <Input
                    value={parRedirectUri}
                    onChange={(e) => setParRedirectUri(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Scopes</Label>
                  <Input
                    value={parScopes}
                    onChange={(e) => setParScopes(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                <div className="rounded-md border border-border bg-surface-sunken p-2.5 break-all">
                  <span className="font-sans font-semibold text-muted-foreground block mb-0.5">
                    PKCE code_verifier (keep secret until /token)
                  </span>
                  {parVerifier}
                </div>
                <div className="rounded-md border border-border bg-surface-sunken p-2.5 break-all">
                  <span className="font-sans font-semibold text-muted-foreground block mb-0.5">
                    PKCE code_challenge (SHA-256 S256)
                  </span>
                  {parChallenge}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">
                    IBM Verify PAR cURL &amp; Browser Redirect Flow
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void copyText("par-curl", parCurl)}
                  >
                    {copiedKey === "par-curl" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === "par-curl" ? "Copied" : "Copy cURL"}
                  </Button>
                </div>
                <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                  {parCurl}
                </pre>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: TOKEN EXCHANGE */}
        <TabsContent value="exchange" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                OAuth 2.0 Token Exchange (RFC 8693) Workbench
                <ConceptPopover term="token_exchange_act" />
              </CardTitle>
              <CardDescription>
                Design zero-trust service-to-service delegation (<code className="font-mono">act</code>{" "}
                claim chain) or impersonation exchanges against IBM Security Verify.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="inline-flex rounded-md border border-border-strong bg-background p-0.5 text-xs">
                {(["delegation", "impersonation"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTxMode(m)}
                    className={cn(
                      "px-3 py-1.5 rounded-sm font-medium cursor-pointer",
                      txMode === m
                        ? "bg-[var(--surface-selected)] border border-[var(--border-selected)] text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {m === "delegation"
                      ? "Delegation (subject + actor_token)"
                      : "Impersonation (subject_token only)"}
                  </button>
                ))}
              </div>

              <GuidedCallout
                title={
                  txMode === "delegation"
                    ? "Delegation preserves full auditability"
                    : "Impersonation hides the calling service"
                }
              >
                {txMode === "delegation"
                  ? "Sending both subject_token and actor_token tells IBM Verify to emit a nested act claim identifying the calling microservice while keeping the original human user in sub—preferred for zero-trust audit trails."
                  : "Omitting actor_token mints a downstream token that appears to come directly from the end-user (sub) without recording which service performed the exchange. Restrict impersonation to tightly scoped legacy backends."}
              </GuidedCallout>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Subject token (original user token)</Label>
                  <Input
                    value={txSubjectToken}
                    onChange={(e) => setTxSubjectToken(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                {txMode === "delegation" ? (
                  <div className="space-y-1.5">
                    <Label>Actor token (calling microservice identity)</Label>
                    <Input
                      value={txActorToken}
                      onChange={(e) => setTxActorToken(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  <Label>Target audience</Label>
                  <Input
                    value={txAudience}
                    onChange={(e) => setTxAudience(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Downscoped scopes</Label>
                  <Input
                    value={txScope}
                    onChange={(e) => setTxScope(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      Token Exchange cURL
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyText("tx-curl", tokenExchangeCurl)}
                      className="text-xs text-primary hover:underline cursor-pointer"
                    >
                      {copiedKey === "tx-curl" ? "Copied" : "Copy cURL"}
                    </button>
                  </div>
                  <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                    {tokenExchangeCurl}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-foreground block">
                    Expected Downscoped JWT Claims Preview
                  </span>
                  <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                    {JSON.stringify(
                      {
                        iss: caps?.issuer ?? "https://demo.verify.ibm.com/oidc/endpoint/default",
                        sub: "user-cloud-dir-001",
                        aud: txAudience,
                        scope: txScope,
                        ...(txMode === "delegation"
                          ? {
                              act: {
                                sub: "svc-orders-orchestrator",
                              },
                            }
                          : {}),
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: PASSKEY / FIDO2 */}
        <TabsContent value="passkey" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Live Tenant FIDO2 Relying Parties */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  Tenant FIDO2 Relying Parties
                </CardTitle>
                <CardDescription>
                  Read-only lookup via <code className="font-mono">GET /v2.0/factors/fido2/relyingparties</code>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {caps?.fido2Accessible ? (
                  caps.fido2RelyingParties.length > 0 ? (
                    caps.fido2RelyingParties.map((rp) => (
                      <div
                        key={rp.id}
                        className="rounded-md border border-border bg-surface-sunken p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{rp.name}</span>
                          <span className="font-mono text-primary">{rp.rpId}</span>
                        </div>
                        {rp.origins.length > 0 ? (
                          <div className="font-mono text-muted-foreground break-all">
                            Origins: {rp.origins.join(", ")}
                          </div>
                        ) : null}
                        <div className="text-muted-foreground">
                          Attestation: <code className="font-mono">{rp.attestation ?? "default"}</code>
                          {rp.allowBackupEligible !== undefined
                            ? ` · Synced passkeys: ${rp.allowBackupEligible ? "Allowed" : "Hardware-bound only"}`
                            : ""}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Endpoint reachable, 0 custom FIDO2 relying parties configured yet.
                    </p>
                  )
                ) : (
                  <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                    {caps?.fido2Warning ||
                      "Grant Read authenticators / FIDO2 config on your API client to inspect live relying parties."}
                  </div>
                )}

                <div className="pt-2 border-t border-border space-y-1.5 text-xs">
                  <div className="font-semibold text-foreground">
                    Local Browser WebAuthn Capabilities
                  </div>
                  <div className="grid grid-cols-3 gap-2 font-mono">
                    <div className="rounded bg-surface-sunken border border-border p-2">
                      <div className="text-[11px] text-muted-foreground font-sans">WebAuthn API</div>
                      <div className={browserWebAuthn.supported ? "text-emerald-500" : "text-amber-500"}>
                        {browserWebAuthn.supported ? "Supported" : "Unavailable"}
                      </div>
                    </div>
                    <div className="rounded bg-surface-sunken border border-border p-2">
                      <div className="text-[11px] text-muted-foreground font-sans">Platform UV</div>
                      <div className={browserWebAuthn.platformAuth ? "text-emerald-500" : "text-muted-foreground"}>
                        {browserWebAuthn.platformAuth === null
                          ? "..."
                          : browserWebAuthn.platformAuth
                            ? "Available"
                            : "Not detected"}
                      </div>
                    </div>
                    <div className="rounded bg-surface-sunken border border-border p-2">
                      <div className="text-[11px] text-muted-foreground font-sans">Passkey Autofill</div>
                      <div className={browserWebAuthn.conditionalUi ? "text-emerald-500" : "text-muted-foreground"}>
                        {browserWebAuthn.conditionalUi === null
                          ? "..."
                          : browserWebAuthn.conditionalUi
                            ? "Ready"
                            : "No"}
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* WebAuthn authenticatorData Binary Decoder */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <span>
                    WebAuthn <code className="font-mono text-sm">authenticatorData</code> Flags Decoder
                  </span>
                  <ConceptPopover term="webauthn_authdata_flags" />
                </CardTitle>
                <CardDescription>
                  Decode base64url or hex FIDO2 assertion bytes to verify User Verification (UV),
                  Backup Eligibility (synced passkeys BE/BS), signCount, and rpIdHash.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <Label>authenticatorData (base64url or hex)</Label>
                  <Input
                    value={authDataInput}
                    onChange={(e) => setAuthDataInput(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>

                {decodedAuthData.ok && decodedAuthData.flags ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {[
                        { k: "UP", name: "User Present", on: decodedAuthData.flags.up },
                        { k: "UV", name: "User Verified", on: decodedAuthData.flags.uv },
                        { k: "BE", name: "Backup Eligible", on: decodedAuthData.flags.be },
                        { k: "BS", name: "Backed Up (Synced)", on: decodedAuthData.flags.bs },
                        { k: "AT", name: "Attested Cred", on: decodedAuthData.flags.at },
                        { k: "ED", name: "Extensions", on: decodedAuthData.flags.ed },
                      ].map((fl) => (
                        <div
                          key={fl.k}
                          className={cn(
                            "rounded-md border px-2.5 py-2",
                            fl.on
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : "border-border bg-surface-sunken text-muted-foreground"
                          )}
                        >
                          <div className="font-mono font-bold">
                            {fl.k}: {fl.on ? "1" : "0"}
                          </div>
                          <div className="text-[11px]">{fl.name}</div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono space-y-1">
                      <div>
                        <span className="text-muted-foreground">flags byte:</span>{" "}
                        {decodedAuthData.flagsByteHex} ({decodedAuthData.byteLength} bytes)
                      </div>
                      <div>
                        <span className="text-muted-foreground">signCount:</span>{" "}
                        {decodedAuthData.signCount}
                      </div>
                      <div className="break-all">
                        <span className="text-muted-foreground">rpIdHash (SHA-256):</span>{" "}
                        {decodedAuthData.rpIdHashHex}
                      </div>
                    </div>

                    <GuidedCallout title="Live Passkey Flag Interpretation">
                      {decodedAuthData.flags.be && decodedAuthData.flags.bs
                        ? "Synced Cloud Passkey detected (BE=1, BS=1 — e.g., iCloud Keychain or Google Password Manager)."
                        : !decodedAuthData.flags.be
                          ? "Hardware-bound credential detected (BE=0 — e.g., YubiKey or device-bound TPM key)."
                          : "Backup-eligible passkey (BE=1) not currently synced (BS=0)."}{" "}
                      {decodedAuthData.flags.uv
                        ? "User Verification (UV=1) confirms biometric or PIN verification occurred on-device."
                        : "UV=0 means only physical presence (touch) was verified—no biometric/PIN check."}
                    </GuidedCallout>
                  </div>
                ) : (
                  <div className="text-xs text-destructive">{decodedAuthData.error}</div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

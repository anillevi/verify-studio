"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FileCode2,
  HelpCircle,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Radio,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import {
  buildVerifyApplicationPayload,
  buildVerifyProvisionCurl,
  createInitialWizardState,
  generateStarterKit,
  STACK_PRESETS,
} from "@/lib/wizard-presets";
import type {
  PresetId,
  ProtocolType,
  ProvisionedAppResult,
  VerifyDirectoryAttribute,
  WizardConfigState,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, title: "Stack & Protocol", subtitle: "OIDC or SAML preset" },
  { id: 2, title: "Sign-On Config", subtitle: "Grants, URIs & lifetimes" },
  { id: 3, title: "Claims & Access", subtitle: "Attributes & entitlements" },
  { id: 4, title: "Review & Provision", subtitle: "JSON, cURL & Starter Kit" },
];

const QUICK_SCOPES = ["openid", "profile", "email", "phone", "offline_access"];

function isValidHttpUrl(val: string): boolean {
  try {
    const parsed = new URL(val);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function OnboardingWizard() {
  const router = useRouter();
  const {
    activeTenant,
    demoMode,
    safeMode,
    setSafeMode,
    experienceMode,
    handoff,
    clearHandoff,
    handoffFromProvisionedApp,
  } = useStudio();

  const [step, setStep] = useState(1);
  const [config, setConfig] = useState<WizardConfigState>(() =>
    createInitialWizardState("react-spa")
  );
  const [newRedirectUri, setNewRedirectUri] = useState("");
  const [redirectError, setRedirectError] = useState<string | null>(null);

  const [directoryAttributes, setDirectoryAttributes] = useState<VerifyDirectoryAttribute[]>([]);
  const [attributesLoading, setAttributesLoading] = useState(false);

  const [provisioning, setProvisioning] = useState(false);
  const [provisionError, setProvisionError] = useState<{
    status?: number;
    messageId?: string;
    messageDescription: string;
  } | null>(null);
  const [provisionedApp, setProvisionedApp] = useState<ProvisionedAppResult | null>(null);
  const [secretRevealed, setSecretRevealed] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const tenantUrl = activeTenant?.tenantUrl ?? "https://demo.verify.ibm.com";

  // Consume HAR-to-Wizard scenario clone handoff
  useEffect(() => {
    if (!handoff || handoff.kind !== "har-to-wizard") return;
    const base = createInitialWizardState(
      handoff.protocol === "saml" ? "custom-saml" : "custom-oidc"
    );
    setConfig({
      ...base,
      protocol: handoff.protocol,
      appName: handoff.appName,
      redirectUris:
        handoff.redirectUris && handoff.redirectUris.length > 0
          ? handoff.redirectUris
          : base.redirectUris,
      scopes:
        handoff.scopes && handoff.scopes.length > 0 ? handoff.scopes : base.scopes,
      requirePkce: handoff.requirePkce ?? base.requirePkce,
      providerId: handoff.providerId ?? base.providerId,
      acsUrl: handoff.acsUrl ?? base.acsUrl,
    });
    setProvisionedApp(null);
    setStep(2);
    clearHandoff();
  }, [handoff, clearHandoff]);

  // Fetch Cloud Directory attributes when entering Step 3 or switching tenant
  useEffect(() => {
    let cancelled = false;
    async function loadAttributes() {
      setAttributesLoading(true);
      try {
        const qs =
          demoMode || !activeTenant
            ? "demoMode=true"
            : `tenantId=${encodeURIComponent(activeTenant.id)}`;
        const res = await studioFetch(`/api/verify/attributes?${qs}`, {
          cache: "no-store",
          verifyLabel: "GET /v1.0/attributes",
          demoMode: demoMode || !activeTenant,
          safeMode,
          tenantLabel: activeTenant?.label,
        });
        const data = await res.json();
        if (!cancelled) {
          setDirectoryAttributes(data.attributes ?? data.fallbackAttributes ?? []);
        }
      } catch {
        // Keep current list
      } finally {
        if (!cancelled) setAttributesLoading(false);
      }
    }
    void loadAttributes();
    return () => {
      cancelled = true;
    };
  }, [activeTenant, demoMode, safeMode]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {}
  };

  const selectProtocol = (protocol: ProtocolType) => {
    const firstForProtocol = STACK_PRESETS.find((p) => p.protocol === protocol);
    if (firstForProtocol) {
      setConfig(createInitialWizardState(firstForProtocol.id));
    }
  };

  const selectPreset = (presetId: PresetId) => {
    setConfig((prev) => {
      const next = createInitialWizardState(presetId);
      return {
        ...next,
        companyName: prev.companyName || next.companyName,
      };
    });
  };

  const addRedirectUri = (uriOverride?: string) => {
    const candidate = (uriOverride ?? newRedirectUri).trim();
    if (!candidate) return;
    if (!isValidHttpUrl(candidate)) {
      setRedirectError("Redirect URI must be a valid http:// or https:// URL (exact match required).");
      return;
    }
    if (config.redirectUris.includes(candidate)) {
      setRedirectError("That Redirect URI is already in the list.");
      return;
    }
    setRedirectError(null);
    setConfig((prev) => ({ ...prev, redirectUris: [...prev.redirectUris, candidate] }));
    if (!uriOverride) setNewRedirectUri("");
  };

  const removeRedirectUri = (uri: string) => {
    setConfig((prev) => ({
      ...prev,
      redirectUris: prev.redirectUris.filter((u) => u !== uri),
    }));
  };

  const toggleScope = (scope: string) => {
    setConfig((prev) => {
      const exists = prev.scopes.includes(scope);
      return {
        ...prev,
        scopes: exists ? prev.scopes.filter((s) => s !== scope) : [...prev.scopes, scope],
      };
    });
  };

  const addAttributeMapping = (targetName = "", sourceAttribute = "email") => {
    setConfig((prev) => ({
      ...prev,
      attributeMappings: [
        ...prev.attributeMappings,
        {
          id: `map-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          targetName,
          sourceAttribute,
        },
      ],
    }));
  };

  const updateAttributeMapping = (
    id: string,
    field: "targetName" | "sourceAttribute",
    value: string
  ) => {
    setConfig((prev) => ({
      ...prev,
      attributeMappings: prev.attributeMappings.map((row) =>
        row.id === id ? { ...row, [field]: value } : row
      ),
    }));
  };

  const removeAttributeMapping = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      attributeMappings: prev.attributeMappings.filter((row) => row.id !== id),
    }));
  };

  const payload = useMemo(() => buildVerifyApplicationPayload(config), [config]);
  const payloadJson = useMemo(() => JSON.stringify(payload, null, 2), [payload]);
  const curlCommand = useMemo(
    () => buildVerifyProvisionCurl(tenantUrl, payload),
    [tenantUrl, payload]
  );

  const starterKit = useMemo(() => {
    const appOrPlaceholder: ProvisionedAppResult = provisionedApp ?? {
      id: "<verify-app-id>",
      name: config.appName || "Verify App",
      protocol: config.protocol,
      clientId: "<generated-verify-client-id>",
      clientSecret: config.isPublicClient ? undefined : "<generated-verify-client-secret>",
      issuer: `${tenantUrl.replace(/\/+$/, "")}${config.endpointVersion}`,
      discoveryUrl: `${tenantUrl.replace(/\/+$/, "")}${config.endpointVersion}/.well-known/openid-configuration`,
      authorizationEndpoint: `${tenantUrl.replace(/\/+$/, "")}${config.endpointVersion}/authorize`,
      tokenEndpoint: `${tenantUrl.replace(/\/+$/, "")}${config.endpointVersion}/token`,
      jwksUri: `${tenantUrl.replace(/\/+$/, "")}${config.endpointVersion}/jwks`,
      providerId: config.providerId,
      acsUrl: config.acsUrl,
      samlSsoUrl: `${tenantUrl.replace(/\/+$/, "")}/saml/sps/saml20ip/saml20/login`,
      samlMetadataUrl: `${tenantUrl.replace(/\/+$/, "")}/v1.0/saml/federations/saml20ip/metadata`,
    };
    return generateStarterKit(config, appOrPlaceholder, tenantUrl);
  }, [config, provisionedApp, tenantUrl]);

  const handleProvision = async () => {
    setProvisioning(true);
    setProvisionError(null);
    try {
      const res = await studioFetch("/api/verify/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        verifyLabel: "POST /v1.0/applications",
        mutatesTenant: true,
        demoMode: demoMode || !activeTenant,
        safeMode,
        tenantLabel: activeTenant?.label,
        body: JSON.stringify({
          tenantId: activeTenant?.id,
          demoMode: demoMode || !activeTenant,
          protocol: config.protocol,
          endpointVersion: config.endpointVersion,
          entitlementMode: config.entitlementMode,
          payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProvisionError({
          status: res.status,
          messageId: data.messageId,
          messageDescription:
            data.messageDescription || "IBM Security Verify rejected the application payload.",
        });
        return;
      }
      setProvisionedApp(data.application as ProvisionedAppResult);
      setSecretRevealed(false);
    } catch (err) {
      setProvisionError({
        messageDescription: err instanceof Error ? err.message : "Network error provisioning app",
      });
    } finally {
      setProvisioning(false);
    }
  };

  const handleSendToXRay = () => {
    if (!provisionedApp) return;
    handoffFromProvisionedApp(provisionedApp, config.scopes);
    router.push("/xray");
  };

  const step2ValidationError = useMemo(() => {
    if (!config.appName.trim()) return "Application Name is required.";
    if (config.protocol === "oidc") {
      if (
        !config.grantTypes.authorizationCode &&
        !config.grantTypes.clientCredentials
      ) {
        return "Select at least one OIDC grant type (Authorization Code or Client Credentials).";
      }
      if (config.grantTypes.authorizationCode && config.redirectUris.length === 0) {
        return "Authorization Code grant requires at least one Redirect URI.";
      }
    } else {
      if (!config.providerId.trim()) return "SAML Provider ID / Entity ID is required.";
      if (!isValidHttpUrl(config.acsUrl)) return "ACS URL must be a valid http(s) URL.";
    }
    return null;
  }, [config]);

  const presetsForProtocol = STACK_PRESETS.filter((p) => p.protocol === config.protocol);

  return (
    <div className="space-y-6">
      {/* Borderless Architectural Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-border">
        <div className="space-y-1">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-tight text-foreground">
            App Onboarding Wizard
          </h1>
          <p className="text-sm text-muted-foreground">
            Provision custom OIDC or SAML 2.0 applications on{" "}
            <code className="font-mono text-foreground">{tenantUrl.replace(/^https?:\/\//, "")}</code>
            {demoMode ? " (simulated in Demo Mode)" : ""}.
          </p>
        </div>
      </div>

      {/* Horizontal Connected Step Rail */}
      <nav aria-label="Wizard steps" className="grid grid-cols-2 lg:grid-cols-4 border-b border-border">
        {STEPS.map((s) => {
          const isCurrent = step === s.id;
          const isCompleted = step > s.id || (s.id === 4 && Boolean(provisionedApp));
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                if (s.id <= step || (s.id === 2 && step === 1)) setStep(s.id);
              }}
              className={cn(
                "flex items-center gap-3 px-3 py-3 text-left border-b-2 -mb-[1px] transition-colors duration-150 cursor-pointer",
                isCurrent
                  ? "border-primary text-foreground"
                  : isCompleted
                    ? "border-emerald-500/70 text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <span
                className={cn(
                  "h-6 w-6 rounded-full text-[13px] font-semibold flex items-center justify-center shrink-0 tabular-nums",
                  isCurrent
                    ? "bg-primary text-primary-foreground"
                    : isCompleted
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                      : "bg-surface-sunken border border-border text-muted-foreground"
                )}
              >
                {isCompleted && !isCurrent ? <Check className="h-3.5 w-3.5" /> : s.id}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold truncate">{s.title}</div>
                <div className="text-xs text-muted-foreground truncate">{s.subtitle}</div>
              </div>
            </button>
          );
        })}
      </nav>

      {/* STEP 1: Stack Preset & Protocol */}
      {step === 1 ? (
        <div className="space-y-5">
          {/* Protocol Selector (High-Contrast Selected State) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => selectProtocol("oidc")}
              className={cn(
                "rounded-lg p-5 text-left transition-colors duration-150 cursor-pointer",
                config.protocol === "oidc"
                  ? "border-2 border-border-selected bg-surface-selected shadow-sm"
                  : "border border-border bg-card hover:border-border-strong hover:bg-secondary/50"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  OpenID Connect 1.0 (OIDC)
                </span>
                {config.protocol === "oidc" ? (
                  <CheckCircle2 className="h-5 w-5 text-primary shrink-0" />
                ) : null}
              </div>
              <p
                className={cn(
                  "text-sm mt-1.5 leading-relaxed",
                  config.protocol === "oidc" ? "text-guided-text" : "text-muted-foreground"
                )}
              >
                JSON and REST identity built on OAuth 2.0. Best for React SPAs, Next.js, Spring
                Boot, FastAPI, mobile apps, and machine-to-machine APIs.
              </p>
            </button>

            <button
              type="button"
              onClick={() => selectProtocol("saml")}
              className={cn(
                "rounded-lg p-5 text-left transition-colors duration-150 cursor-pointer",
                config.protocol === "saml"
                  ? "border-2 border-amber-400 bg-amber-500/15 shadow-sm"
                  : "border border-border bg-card hover:border-border-strong hover:bg-secondary/50"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  SAML 2.0
                </span>
                {config.protocol === "saml" ? (
                  <CheckCircle2 className="h-5 w-5 text-amber-400 shrink-0" />
                ) : null}
              </div>
              <p
                className={cn(
                  "text-sm mt-1.5 leading-relaxed",
                  config.protocol === "saml" ? "text-foreground/90" : "text-muted-foreground"
                )}
              >
                XML-based enterprise SSO assertions. Best for AWS IAM Identity Center, commercial
                SaaS vendors, and SP-initiated enterprise portals.
              </p>
            </button>
          </div>

          {/* Collapsible Helper Link (Educational Hook) */}
          <details className="rounded-lg border border-border bg-surface-sunken px-4 py-3 text-[13px] group">
            <summary className="cursor-pointer font-medium text-primary flex items-center gap-1.5 list-none">
              <HelpCircle className="h-4 w-4" />
              Not sure whether to pick OIDC or SAML?
              <ChevronRight className="h-4 w-4 transition-transform duration-150 group-open:rotate-90" />
            </summary>
            <div className="mt-3 pt-3 border-t border-border grid grid-cols-1 md:grid-cols-2 gap-4 text-muted-foreground leading-relaxed">
              <div>
                <div className="font-semibold text-foreground mb-1">Pick OpenID Connect (OIDC) if:</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>You are writing custom web, SPA, mobile, or API code.</li>
                  <li>You need both user authentication (ID token) and API access tokens.</li>
                  <li>You prefer compact JSON JWTs verified via automatic JWKS discovery.</li>
                </ul>
              </div>
              <div>
                <div className="font-semibold text-foreground mb-1">Pick SAML 2.0 if:</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Your target vendor (e.g., AWS, Salesforce, Zendesk) requires SAML metadata XML.</li>
                  <li>You only need browser SSO and want X.509 signed XML assertions via HTTP POST.</li>
                </ul>
              </div>
            </div>
          </details>

          {/* Preset Grid */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[17px] font-semibold tracking-[-0.015em]">
                Select {config.protocol === "oidc" ? "an OIDC" : "a SAML 2.0"} preset
              </h2>
              <span className="text-[13px] text-muted-foreground">
                Pre-fills secure defaults you can adjust in Step 2
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {presetsForProtocol.map((preset) => {
                const selected = config.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectPreset(preset.id)}
                    className={cn(
                      "rounded-lg p-4 text-left transition-colors duration-150 flex flex-col justify-between gap-3 cursor-pointer",
                      selected
                        ? "border-2 border-border-selected bg-surface-selected shadow-sm"
                        : "border border-border bg-card hover:border-border-strong hover:bg-secondary/50"
                    )}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[15px] text-foreground flex items-center gap-2">
                          {selected ? (
                            <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                          ) : null}
                          {preset.title}
                        </span>
                        <span
                          className={cn(
                            "text-xs font-mono shrink-0",
                            selected ? "text-foreground/90 font-medium" : "text-muted-foreground"
                          )}
                        >
                          {preset.badge}
                        </span>
                      </div>
                      <p
                        className={cn(
                          "text-[13px] leading-snug",
                          selected ? "text-foreground/90" : "text-muted-foreground"
                        )}
                      >
                        {preset.subtitle}
                      </p>
                    </div>

                    {experienceMode === "guided" ? (
                      <div
                        className={cn(
                          "pt-2.5 border-t text-[13px] leading-relaxed flex items-start gap-2",
                          selected
                            ? "border-border-selected/35 text-guided-text"
                            : "border-border text-guided-text/90"
                        )}
                      >
                        <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <span>{preset.guidedRationale}</span>
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button onClick={() => setStep(2)}>
              Continue to Sign-On Config
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}

      {/* STEP 2: Core App & Sign-On Configuration */}
      {step === 2 ? (
        <div className="space-y-5">
          {/* Common Details */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Application Identity</CardTitle>
              <CardDescription>
                Basic metadata shown in IBM Security Verify Admin Console and App Launchpad.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="app-name">Application Name</Label>
                <Input
                  id="app-name"
                  value={config.appName}
                  onChange={(e) => setConfig({ ...config, appName: e.target.value })}
                  placeholder="e.g., Partner Portal SPA"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-name">Company Name</Label>
                <Input
                  id="company-name"
                  value={config.companyName}
                  onChange={(e) => setConfig({ ...config, companyName: e.target.value })}
                  placeholder="e.g., Acme Corp"
                />
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label htmlFor="app-desc">Description</Label>
                <Textarea
                  id="app-desc"
                  rows={2}
                  value={config.description}
                  onChange={(e) => setConfig({ ...config, description: e.target.value })}
                  placeholder="Brief description of what this application does"
                />
              </div>
            </CardContent>
          </Card>

          {/* OIDC-Specific Configuration */}
          {config.protocol === "oidc" ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  OpenID Connect 1.0 Sign-On Settings
                  <ConceptPopover term="front_vs_back_channel" label="Front vs Back-Channel" />
                </CardTitle>
                <CardDescription>
                  Configure OAuth2 grant types, PKCE security, Redirect URIs, and Verify token policy.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Grant Types */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">
                    OAuth 2.0 Grant Types
                    <ConceptPopover term="client_credentials" />
                  </Label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      {
                        key: "authorizationCode" as const,
                        label: "authorization_code",
                        desc: "Interactive user sign-in",
                      },
                      {
                        key: "refreshToken" as const,
                        label: "refresh_token",
                        desc: "Silent token renewal",
                      },
                      {
                        key: "clientCredentials" as const,
                        label: "client_credentials",
                        desc: "Machine-to-machine APIs",
                      },
                    ].map((gt) => (
                      <label
                        key={gt.key}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border p-3 cursor-pointer transition-colors duration-150",
                          config.grantTypes[gt.key]
                            ? "border-border-selected bg-surface-selected"
                            : "border-border bg-surface-sunken"
                        )}
                      >
                        <div>
                          <div className="font-mono text-xs font-medium">{gt.label}</div>
                          <div className="text-[11px] text-muted-foreground">{gt.desc}</div>
                        </div>
                        <Switch
                          checked={config.grantTypes[gt.key]}
                          onCheckedChange={(checked) =>
                            setConfig({
                              ...config,
                              grantTypes: { ...config.grantTypes, [gt.key]: checked },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* PKCE & Public Client Toggles */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold">Require PKCE (S256)</span>
                        <ConceptPopover term="pkce" />
                      </div>
                      <Switch
                        checked={config.requirePkce}
                        onCheckedChange={(checked) =>
                          setConfig({ ...config, requirePkce: checked })
                        }
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Enforces <code className="font-mono">code_challenge</code> /{" "}
                      <code className="font-mono">code_verifier</code> verification at{" "}
                      <code className="font-mono">/token</code>.
                    </p>
                    <GuidedCallout>
                      PKCE eliminates authorization code interception even on mobile devices and
                      browser SPAs. Keep it enabled for all Authorization Code apps.
                    </GuidedCallout>
                  </div>

                  <div className="rounded-lg border border-border p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold">Public Client (No Secret)</span>
                        <ConceptPopover term="code_verifier" />
                      </div>
                      <Switch
                        checked={config.isPublicClient}
                        onCheckedChange={(checked) =>
                          setConfig({ ...config, isPublicClient: checked })
                        }
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Sets <code className="font-mono">doNotGenerateClientSecret: true</code> for
                      browser SPAs and native apps.
                    </p>
                    <GuidedCallout>
                      Enable for React/Vite SPAs because anything shipped to the browser is readable
                      in DevTools. Disable for Next.js, Spring Boot, FastAPI, and M2M backends.
                    </GuidedCallout>
                  </div>
                </div>

                {/* Redirect URIs Multi-Input */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Label className="flex items-center gap-1.5">
                      Redirect URIs (Exact Match)
                      <ConceptPopover term="redirect_uri" />
                    </Label>
                    {!config.redirectUris.includes("http://localhost:10100/api/xray/callback") ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-[11px]"
                        onClick={() => addRedirectUri("http://localhost:10100/api/xray/callback")}
                      >
                        <Plus className="h-3 w-3" />
                        Add Token X-Ray Callback
                      </Button>
                    ) : null}
                  </div>

                  <div className="flex gap-2">
                    <Input
                      value={newRedirectUri}
                      onChange={(e) => {
                        setNewRedirectUri(e.target.value);
                        setRedirectError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addRedirectUri();
                        }
                      }}
                      placeholder="https://yourapp.com/auth/callback"
                      className="font-mono text-xs"
                    />
                    <Button type="button" variant="secondary" onClick={() => addRedirectUri()}>
                      <Plus className="h-4 w-4" />
                      Add
                    </Button>
                  </div>

                  {redirectError ? (
                    <p className="text-xs text-red-400">{redirectError}</p>
                  ) : null}

                  <div className="space-y-1.5">
                    {config.redirectUris.map((uri) => (
                      <div
                        key={uri}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-3 py-1.5 text-xs font-mono"
                      >
                        <span className="truncate">{uri}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive"
                          onClick={() => removeRedirectUri(uri)}
                          aria-label={`Remove ${uri}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                    {config.redirectUris.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">
                        No redirect URIs configured (normal for M2M client_credentials apps).
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Endpoint Prefix & Access Token Format */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5">
                      Sign-On Endpoint Version
                      <ConceptPopover term="endpoint_version" />
                    </Label>
                    <Select
                      value={config.endpointVersion}
                      onValueChange={(val) =>
                        setConfig({
                          ...config,
                          endpointVersion: val as WizardConfigState["endpointVersion"],
                        })
                      }
                    >
                      <SelectTrigger className="font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="/oidc/endpoint/default">
                          /oidc/endpoint/default (Recommended)
                        </SelectItem>
                        <SelectItem value="/v1.0/endpoint/default">
                          /v1.0/endpoint/default (Legacy / API)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5">
                      Access Token Format
                      <ConceptPopover term="opaque_vs_jwt" />
                    </Label>
                    <Select
                      value={config.accessTokenType}
                      onValueChange={(val) =>
                        setConfig({ ...config, accessTokenType: val as "jwt" | "opaque" })
                      }
                    >
                      <SelectTrigger className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="jwt">JWT (Self-contained, verifiable via JWKS)</SelectItem>
                        <SelectItem value="opaque">Opaque (Reference token via /introspect)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Scopes & Token Lifetimes */}
                <div className="space-y-2">
                  <Label>Default Requested Scopes</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SCOPES.map((sc) => {
                      const active = config.scopes.includes(sc);
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => toggleScope(sc)}
                          className={cn(
                            "rounded-md border px-3 py-1 text-xs font-mono font-medium transition-colors duration-150 cursor-pointer",
                            active
                              ? "border-border-selected bg-surface-selected text-foreground"
                              : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-border-strong"
                          )}
                        >
                          {sc}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="at-life">Access Token Lifetime (sec)</Label>
                    <Input
                      id="at-life"
                      type="number"
                      min={60}
                      max={86400}
                      value={config.accessTokenLifetime}
                      onChange={(e) =>
                        setConfig({ ...config, accessTokenLifetime: Number(e.target.value) || 3600 })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="id-life">ID Token Lifetime (sec)</Label>
                    <Input
                      id="id-life"
                      type="number"
                      min={60}
                      max={86400}
                      value={config.idTokenLifetime}
                      onChange={(e) =>
                        setConfig({ ...config, idTokenLifetime: Number(e.target.value) || 3600 })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="rt-life">Refresh Token Lifetime (sec)</Label>
                    <Input
                      id="rt-life"
                      type="number"
                      min={300}
                      max={2592000}
                      value={config.refreshTokenLifetime}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          refreshTokenLifetime: Number(e.target.value) || 259200,
                        })
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : (
            /* SAML 2.0 Settings */
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  SAML 2.0 Sign-On Configuration
                  <ConceptPopover term="sp_initiated" label="SP-Initiated" />
                </CardTitle>
                <CardDescription>
                  Configure Service Provider Entity ID, ACS URL, NameID format, and XML signature
                  options.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="saml-provider-id" className="flex items-center gap-1.5">
                    Provider ID / Entity ID
                    <ConceptPopover term="entity_id" />
                  </Label>
                  <Input
                    id="saml-provider-id"
                    value={config.providerId}
                    onChange={(e) => setConfig({ ...config, providerId: e.target.value })}
                    placeholder="https://app.example.com/saml/metadata"
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="saml-acs" className="flex items-center gap-1.5">
                    Assertion Consumer Service (ACS) URL
                    <ConceptPopover term="acs_url" />
                  </Label>
                  <Input
                    id="saml-acs"
                    value={config.acsUrl}
                    onChange={(e) => setConfig({ ...config, acsUrl: e.target.value })}
                    placeholder="https://app.example.com/saml/acs"
                    className="font-mono text-xs"
                  />
                  <GuidedCallout>
                    IBM Verify sends the Base64-encoded SAMLResponse via browser HTTP POST directly
                    to this URL and sets it as the XML <code className="font-mono">Destination</code>{" "}
                    attribute.
                  </GuidedCallout>
                </div>

                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5">
                    NameID Format
                    <ConceptPopover term="nameid" />
                  </Label>
                  <Select
                    value={config.nameIdFormat}
                    onValueChange={(val) =>
                      setConfig({
                        ...config,
                        nameIdFormat: val as WizardConfigState["nameIdFormat"],
                      })
                    }
                  >
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email">
                        Email Address (urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress)
                      </SelectItem>
                      <SelectItem value="username">
                        Username / Unspecified (urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified)
                      </SelectItem>
                      <SelectItem value="persistent">
                        Persistent ID (urn:oasis:names:tc:SAML:2.0:nameid-format:persistent)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        Sign SAML Assertion
                        <ConceptPopover term="sign_assertion_response" />
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Places RSA-SHA256 signature inside &lt;saml:Assertion&gt;
                      </div>
                    </div>
                    <Switch
                      checked={config.signAssertion}
                      onCheckedChange={(checked) =>
                        setConfig({ ...config, signAssertion: checked })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold">Sign SAML Response</div>
                      <div className="text-[11px] text-muted-foreground">
                        Signs outer &lt;samlp:Response&gt; envelope
                      </div>
                    </div>
                    <Switch
                      checked={config.signResponse}
                      onCheckedChange={(checked) =>
                        setConfig({ ...config, signResponse: checked })
                      }
                    />
                  </label>
                </div>
              </CardContent>
            </Card>
          )}

          {step2ValidationError ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {step2ValidationError}
            </div>
          ) : null}

          <div className="flex justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            <Button onClick={() => setStep(3)} disabled={Boolean(step2ValidationError)}>
              Continue to Claims &amp; Entitlements
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}

      {/* STEP 3: Claims, Attribute Mapping & Entitlements */}
      {step === 3 ? (
        <div className="space-y-5">
          {/* Attribute Mapping Builder */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle>
                  {config.protocol === "oidc"
                    ? "OIDC Claim & Attribute Mapping Builder"
                    : "SAML Attribute Statement Mapping Builder"}
                </CardTitle>
                <CardDescription className="mt-0.5">
                  Loaded from <code className="font-mono text-[11px]">GET /v1.0/attributes</code>{" "}
                  ({directoryAttributes.length} Verify Cloud Directory attributes available)
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => addAttributeMapping("", "department")}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Mapping
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <GuidedCallout>
                Map your application&apos;s expected claim or SAML attribute name (left) to a Cloud
                Directory source attribute (right). Adding{" "}
                <code className="font-mono">groupIds</code> lets your app enforce role-based access
                control directly from Verify tokens.
              </GuidedCallout>

              {attributesLoading ? (
                <div className="py-4 text-xs text-muted-foreground flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading Verify directory attributes...
                </div>
              ) : null}

              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-medium text-muted-foreground">
                  <div className="col-span-5">
                    {config.protocol === "oidc" ? "Target JWT Claim Name" : "Target SAML Attribute"}
                  </div>
                  <div className="col-span-6">IBM Verify Cloud Directory Attribute</div>
                  <div className="col-span-1" />
                </div>

                {config.attributeMappings.map((row) => (
                  <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-5">
                      <Input
                        value={row.targetName}
                        onChange={(e) =>
                          updateAttributeMapping(row.id, "targetName", e.target.value)
                        }
                        placeholder="e.g., groups"
                        className="font-mono text-xs h-8"
                      />
                    </div>
                    <div className="col-span-6">
                      <Select
                        value={row.sourceAttribute}
                        onValueChange={(val) =>
                          updateAttributeMapping(row.id, "sourceAttribute", val)
                        }
                      >
                        <SelectTrigger className="h-8 text-xs font-mono">
                          <SelectValue placeholder="Choose directory attribute..." />
                        </SelectTrigger>
                        <SelectContent>
                          {directoryAttributes.map((attr) => (
                            <SelectItem key={attr.id} value={attr.name}>
                              <span className="font-mono">{attr.name}</span>
                              <span className="text-muted-foreground ml-1.5 text-[10px]">
                                — {attr.description}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => removeAttributeMapping(row.id)}
                        aria-label="Remove mapping"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Entitlements (Crucial Verify Gotcha) */}
          <Card className="border-amber-500/30">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-amber-400" />
                Application Entitlements
                <ConceptPopover term="entitlements" />
              </CardTitle>
              <CardDescription>
                Control who in your Verify Cloud Directory is allowed to sign in to this application.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setConfig({ ...config, entitlementMode: "all_users_and_groups" })
                  }
                  className={cn(
                    "rounded-lg p-4 text-left transition-colors duration-150 cursor-pointer",
                    config.entitlementMode === "all_users_and_groups"
                      ? "border-2 border-emerald-500 bg-emerald-500/15"
                      : "border border-border bg-card hover:border-border-strong"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-emerald-400" />
                      Allow access to all users and groups
                    </span>
                    <Badge variant="success" className="text-[10px]">
                      Fastest Dev Test
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Sets <code className="font-mono">default_entitlement_all</code> so any Cloud
                    Directory user can immediately sign in and test SSO.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setConfig({ ...config, entitlementMode: "assigned_only" })}
                  className={cn(
                    "rounded-lg p-4 text-left transition-colors duration-150 cursor-pointer",
                    config.entitlementMode === "assigned_only"
                      ? "border-2 border-amber-500 bg-amber-500/15"
                      : "border border-border bg-card hover:border-border-strong"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 text-amber-400" />
                      Assign specific users/groups
                    </span>
                    <Badge variant="secondary" className="text-[10px]">
                      Least Privilege
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Sets <code className="font-mono">assigned_only</code>. You will assign users or
                    groups in IBM Verify before sign-in works.
                  </p>
                </button>
              </div>

              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-muted-foreground leading-relaxed">
                  <strong className="text-foreground">IBM Verify Gotcha:</strong> Any user who is
                  not entitled to this application will fail sign-in with{" "}
                  <span className="italic text-foreground">
                    &ldquo;Only entitled users can single sign-on to the application.&rdquo;
                  </span>{" "}
                  For development and Token X-Ray testing, choose{" "}
                  <strong className="text-foreground">Allow access to all users and groups</strong>.
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(2)}>
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            <Button onClick={() => setStep(4)}>
              Review &amp; Provision
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : null}

      {/* STEP 4: Review, Provision & Starter Code Generator */}
      {step === 4 ? (
        <div className="space-y-5">
          {/* Provisioned Success Panel + Credentials + Starter Kit */}
          {provisionedApp ? (
            <div className="space-y-5">
              <Card className="border-emerald-500/40 bg-emerald-500/5">
                <CardHeader className="pb-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      <div>
                        <CardTitle className="text-base">
                          Application Provisioned: {provisionedApp.name}
                        </CardTitle>
                        <CardDescription>
                          {provisionedApp.isDemo
                            ? "Simulated in Demo Mode (demo.verify.ibm.com) — added to your session app list."
                            : "Created live via POST /v1.0/applications on your Verify tenant."}
                        </CardDescription>
                      </div>
                    </div>

                    <Button onClick={handleSendToXRay} className="shrink-0">
                      <Radio className="h-4 w-4" />
                      Test in Token X-Ray →
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <CredentialField
                      label="Application ID"
                      value={provisionedApp.id}
                      copied={copiedKey === "appId"}
                      onCopy={() => void copyText("appId", provisionedApp.id)}
                    />
                    {provisionedApp.clientId ? (
                      <CredentialField
                        label="Client ID"
                        value={provisionedApp.clientId}
                        copied={copiedKey === "clientId"}
                        onCopy={() => void copyText("clientId", provisionedApp.clientId!)}
                      />
                    ) : null}
                    {provisionedApp.clientSecret ? (
                      <div className="rounded-md border border-amber-500/30 bg-background/80 p-2.5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-amber-400 flex items-center gap-1">
                            <KeyRound className="h-3 w-3" />
                            Client Secret (One-Time Copy)
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() => setSecretRevealed((v) => !v)}
                              aria-label={secretRevealed ? "Hide secret" : "Reveal secret"}
                            >
                              {secretRevealed ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() => void copyText("secret", provisionedApp.clientSecret!)}
                              aria-label="Copy client secret"
                            >
                              {copiedKey === "secret" ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                        </div>
                        <div className="font-mono text-[11px] break-all text-foreground">
                          {secretRevealed
                            ? provisionedApp.clientSecret
                            : "•".repeat(Math.min(32, provisionedApp.clientSecret.length))}
                        </div>
                      </div>
                    ) : null}
                    {provisionedApp.discoveryUrl ? (
                      <CredentialField
                        label="OIDC Discovery URL"
                        value={provisionedApp.discoveryUrl}
                        copied={copiedKey === "discovery"}
                        onCopy={() => void copyText("discovery", provisionedApp.discoveryUrl!)}
                      />
                    ) : null}
                    {provisionedApp.samlSsoUrl ? (
                      <CredentialField
                        label="Verify SAML SSO URL"
                        value={provisionedApp.samlSsoUrl}
                        copied={copiedKey === "samlSso"}
                        onCopy={() => void copyText("samlSso", provisionedApp.samlSsoUrl!)}
                      />
                    ) : null}
                    {provisionedApp.samlMetadataUrl ? (
                      <CredentialField
                        label="Verify IdP Metadata URL"
                        value={provisionedApp.samlMetadataUrl}
                        copied={copiedKey === "samlMeta"}
                        onCopy={() => void copyText("samlMeta", provisionedApp.samlMetadataUrl!)}
                      />
                    ) : null}
                  </div>
                </CardContent>
              </Card>

              {/* Auto-Generated Starter Kit */}
              {starterKit ? (
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <CardTitle className="flex items-center gap-2">
                          <FileCode2 className="h-4 w-4 text-primary" />
                          Auto-Generated Starter Kit
                        </CardTitle>
                        <CardDescription className="mt-0.5">
                          Pre-filled with your new application&apos;s real Verify endpoints and{" "}
                          <code className="font-mono">client_id</code> ·{" "}
                          <span className="font-mono text-foreground">{starterKit.installHint}</span>
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Tabs defaultValue="code">
                      <TabsList>
                        <TabsTrigger value="code">{starterKit.codeFilename}</TabsTrigger>
                        <TabsTrigger value="env">{starterKit.envFilename}</TabsTrigger>
                      </TabsList>

                      <TabsContent value="code" className="relative">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="absolute right-2.5 top-2.5 h-7 text-xs"
                          onClick={() => void copyText("starterCode", starterKit.code)}
                        >
                          {copiedKey === "starterCode" ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === "starterCode" ? "Copied" : "Copy"}
                        </Button>
                        <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-24 overflow-x-auto text-xs font-mono leading-relaxed">
                          <code>{starterKit.code}</code>
                        </pre>
                      </TabsContent>

                      <TabsContent value="env" className="relative">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="absolute right-2.5 top-2.5 h-7 text-xs"
                          onClick={() => void copyText("starterEnv", starterKit.envContent)}
                        >
                          {copiedKey === "starterEnv" ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === "starterEnv" ? "Copied" : "Copy"}
                        </Button>
                        <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-24 overflow-x-auto text-xs font-mono leading-relaxed">
                          <code>{starterKit.envContent}</code>
                        </pre>
                      </TabsContent>
                    </Tabs>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}

          {/* Live JSON Payload & cURL Inspector */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-primary" />
                    Live Verify API Payload Inspector
                  </CardTitle>
                  <CardDescription className="mt-0.5">
                    Target endpoint:{" "}
                    <code className="font-mono text-foreground">
                      POST {tenantUrl}/v1.0/applications
                    </code>
                  </CardDescription>
                </div>

                {!provisionedApp ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    {!demoMode && safeMode ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSafeMode(false)}
                        className="border-emerald-500/40 text-emerald-400"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Safe Mode Active — Unlock Writes
                      </Button>
                    ) : null}
                    <Button
                      onClick={() => void handleProvision()}
                      disabled={provisioning || (!demoMode && safeMode)}
                    >
                      {provisioning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Rocket className="h-4 w-4" />
                      )}
                      {demoMode ? "Simulate Provisioning (Demo)" : "Provision in IBM Verify"}
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setProvisionedApp(null);
                      setStep(1);
                    }}
                  >
                    Create Another App
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {provisionError ? (
                <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs space-y-1">
                  <div className="font-semibold text-red-300">
                    Provisioning Failed {provisionError.status ? `(HTTP ${provisionError.status})` : ""}
                  </div>
                  {provisionError.messageId ? (
                    <div className="font-mono text-[11px] text-red-300/90">
                      messageId: {provisionError.messageId}
                    </div>
                  ) : null}
                  <div className="text-muted-foreground">{provisionError.messageDescription}</div>
                </div>
              ) : null}

              <Tabs defaultValue="json">
                <TabsList className="flex flex-wrap h-auto">
                  <TabsTrigger value="json">JSON Body</TabsTrigger>
                  <TabsTrigger value="curl">cURL Command</TabsTrigger>
                  <TabsTrigger value="starter">{starterKit.codeFilename}</TabsTrigger>
                  <TabsTrigger value="env">{starterKit.envFilename}</TabsTrigger>
                </TabsList>

                <TabsContent value="json" className="relative">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute right-2.5 top-2.5 h-7 text-xs"
                    onClick={() => void copyText("json", payloadJson)}
                  >
                    {copiedKey === "json" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "json" ? "Copied" : "Copy JSON"}
                  </Button>
                  <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-28 overflow-x-auto max-h-[420px] text-xs font-mono leading-relaxed">
                    <code>{payloadJson}</code>
                  </pre>
                </TabsContent>

                <TabsContent value="curl" className="relative">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute right-2.5 top-2.5 h-7 text-xs"
                    onClick={() => void copyText("curl", curlCommand)}
                  >
                    {copiedKey === "curl" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "curl" ? "Copied" : "Copy cURL"}
                  </Button>
                  <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-28 overflow-x-auto max-h-[420px] text-xs font-mono leading-relaxed">
                    <code>{curlCommand}</code>
                  </pre>
                </TabsContent>

                <TabsContent value="starter" className="relative">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute right-2.5 top-2.5 h-7 text-xs"
                    onClick={() => void copyText("starterPreviewCode", starterKit.code)}
                  >
                    {copiedKey === "starterPreviewCode" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "starterPreviewCode" ? "Copied" : "Copy"}
                  </Button>
                  <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-28 overflow-x-auto max-h-[420px] text-xs font-mono leading-relaxed">
                    <code>{starterKit.code}</code>
                  </pre>
                </TabsContent>

                <TabsContent value="env" className="relative">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute right-2.5 top-2.5 h-7 text-xs"
                    onClick={() => void copyText("starterPreviewEnv", starterKit.envContent)}
                  >
                    {copiedKey === "starterPreviewEnv" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "starterPreviewEnv" ? "Copied" : "Copy"}
                  </Button>
                  <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-28 overflow-x-auto max-h-[420px] text-xs font-mono leading-relaxed">
                    <code>{starterKit.envContent}</code>
                  </pre>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          <div className="flex justify-between pt-2">
            <Button variant="outline" onClick={() => setStep(3)}>
              <ArrowLeft className="h-4 w-4" />
              Back to Claims &amp; Entitlements
            </Button>
            {provisionedApp ? (
              <Button onClick={handleSendToXRay}>
                <Radio className="h-4 w-4" />
                Test in Token X-Ray →
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CredentialField({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="rounded-md border border-border bg-background/80 p-2.5 space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onCopy}
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
        </Button>
      </div>
      <div className="font-mono text-[11px] break-all text-foreground">{value}</div>
    </div>
  );
}

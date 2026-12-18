"use client";

/**
 * App Onboarding Wizard shell: owns the wizard state and handlers and
 * composes the step components (step-*.tsx), which read state from
 * WizardContext.
 */
import { afterCommit } from "@/hooks/use-resource";
import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "@/components/providers/studio-provider";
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
  WizardConfigState,
} from "@/lib/types";
import { validateApplicationRequest } from "@/lib/verify-api/schemas/application";
import { buildWizardDryRun } from "@/lib/wizard/dry-run";
import { WizardContext, type ProvisionErrorState, type WizardContextValue } from "@/components/wizard/wizard-context";
import { StepPreset } from "@/components/wizard/step-preset";
import { StepSignonCommon } from "@/components/wizard/step-signon-common";
import { StepSignonOidc } from "@/components/wizard/step-signon-oidc";
import { StepSignonSaml } from "@/components/wizard/step-signon-saml";
import { StepClaimsMapping } from "@/components/wizard/step-claims-mapping";
import { StepClaimsEntitlements } from "@/components/wizard/step-claims-entitlements";
import { StepReviewResult } from "@/components/wizard/step-review-result";
import { StepReviewInspector } from "@/components/wizard/step-review-inspector";
import { DryRunPanel } from "@/components/wizard/dry-run-panel";
import { StepRail, StepFooter } from "@/components/wizard/step-rail";
import { useWizardLoaders } from "@/components/wizard/use-wizard-loaders";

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
  const { activeTenant, demoMode, safeMode, setSafeMode, experienceMode, handoff, clearHandoff, handoffFromProvisionedApp } =
    useStudio();

  const [step, setStep] = useState(1);
  const [config, setConfig] = useState<WizardConfigState>(() => createInitialWizardState("react-spa"));
  const [newRedirectUri, setNewRedirectUri] = useState("");
  const [redirectError, setRedirectError] = useState<string | null>(null);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionError, setProvisionError] = useState<ProvisionErrorState | null>(null);
  const [provisionedApp, setProvisionedApp] = useState<ProvisionedAppResult | null>(null);
  const [entitlementWarning, setEntitlementWarning] = useState<string | null>(null);
  const [secretRevealed, setSecretRevealed] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const sandbox = demoMode || !activeTenant;
  const tenantUrl = activeTenant?.tenantUrl ?? "https://demo.verify.ibm.com";
  const { directoryAttributes, attributesLoading, existingApps, reloadApps } = useWizardLoaders(sandbox, safeMode);

  // Consume HAR-to-Wizard scenario clone handoff
  useEffect(() => {
    if (!handoff || handoff.kind !== "har-to-wizard") return;
    return afterCommit(() => {
      const base = createInitialWizardState(handoff.protocol === "saml" ? "custom-saml" : "custom-oidc");
      setConfig({
        ...base,
        protocol: handoff.protocol,
        appName: handoff.appName,
        redirectUris: handoff.redirectUris && handoff.redirectUris.length > 0 ? handoff.redirectUris : base.redirectUris,
        scopes: handoff.scopes && handoff.scopes.length > 0 ? handoff.scopes : base.scopes,
        requirePkce: handoff.requirePkce ?? base.requirePkce,
        providerId: handoff.providerId ?? base.providerId,
        acsUrl: handoff.acsUrl ?? base.acsUrl,
      });
      setProvisionedApp(null);
      setStep(2);
      clearHandoff();
    });
  }, [handoff, clearHandoff]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {}
  };

  const selectProtocol = (protocol: ProtocolType) => {
    const first = STACK_PRESETS.find((p) => p.protocol === protocol);
    if (first) setConfig(createInitialWizardState(first.id));
  };

  const selectPreset = (presetId: PresetId) => {
    setConfig((prev) => {
      const next = createInitialWizardState(presetId);
      return { ...next, companyName: prev.companyName || next.companyName };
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

  const removeRedirectUri = (uri: string) =>
    setConfig((prev) => ({ ...prev, redirectUris: prev.redirectUris.filter((u) => u !== uri) }));

  const toggleScope = (scope: string) =>
    setConfig((prev) => ({
      ...prev,
      scopes: prev.scopes.includes(scope) ? prev.scopes.filter((s) => s !== scope) : [...prev.scopes, scope],
    }));

  const addAttributeMapping = (targetName = "", sourceAttribute = "email") =>
    setConfig((prev) => ({
      ...prev,
      attributeMappings: [
        ...prev.attributeMappings,
        { id: `map-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, targetName, sourceAttribute },
      ],
    }));

  const updateAttributeMapping = (id: string, field: "targetName" | "sourceAttribute", value: string) =>
    setConfig((prev) => ({
      ...prev,
      attributeMappings: prev.attributeMappings.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    }));

  const removeAttributeMapping = (id: string) =>
    setConfig((prev) => ({ ...prev, attributeMappings: prev.attributeMappings.filter((row) => row.id !== id) }));

  const payload = useMemo(
    () => buildVerifyApplicationPayload(config, directoryAttributes),
    [config, directoryAttributes]
  );
  const payloadJson = useMemo(() => JSON.stringify(payload, null, 2), [payload]);
  const payloadIssues = useMemo(() => validateApplicationRequest(payload).issues, [payload]);
  const dryRun = useMemo(() => buildWizardDryRun(config, payload, existingApps), [config, payload, existingApps]);
  const curlCommand = useMemo(() => buildVerifyProvisionCurl(tenantUrl, payload), [tenantUrl, payload]);

  const starterKit = useMemo(() => {
    const base = `${tenantUrl.replace(/\/+$/, "")}${config.endpointVersion}`;
    const appOrPlaceholder: ProvisionedAppResult = provisionedApp ?? {
      id: "<verify-app-id>",
      name: config.appName || "Verify App",
      protocol: config.protocol,
      clientId: "<generated-verify-client-id>",
      clientSecret: config.isPublicClient ? undefined : "<generated-verify-client-secret>",
      issuer: base,
      discoveryUrl: `${base}/.well-known/openid-configuration`,
      authorizationEndpoint: `${base}/authorize`,
      tokenEndpoint: `${base}/token`,
      jwksUri: `${base}/jwks`,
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
    setEntitlementWarning(null);
    try {
      const res = await studioFetch("/api/verify/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        verifyLabel: "POST /v1.0/applications",
        mutatesTenant: true,
        demoMode: sandbox,
        safeMode,
        tenantLabel: activeTenant?.label,
        body: JSON.stringify({
          tenantId: activeTenant?.id,
          demoMode: sandbox,
          protocol: config.protocol,
          endpointVersion: config.endpointVersion,
          entitlementMode: config.entitlementMode,
          assignedGroupIds: config.entitlementMode === "assigned_only" ? config.assignedGroups : [],
          payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProvisionError({
          status: res.status,
          messageId: data.messageId,
          messageDescription: data.messageDescription || "IBM Verify rejected the application payload.",
        });
        return;
      }
      setProvisionedApp(data.application as ProvisionedAppResult);
      setEntitlementWarning(typeof data.entitlementWarning === "string" ? data.entitlementWarning : null);
      setSecretRevealed(false);
      void reloadApps();
    } catch (err) {
      setProvisionError({ messageDescription: err instanceof Error ? err.message : "Network error provisioning app" });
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
      if (!config.grantTypes.authorizationCode && !config.grantTypes.clientCredentials) {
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

  const ctx: WizardContextValue = {
    step,
    setStep,
    config,
    setConfig,
    experienceMode,
    demoMode,
    safeMode,
    setSafeMode,
    writeLocked: !demoMode && safeMode,
    tenantUrl,
    activeTenantLabel: activeTenant?.label,
    selectProtocol,
    selectPreset,
    presetsForProtocol: STACK_PRESETS.filter((p) => p.protocol === config.protocol),
    newRedirectUri,
    setNewRedirectUri,
    redirectError,
    setRedirectError,
    addRedirectUri,
    removeRedirectUri,
    toggleScope,
    step2ValidationError,
    directoryAttributes,
    attributesLoading,
    addAttributeMapping,
    updateAttributeMapping,
    removeAttributeMapping,
    payload,
    payloadJson,
    payloadIssues,
    dryRun,
    curlCommand,
    starterKit,
    provisioning,
    provisionError,
    provisionedApp,
    entitlementWarning,
    secretRevealed,
    setSecretRevealed,
    copiedKey,
    copyText: (k, v) => void copyText(k, v),
    handleProvision: () => void handleProvision(),
    handleSendToXRay,
    resetWizard: () => {
      setProvisionedApp(null);
      setEntitlementWarning(null);
      setStep(1);
    },
  };

  return (
    <WizardContext.Provider value={ctx}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-border">
          <div className="space-y-1">
            <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-tight text-foreground">
              App Onboarding Wizard
            </h1>
            <p className="text-sm text-muted-foreground">
              Provision custom OIDC or SAML 2.0 applications on{" "}
              <code className="font-mono text-foreground">{tenantUrl.replace(/^https?:\/\//, "")}</code>
              {demoMode ? " (practice tenant)" : ""}.
            </p>
          </div>
        </div>

        <StepRail />

        {step === 1 ? <StepPreset /> : null}

        {step === 2 ? (
          <div className="space-y-5">
            <StepSignonCommon />
            {config.protocol === "oidc" ? <StepSignonOidc /> : <StepSignonSaml />}
            <StepFooter
              back={1}
              next={3}
              nextLabel="Continue to Claims & Entitlements"
              blockedReason={step2ValidationError}
            />
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-5">
            <StepClaimsMapping />
            <StepClaimsEntitlements />
            <StepFooter back={2} next={4} nextLabel="Review & Provision" />
          </div>
        ) : null}

        {step === 4 ? (
          <div className="space-y-5">
            <StepReviewResult />
            <DryRunPanel />
            <StepReviewInspector />
          </div>
        ) : null}
      </div>
    </WizardContext.Provider>
  );
}

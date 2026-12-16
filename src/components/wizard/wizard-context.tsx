"use client";

/**
 * Shared state for the App Onboarding Wizard. The wizard shell owns the state
 * (onboarding-wizard.tsx); each step component reads it from this context so
 * the steps can live in their own files without long prop lists.
 */
import { createContext, useContext } from "react";
import type {
  PresetId,
  ProtocolType,
  ProvisionedAppResult,
  VerifyDirectoryAttribute,
  WizardConfigState,
} from "@/lib/types";
import type { GeneratedStarterKit, StackPresetDefinition } from "@/lib/wizard-presets";
import type { PayloadIssue } from "@/lib/verify-api/schemas/application";
import type { WizardDryRun } from "@/lib/wizard/dry-run";

export interface ProvisionErrorState {
  status?: number;
  messageId?: string;
  messageDescription: string;
}

export interface WizardContextValue {
  step: number;
  setStep: (n: number) => void;
  config: WizardConfigState;
  setConfig: (c: WizardConfigState) => void;
  experienceMode: string;
  demoMode: boolean;
  safeMode: boolean;
  setSafeMode: (v: boolean) => void;
  writeLocked: boolean;
  tenantUrl: string;
  activeTenantLabel?: string;
  // Step 1
  selectProtocol: (p: ProtocolType) => void;
  selectPreset: (id: PresetId) => void;
  presetsForProtocol: StackPresetDefinition[];
  // Step 2
  newRedirectUri: string;
  setNewRedirectUri: (v: string) => void;
  redirectError: string | null;
  setRedirectError: (v: string | null) => void;
  addRedirectUri: (uriOverride?: string) => void;
  removeRedirectUri: (uri: string) => void;
  toggleScope: (scope: string) => void;
  step2ValidationError: string | null;
  // Step 3
  directoryAttributes: VerifyDirectoryAttribute[];
  attributesLoading: boolean;
  addAttributeMapping: (targetName?: string, sourceAttribute?: string) => void;
  updateAttributeMapping: (id: string, field: "targetName" | "sourceAttribute", value: string) => void;
  removeAttributeMapping: (id: string) => void;
  // Step 4
  payload: Record<string, unknown>;
  payloadJson: string;
  payloadIssues: PayloadIssue[];
  dryRun: WizardDryRun;
  curlCommand: string;
  starterKit: GeneratedStarterKit;
  provisioning: boolean;
  provisionError: ProvisionErrorState | null;
  provisionedApp: ProvisionedAppResult | null;
  entitlementWarning: string | null;
  secretRevealed: boolean;
  setSecretRevealed: (v: boolean) => void;
  copiedKey: string | null;
  copyText: (key: string, value: string) => void;
  handleProvision: () => void;
  handleSendToXRay: () => void;
  resetWizard: () => void;
}

export const WizardContext = createContext<WizardContextValue | null>(null);

export function useWizard(): WizardContextValue {
  const ctx = useContext(WizardContext);
  if (!ctx) throw new Error("useWizard must be used inside <WizardContext.Provider>");
  return ctx;
}

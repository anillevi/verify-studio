/**
 * What the sign-in page offers, and review findings, from IBM's "Managing identity
 * providers" and "Managing sign-in options":
 * - "If the identity provider is not enabled, it is not displayed as an option in the Sign In
 *   page." "If only one identity provider is enabled, it becomes the default sign-in option".
 * - A social provider "cannot be used to sign in to the Verify Administrator Console".
 * - IBMid: "Only the Verify administrator can sign in to Verify by using IBMid. This identity
 *   provider is not applicable for end user sign-in."
 * - "To hide a sign-in option [FIDO2 / QR], it must be toggled off in all the identity
 *   providers that are shown."
 * - "There must be at least one identity provider that is enabled to sign in to Verify."
 * - Identity linking: "Shadow accounts are not created in Cloud Directory"; JIT "creates a
 *   shadow account in that primary realm".
 */
import type { IdentitySourceView } from "@/lib/idsources/model";

export interface SignInView {
  audience: "user" | "admin";
  options: IdentitySourceView[];
  /** IBM: "If only one identity provider is enabled, it becomes the default sign-in option". */
  defaultOption?: IdentitySourceView;
  fido: boolean;
  qr: boolean;
}

export function signInView(sources: IdentitySourceView[], audience: "user" | "admin"): SignInView {
  const options = sources.filter(
    (s) => s.enabled && s.status !== "unconfigured" && (audience === "user" ? s.showEndUser && s.providerType !== "ibmid" : s.showAdminUser && (s.category !== "social" || s.providerType === "ibmid")),
  );
  return {
    audience,
    options,
    defaultOption: sources.filter((s) => s.enabled).length === 1 ? options[0] : undefined,
    fido: audience === "user" && options.some((s) => s.showEndUserFido === true),
    qr: audience === "user" && options.some((s) => s.showEndUserQr === true),
  };
}

export type Severity = "high" | "medium" | "low" | "info";
export interface SourceFinding {
  id: string;
  severity: Severity;
  sourceId?: string;
  title: string;
  detail: string;
  fix: string;
}

export function reviewSources(sources: IdentitySourceView[]): SourceFinding[] {
  const f: SourceFinding[] = [];
  const enabled = sources.filter((s) => s.enabled);
  if (!enabled.length) {
    f.push({ id: "IDS-NONE", severity: "high", title: "No identity source is enabled", detail: "IBM: there must be at least one identity provider that is enabled to sign in to Verify.", fix: "Enable Cloud Directory or your enterprise provider." });
  }
  const admin = signInView(sources, "admin");
  if (enabled.length && !admin.options.length) {
    f.push({ id: "IDS-NO-ADMIN", severity: "high", title: "Admins have no sign-in option", detail: "No enabled source is shown to administrators.", fix: "Security → Sign-in options: show at least one non-social source to administrators." });
  }
  for (const s of sources) {
    const exposed = s.secrets.filter((x) => /secret|password|private/i.test(x.key) && !x.masked && !x.empty);
    if (exposed.length) {
      f.push({
        id: "IDS-SECRET-READABLE",
        severity: "medium",
        sourceId: s.id,
        title: `${s.name}: secret returned unmasked by the API`,
        detail: `${exposed.map((x) => x.key).join(", ")} came back in clear text and not marked sensitive. Anyone with readIdentitySources can read it. IBM's payload examples mark client_secret "sensitive": true.`,
        fix: "Rotate the secret at the provider and re-enter it in Authentication → Identity providers; keep readIdentitySources to trusted API clients.",
      });
    }
    if (s.enabled && s.category === "social" && s.jit && !s.linking) {
      f.push({
        id: "IDS-SOCIAL-JIT",
        severity: "medium",
        sourceId: s.id,
        title: `${s.name}: anyone with a ${s.typeName} account gets an account`,
        detail: "Just-in-time provisioning is on without identity linking: a first sign-in creates a shadow account.",
        fix: "Use it only for consumer apps, and assign this source only to apps that should accept public sign-ups.",
      });
    }
    if (!s.enabled && s.status === "configured" && s.secrets.some((x) => !x.empty)) {
      f.push({ id: "IDS-UNUSED", severity: "low", sourceId: s.id, title: `${s.name}: disabled but still configured`, detail: "A disabled source keeps its client credentials.", fix: "Delete it if no longer needed, and revoke the app at the provider." });
    }
    if (s.enabled && s.category === "social" && s.providerType !== "ibmid" && !s.showEndUser) {
      f.push({ id: "IDS-SOCIAL-HIDDEN", severity: "info", sourceId: s.id, title: `${s.name}: enabled but hidden from the launchpad`, detail: "IBM: enabling a social source \"does not automatically enable this source for all application. You must select this source for the individual applications.\"", fix: "Nothing to do if apps select it individually." });
    }
  }
  return f;
}

/** Compare what the HAR shows against the live application config. */
import type { VerifyApplicationSummary } from "@/lib/types";
import type { HarExtractedScenario, HarLiveConfigDiffItem } from "@/lib/har/types";

export function compareHarAgainstLiveApp(
  scenario: HarExtractedScenario,
  liveApp: VerifyApplicationSummary
): HarLiveConfigDiffItem[] {
  const items: HarLiveConfigDiffItem[] = [];

  if (scenario.protocol === "oidc") {
    if (scenario.clientId) {
      const match = liveApp.clientId === scenario.clientId;
      items.push({
        id: "diff-client-id",
        field: "Client ID",
        severity: match ? "match" : "mismatch",
        harValue: scenario.clientId,
        liveValue: liveApp.clientId || "(none)",
        note: match
          ? "Exact match with selected Verify application."
          : "HAR used a different client_id than this Verify application.",
      });
    }

    if (scenario.redirectUri) {
      const registered = liveApp.redirectUris ?? [];
      const exactMatch = registered.includes(scenario.redirectUri);
      const trailingSlashVariant = registered.find(
        (u) => u.replace(/\/+$/, "") === scenario.redirectUri?.replace(/\/+$/, "")
      );
      items.push({
        id: "diff-redirect-uri",
        field: "Redirect URI",
        severity: exactMatch ? "match" : "mismatch",
        harValue: scenario.redirectUri,
        liveValue: registered.length > 0 ? registered.join(", ") : "(none registered)",
        note: exactMatch
          ? "Exact byte-for-byte match in registered Redirect URIs."
          : trailingSlashVariant
            ? `Trailing slash mismatch! Verify has "${trailingSlashVariant}" while HAR sent "${scenario.redirectUri}".`
            : "HAR redirect_uri is NOT registered on this Verify application.",
      });
    }

    const pkceMismatch = Boolean(liveApp.requirePkce) && !scenario.hasPkce;
    items.push({
      id: "diff-pkce",
      field: "PKCE enforcement",
      severity: pkceMismatch ? "mismatch" : "match",
      harValue: scenario.hasPkce
        ? `Sent (${scenario.codeChallengeMethod ?? "S256"})`
        : "Not sent",
      liveValue: liveApp.requirePkce ? "Required (true)" : "Optional (false)",
      note: pkceMismatch
        ? "Verify requires PKCE on this app, but the HAR /authorize request omitted code_challenge."
        : "PKCE configuration aligns between HAR and Verify app.",
    });

    items.push({
      id: "diff-entitlements",
      field: "Entitlement policy",
      severity:
        scenario.entitlementDenied || liveApp.entitlementType !== "default_entitlement_all"
          ? "warning"
          : "match",
      harValue: scenario.entitlementDenied ? "Access denied in HAR" : "No denial captured",
      liveValue:
        liveApp.entitlementType === "default_entitlement_all"
          ? "All users & groups"
          : "Assigned users/groups only",
      note:
        liveApp.entitlementType !== "default_entitlement_all"
          ? "App restricts access to explicitly assigned users/groups. Confirm the failing user is entitled."
          : "All Cloud Directory users are entitled.",
    });
  } else if (scenario.protocol === "saml") {
    if (scenario.samlAcsUrl) {
      const match = liveApp.acsUrl === scenario.samlAcsUrl;
      items.push({
        id: "diff-acs",
        field: "SAML ACS URL",
        severity: match ? "match" : "mismatch",
        harValue: scenario.samlAcsUrl,
        liveValue: liveApp.acsUrl || "(none)",
        note: match
          ? "ACS URL matches registered Verify SAML app."
          : "HAR posted SAMLResponse to a different ACS URL than configured on this app.",
      });
    }
  }

  return items;
}

/**
 * Generates a sanitized, runnable cURL command for any captured Verify API hop.
 */

"use client";

/**
 * Explainers for what's next in modern auth (Phase 6.1): RAR, WebAuthn Level 3 and
 * Shared Signals / CAEP. Spec facts are quoted from the primary sources:
 * RFC 9396 (example from its §2), W3C WebAuthn Level 3 (Recommendation, 25 Aug 2026), OpenID SSF 1.0 and
 * CAEP 1.0. Whether a Verify tenant offers them is read from discovery, not
 * assumed: on the tested tenant (2026-12-18) neither RAR nor an SSF endpoint was advertised.
 */
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { ReadinessPayload } from "@/app/api/verify/protocol-lab/readiness/route";

const RAR_EXAMPLE = `authorization_details=[{
  "type": "payment_initiation",
  "actions": ["initiate", "status", "cancel"],
  "locations": ["https://example.com/payments"],
  "instructedAmount": { "currency": "EUR", "amount": "123.50" },
  "creditorName": "Merchant A",
  "creditorAccount": { "iban": "DE02100100109307118603" }
}]`;

const CAEP_EVENTS = [
  ["session-revoked", "The user's session was ended: sign them out of your app too."],
  ["credential-change", "A password, passkey or other credential was added, changed or removed."],
  ["assurance-level-change", "The user's authentication assurance went up or down."],
  ["device-compliance-change", "A device went in or out of compliance."],
  ["token-claims-change", "Claims in a token you hold have changed."],
  ["risk-level-change", "The risk level for a user or device changed."],
] as const;

type Caps = { conditional: boolean | null; client: Record<string, boolean> | null };

function useWebAuthnCaps(): Caps {
  const [caps, setCaps] = useState<Caps>({ conditional: null, client: null });
  useEffect(() => {
    const PKC = (globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential as
      | { isConditionalMediationAvailable?: () => Promise<boolean>; getClientCapabilities?: () => Promise<Record<string, boolean>> }
      | undefined;
    if (!PKC) return;
    void (async () => {
      const conditional = PKC.isConditionalMediationAvailable ? await PKC.isConditionalMediationAvailable().catch(() => null) : null;
      const client = PKC.getClientCapabilities ? await PKC.getClientCapabilities().catch(() => null) : null;
      setCaps({ conditional, client });
    })();
  }, []);
  return caps;
}

const Src = ({ href, children }: { href: string; children: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-xs text-primary inline-flex items-center gap-0.5">
    {children} <ExternalLink className="h-3 w-3" aria-hidden />
  </a>
);

export function ModernAuthExplainers({ rar }: { rar?: ReadinessPayload["features"][number] }) {
  const caps = useWebAuthnCaps();
  const shown = caps.client
    ? ["conditionalGet", "conditionalCreate", "hybridTransport", "passkeyPlatformAuthenticator", "userVerifyingPlatformAuthenticator", "signalUnknownCredential"].filter((k) => k in caps.client!)
    : [];
  return (
    <section aria-labelledby="mx-h" className="space-y-4" data-testid="mx-explainers">
      <h2 id="mx-h" className="text-lg font-semibold">What&apos;s next: three standards to know</h2>

      <details className="rounded-md border p-3" data-testid="mx-rar">
        <summary className="font-medium cursor-pointer">Rich Authorization Requests (RFC 9396)</summary>
        <div className="mt-2 space-y-2 text-sm">
          <p>
            Scopes say <em>what kind</em> of access (&quot;payments&quot;). RAR adds an <code>authorization_details</code> array that says{" "}
            <em>exactly what</em>: this amount, to this account. The user consents to that, and the token carries it, so the API
            can refuse anything else.
          </p>
          <pre className="text-xs bg-surface-sunken rounded p-2 overflow-x-auto" tabIndex={0} role="region" aria-label="RAR example">{RAR_EXAMPLE}</pre>
          <p>
            A server that supports it lists the types it accepts in <code>authorization_details_types_supported</code> and answers{" "}
            <code>invalid_authorization_details</code> to anything else.
          </p>
          <p className="text-xs" data-testid="mx-rar-status">
            <span className="font-medium">Your tenant: </span>
            {rar ? (rar.oauth2 || rar.legacy ? "advertises RAR types." : "doesn't advertise RAR on either endpoint. Use scopes, and keep amounts in the payment API.") : "not read yet."}
          </p>
          <Src href="https://www.rfc-editor.org/rfc/rfc9396">RFC 9396</Src>
        </div>
      </details>

      <details className="rounded-md border p-3" data-testid="mx-webauthn">
        <summary className="font-medium cursor-pointer">Passkeys: WebAuthn Level 3</summary>
        <div className="mt-2 space-y-2 text-sm">
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <span className="font-medium">Passkey autofill (conditional mediation).</span> The sign-in page calls{" "}
              <code>navigator.credentials.get</code> with <code>mediation: &quot;conditional&quot;</code> and marks the username field{" "}
              <code>autocomplete=&quot;username webauthn&quot;</code>. Saved passkeys then appear in the browser&apos;s autofill list.
            </li>
            <li>
              <span className="font-medium">Phone as a key (hybrid transport).</span> A QR code links a nearby phone, so a user can sign
              in on a borrowed laptop with the passkey on their phone.
            </li>
            <li>
              <span className="font-medium">Asking the browser first.</span> <code>PublicKeyCredential.getClientCapabilities()</code> says
              what this browser supports, so the page can show the right button.
            </li>
          </ul>
          <div className="text-xs" data-testid="mx-browser-caps">
            <span className="font-medium">This browser: </span>
            {caps.conditional === null && !caps.client ? (
              "doesn't report WebAuthn capabilities."
            ) : (
              <>
                passkey autofill {caps.conditional ? "available" : "not available"}
                {shown.length > 0 && <>; {shown.map((k) => `${k} ${caps.client![k] ? "yes" : "no"}`).join(", ")}</>}.
              </>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Verify&apos;s own passkey sign-in pages come from IBM. This explains what to ask for and test, not a setting in this tool.
          </p>
          <Src href="https://www.w3.org/TR/webauthn-3/">W3C WebAuthn Level 3</Src>
        </div>
      </details>

      <details className="rounded-md border p-3" data-testid="mx-ssf">
        <summary className="font-medium cursor-pointer">Shared Signals and CAEP: signing users out everywhere</summary>
        <div className="mt-2 space-y-2 text-sm">
          <p>
            Tokens are checked when issued. If a user is fired at 10:00, a token issued at 09:55 still works until it expires. With the
            Shared Signals Framework, a transmitter sends signed events (Security Event Tokens, RFC 8417) to receivers, which act at
            once. CAEP defines the session and credential events:
          </p>
          <ul className="text-xs grid sm:grid-cols-2 gap-1">
            {CAEP_EVENTS.map(([id, text]) => (
              <li key={id}>
                <code>{id}</code>: {text}
              </li>
            ))}
          </ul>
          <p className="text-xs">
            A transmitter publishes <code>/.well-known/ssf-configuration</code>. The tested tenant had none, so this is background, not
            a Verify setting. Until then, short access-token lifetimes limit the window.
          </p>
          <div className="flex gap-3 flex-wrap">
            <Src href="https://openid.net/specs/openid-sharedsignals-framework-1_0.html">OpenID SSF 1.0</Src>
            <Src href="https://openid.net/specs/openid-caep-1_0.html">OpenID CAEP 1.0</Src>
          </div>
        </div>
      </details>
    </section>
  );
}

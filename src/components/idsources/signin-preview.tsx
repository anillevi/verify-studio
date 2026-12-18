"use client";

/** Sign-in page previews (end user and administrator) and review findings. */
import { KeyRound, QrCode, ShieldAlert } from "lucide-react";
import type { SignInView, SourceFinding } from "@/lib/idsources/review";

const SEV: Record<SourceFinding["severity"], string> = {
  high: "border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200",
  medium: "border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  low: "border-slate-300 bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-200",
  info: "border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200",
};

export function SignInPreview({ view }: { view: SignInView }) {
  const label = view.audience === "user" ? "End-user sign-in page" : "Administrator sign-in page";
  return (
    <section aria-label={label} data-testid={`ids-preview-${view.audience}`} className="rounded-lg border p-4 space-y-3">
      <h3 className="text-sm font-semibold">{label}</h3>
      {view.options.length === 0 ? (
        <p className="text-sm text-red-700 dark:text-red-400">No sign-in option. Nobody in this audience can sign in.</p>
      ) : (
        <ul className="space-y-2">
          {view.options.map((o) => (
            <li key={o.id} data-option={o.id} className="rounded-md border bg-muted/40 px-3 py-2 text-sm flex justify-between gap-2">
              <span>Sign in with {o.name}</span>
              <span className="text-xs text-muted-foreground">{o.category}{o.realm ? ` · ${o.realm}` : ""}</span>
            </li>
          ))}
        </ul>
      )}
      {view.defaultOption && (
        <p className="text-xs text-muted-foreground">
          Only one identity provider is enabled, so IBM makes {view.defaultOption.name} the default sign-in option.
        </p>
      )}
      {view.audience === "user" && (
        <p className="text-xs text-muted-foreground flex flex-wrap gap-3">
          <span className="inline-flex items-center gap-1">
            <KeyRound className="h-3.5 w-3.5" aria-hidden /> FIDO2 passkey sign-in: {view.fido ? "offered" : "not offered"}
          </span>
          <span className="inline-flex items-center gap-1">
            <QrCode className="h-3.5 w-3.5" aria-hidden /> QR code sign-in: {view.qr ? "offered" : "not offered"}
          </span>
        </p>
      )}
    </section>
  );
}

export function SourceFindings({ findings }: { findings: SourceFinding[] }) {
  if (!findings.length) return <p className="text-sm text-emerald-800 dark:text-emerald-300" data-testid="ids-findings">No findings.</p>;
  return (
    <ul className="space-y-2" data-testid="ids-findings">
      {findings.map((f, i) => (
        <li key={`${f.id}-${f.sourceId ?? i}`} data-finding={f.id} className={`rounded-md border p-3 text-sm ${SEV[f.severity]}`}>
          <p className="font-medium flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <ShieldAlert className="h-4 w-4" aria-hidden />
              <span className="uppercase text-[11px] tracking-wide">{f.severity}</span>
            </span>
            {f.title}
          </p>
          <p className="mt-1">{f.detail}</p>
          <p className="mt-1 text-xs">Fix: {f.fix}</p>
        </li>
      ))}
    </ul>
  );
}

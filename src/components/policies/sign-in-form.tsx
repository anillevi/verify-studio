"use client";

/** Who is signing in: people presets plus editable signals. Pure UI; the engine runs in the parent. */
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { SimContext } from "@/lib/policy/types";

export interface SimForm {
  groups: string;
  realm: string;
  platform: string;
  compliance: string;
  ip: string;
  country: string;
  timeUtc: string;
  mfaAge: string;
  mdm: boolean;
  headers: string;
}

export const EMPTY_FORM: SimForm = { groups: "", realm: "cloudIdentityRealm", platform: "WINDOWS", compliance: "UNKNOWN", ip: "198.51.100.23", country: "", timeUtc: "", mfaAge: "", mdm: true, headers: "" };

export const PRESETS: { id: string; label: string; form: Partial<SimForm> }[] = [
  { id: "admin", label: "Elena (admin), at home", form: { groups: "grp-admins, grp-all", ip: "198.51.100.23" } },
  { id: "employee", label: "Marcus (employee), at home", form: { groups: "grp-sales, grp-all", ip: "198.51.100.40" } },
  { id: "contractor-office", label: "David (contractor), office", form: { groups: "grp-partner", ip: "10.20.8.14" } },
  { id: "contractor-away", label: "David (contractor), café", form: { groups: "grp-partner", ip: "203.0.113.77" } },
  { id: "phone", label: "Non-compliant Android", form: { groups: "grp-all", platform: "ANDROID", compliance: "NONCOMPLIANT" } },
];

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export function toContext(f: SimForm): SimContext {
  const context: Record<string, string[]> = {};
  if (f.platform) context.devicePlatform = [f.platform];
  if (f.compliance) context.deviceCompliance = [f.compliance];
  for (const line of f.headers.split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) context[line.slice(0, i).trim().toLowerCase()] = [line.slice(i + 1).trim()];
  }
  return {
    context,
    subject: { groupIds: list(f.groups), ...(f.realm ? { realmName: [f.realm] } : {}) },
    ip: f.ip || undefined,
    country: f.country || undefined,
    timeUtc: f.timeUtc || undefined,
    factorAgeSeconds: f.mfaAge === "" ? undefined : { anyFactor: Number(f.mfaAge) },
    subscriptions: f.mdm ? ["mdm.subscription"] : [],
  };
}

const PLATFORMS = ["", "IOS", "ANDROID", "OTHER_MOBILE", "MACOS", "WINDOWS", "OTHER_DESKTOP"];
const COMPLIANCE = ["", "COMPLIANT", "NONCOMPLIANT", "UNKNOWN"];
const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

export function SignInForm({ form, setForm }: { form: SimForm; setForm: (f: SimForm) => void }) {
  const set = (k: keyof SimForm) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className="space-y-3" data-testid="ps-form">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="People">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            data-testid={`ps-preset-${p.id}`}
            className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted"
            onClick={() => setForm({ ...EMPTY_FORM, mdm: form.mdm, ...p.form })}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="ps-groups">Group ids (groupIds)</Label>
          <Input id="ps-groups" value={form.groups} onChange={set("groups")} placeholder="grp-admins, grp-all" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-ip">IP address (IPv4)</Label>
          <Input id="ps-ip" value={form.ip} onChange={set("ip")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-platform">Device platform</Label>
          <select id="ps-platform" className={sel} value={form.platform} onChange={set("platform")}>
            {PLATFORMS.map((p) => <option key={p} value={p}>{p || "not sent"}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-compliance">Device compliance</Label>
          <select id="ps-compliance" className={sel} value={form.compliance} onChange={set("compliance")}>
            {COMPLIANCE.map((p) => <option key={p} value={p}>{p || "not sent"}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-realm">Realm (realmName)</Label>
          <Input id="ps-realm" value={form.realm} onChange={set("realm")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-country">Country (ISO alpha-3)</Label>
          <Input id="ps-country" value={form.country} onChange={set("country")} placeholder="AUS" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-time">Sign-in time (UTC)</Label>
          <Input id="ps-time" type="datetime-local" value={form.timeUtc} onChange={set("timeUtc")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-mfa-age">Seconds since last MFA (blank: none)</Label>
          <Input id="ps-mfa-age" inputMode="numeric" value={form.mfaAge} onChange={set("mfaAge")} />
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ps-headers">HTTP headers (name: value per line)</Label>
        <textarea id="ps-headers" className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs" rows={2} value={form.headers} onChange={set("headers")} />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.mdm} onChange={(e) => setForm({ ...form, mdm: e.target.checked })} data-testid="ps-mdm" />
        Tenant has the Device Management subscription (mdm.subscription)
      </label>
    </div>
  );
}

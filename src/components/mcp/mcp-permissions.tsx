"use client";

/**
 * MCP permissions and audit (Phase 6.2). Live tenants are off for AI agents until the
 * admin enables each one; personal-data tools are a second switch; tools can be turned
 * off for everyone. Only this page can change the policy (PUT /api/mcp/policy refuses
 * MCP clients). The audit lists argument names, never values.
 */
import { useState } from "react";
import { jsonOrThrow, useResource } from "@/hooks/use-resource";
import { ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { studioFetch } from "@/lib/studio-fetch";
import type { EntitlementNeed } from "@/lib/mcp/tools";
import { cn } from "@/lib/utils";

interface Grant {
  enabled: boolean;
  personalData: boolean;
  enabledAt?: string;
}
interface View {
  policy: { version: 1; tenants: Record<string, Grant>; disabledTools: string[] };
  tenants: { id: string; label: string; environment: string }[];
  tools: { name: string; title: string; personalData: boolean; tenantScoped: string; entitlements: EntitlementNeed[] }[];
  audit: { at: string; tool: string; tenantId?: string; outcome: string; code?: string; args: string[]; ms: number }[];
}

export function McpPermissions({ refreshKey }: { refreshKey: number }) {
  const { data: view, setData } = useResource(`mcp-policy:${refreshKey}`, (signal) =>
    studioFetch("/api/mcp/policy", { signal }).then((res) => jsonOrThrow<View>(res, "Couldn't read MCP permissions."))
  );
  const setView = (v: View) => setData(() => v);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (policy: View["policy"]) => {
    setSaving(true);
    setError(null);
    try {
      const res = await studioFetch("/api/mcp/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policy }),
      });
      const d = (await res.json().catch(() => ({}))) as View & { messageDescription?: string };
      if (!res.ok) setError(d.messageDescription ?? "Couldn't save.");
      else setView(d);
    } finally {
      setSaving(false);
    }
  };
  if (!view) return null;
  const { policy } = view;
  const setGrant = (id: string, g: Partial<Grant>) => {
    const cur = policy.tenants[id] ?? { enabled: false, personalData: false };
    void save({ ...policy, tenants: { ...policy.tenants, [id]: { ...cur, ...g } } });
  };
  const toggleTool = (name: string, on: boolean) =>
    void save({ ...policy, disabledTools: on ? policy.disabledTools.filter((n) => n !== name) : [...policy.disabledTools, name] });
  const label = (id?: string) => (id === "__demo__" ? "Practice tenant" : view.tenants.find((t) => t.id === id)?.label ?? (id ? "Unknown tenant" : "—"));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card data-testid="mcp-permissions">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden />
            What agents may reach <ConceptPopover term="mcp_tenant_grant" />
          </CardTitle>
          <CardDescription>Live tenants stay off until you enable them. Only this page can change these settings.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="font-normal py-1">Tenant</th>
                <th className="font-normal">Agents</th>
                <th className="font-normal">Personal data</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t">
                <td className="py-1.5">Practice tenant</td>
                <td colSpan={2} className="text-xs text-muted-foreground">Always on</td>
              </tr>
              {view.tenants.map((t) => {
                const g = policy.tenants[t.id] ?? { enabled: false, personalData: false };
                return (
                  <tr key={t.id} className="border-t" data-tenant-row={t.environment}>
                    <td className="py-1.5">
                      {t.label} <span className="text-xs text-muted-foreground">({t.environment})</span>
                    </td>
                    <td>
                      <label className="inline-flex items-center gap-1.5 text-xs">
                        <input type="checkbox" checked={g.enabled} disabled={saving} onChange={(e) => setGrant(t.id, { enabled: e.target.checked })} data-testid="mcp-tenant-enabled" />
                        {g.enabled ? "On" : "Off"}
                      </label>
                    </td>
                    <td>
                      <label className="inline-flex items-center gap-1.5 text-xs">
                        <input type="checkbox" checked={g.personalData} disabled={saving || !g.enabled} onChange={(e) => setGrant(t.id, { personalData: e.target.checked })} data-testid="mcp-tenant-pd" />
                        {g.personalData ? "Allowed" : "Off"}
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-semibold mb-1">Tools</legend>
            {view.tools.map((tool) => {
              const on = !policy.disabledTools.includes(tool.name);
              const need = tool.entitlements.filter((n) => !n.optional).map((n) => n.anyOf.join(" or "));
              return (
                <label key={tool.name} className="flex items-start gap-2 text-xs">
                  <input type="checkbox" className="mt-0.5" checked={on} disabled={saving} onChange={(e) => toggleTool(tool.name, e.target.checked)} data-testid={`mcp-tool-${tool.name}`} />
                  <span>
                    <span className="font-mono">{tool.name}</span>
                    {tool.personalData && <span className="ml-1 text-amber-800 dark:text-amber-300">personal data</span>}
                    {need.length > 0 && <span className="block text-muted-foreground">API client needs {need.join("; ")}</span>}
                  </span>
                </label>
              );
            })}
          </fieldset>
          {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{error}</p>}
        </CardContent>
      </Card>

      <Card data-testid="mcp-audit">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">MCP audit</CardTitle>
          <CardDescription>Every tool call, allowed or refused. Argument names only, never values.</CardDescription>
        </CardHeader>
        <CardContent>
          {view.audit.length === 0 ? (
            <p className="text-sm text-muted-foreground">No calls yet.</p>
          ) : (
            <div tabIndex={0} role="region" aria-label="MCP audit entries" className="max-h-80 overflow-y-auto">
              <ul className="space-y-1 text-xs">
                {view.audit.map((e, i) => (
                  <li key={`${e.at}-${i}`} className="border-b py-1" data-outcome={e.outcome} data-code={e.code ?? ""}>
                    <span className="text-muted-foreground">{new Date(e.at).toLocaleTimeString()}</span>{" "}
                    <span className="font-mono">{e.tool}</span> · {label(e.tenantId)} ·{" "}
                    <span className={cn("font-medium", e.outcome === "ok" ? "text-emerald-800 dark:text-emerald-300" : e.outcome === "refused" ? "text-amber-800 dark:text-amber-300" : "text-red-700 dark:text-red-400")}>
                      {e.outcome}
                    </span>
                    {e.code && <span className="font-mono"> {e.code}</span>}
                    {e.args.length > 0 && <span className="text-muted-foreground"> ({e.args.join(", ")})</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Info,
  Loader2,
  Lock,
  Play,
  Shield,
  Terminal,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { McpPermissions } from "@/components/mcp/mcp-permissions";

interface McpToolItem {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, { type: string; description: string; default?: unknown }>;
    required?: string[];
  };
}

export function McpServerConsole() {
  const { activeTenant, demoMode, experienceMode } = useStudio();

  const [tools, setTools] = useState<McpToolItem[]>([]);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [selectedToolName, setSelectedToolName] = useState<string>("verify_list_tenants");
  const [argsJson, setArgsJson] = useState<string>("{}");
  const [running, setRunning] = useState(false);
  const [lastRequest, setLastRequest] = useState<string>("");
  const [lastResponse, setLastResponse] = useState<string>("");
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [auditTick, setAuditTick] = useState(0);

  const effectiveTenantId = demoMode || !activeTenant ? "__demo__" : activeTenant.id;

  const buildDefaultArgs = useCallback(
    (tool: McpToolItem): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const [k, prop] of Object.entries(tool.inputSchema.properties ?? {})) {
        if (k === "tenantId") {
          out[k] = effectiveTenantId;
        } else if (k === "token") {
          out[k] = "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsImlzcyI6Imh0dHBzOi8vZGVtby52ZXJpZnkuaWJtLmNvbS9vaWRjL2VuZHBvaW50L2RlZmF1bHQifQ.demo";
        } else if (prop.default !== undefined) {
          out[k] = prop.default;
        }
      }
      return out;
    },
    [effectiveTenantId]
  );

  // Load MCP tools via real JSON-RPC tools/list
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch("/api/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        });
        const json = (await res.json()) as {
          result?: { tools?: McpToolItem[] };
        };
        if (mounted && res.ok && json.result?.tools) {
          setServerOnline(true);
          setTools(json.result.tools);
        } else if (mounted) {
          setServerOnline(false);
        }
      } catch {
        if (mounted) setServerOnline(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const selectedTool = useMemo(
    () => tools.find((t) => t.name === selectedToolName) ?? tools[0] ?? null,
    [tools, selectedToolName]
  );

  // A different tool (or tenant) fills in that tool's default arguments (adjust state during render).
  const [argsFor, setArgsFor] = useState<{ tool: McpToolItem | null; build: typeof buildDefaultArgs } | null>(null);
  if (selectedTool && (argsFor?.tool !== selectedTool || argsFor.build !== buildDefaultArgs)) {
    setArgsFor({ tool: selectedTool, build: buildDefaultArgs });
    setArgsJson(JSON.stringify(buildDefaultArgs(selectedTool), null, 2));
  }

  const runTool = async () => {
    if (!selectedTool) return;
    setRunning(true);
    setLastError(null);

    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = argsJson.trim() ? (JSON.parse(argsJson) as Record<string, unknown>) : {};
    } catch {
      setLastError("Arguments must be valid JSON.");
      setRunning(false);
      return;
    }

    const rpcPayload = {
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: {
        name: selectedTool.name,
        arguments: parsedArgs,
      },
    };
    setLastRequest(JSON.stringify(rpcPayload, null, 2));

    const started = performance.now();
    try {
      const res = await studioFetch("/api/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rpcPayload),
        verifyLabel: `MCP tools/call · ${selectedTool.name}`,
        demoMode: effectiveTenantId === "__demo__",
        tenantLabel:
          effectiveTenantId === "__demo__"
            ? "Demo Tenant"
            : activeTenant?.label ?? "Verify Tenant",
      });
      const json = await res.json();
      setLastLatencyMs(Math.round(performance.now() - started));
      setLastResponse(JSON.stringify(json, null, 2));
      setAuditTick((n) => n + 1);
    } catch (err) {
      setLastError(err instanceof Error ? err.message : "MCP request failed.");
    } finally {
      setRunning(false);
    }
  };

  const httpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        "verify-studio": {
          url: "http://localhost:10100/api/mcp",
          headers: {
            "x-verify-studio-token": "<contents of .verify-workbench/api-token>",
          },
        },
      },
    },
    null,
    2
  );

  const stdioConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        "verify-studio": {
          command: "node",
          args: ["/absolute/path/to/verify-studio/scripts/verify-mcp-stdio.mjs"],
          env: {
            VERIFY_STUDIO_MCP_URL: "http://localhost:10100/api/mcp",
            VERIFY_STUDIO_TOKEN_FILE: "/absolute/path/to/verify-studio/.verify-workbench/api-token",
          },
        },
      },
    },
    null,
    2
  );

  const copySnippet = async (key: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Cpu className="h-4 w-4" />
            <span>AI agent integration · Model Context Protocol</span>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            Local MCP Server for AI Agents
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Let AI coding assistants (Antigravity, Cursor, Claude, VS Code) inspect IBM Security
            Verify apps, attributes, audit events, posture scores and tokens over MCP 2025-11-25.
            Read-only tools, live tenants off until you enable them, every call audited.
          </p>
        </div>

        <div
          className={cn(
            "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium shrink-0",
            serverOnline
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
          )}
        >
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              serverOnline ? "bg-emerald-500" : "bg-amber-500"
            )}
          />
          {serverOnline
            ? `MCP server online · ${tools.length} read-only tools`
            : "Checking MCP endpoint..."}
        </div>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">Zero-secret security boundary for AI troubleshooting</p>
            <p>
              Instead of pasting IBM Verify API secrets or bearer tokens into an AI chat, point your
              agent to <code className="font-mono">http://localhost:10100/api/mcp</code>. Verify
              Studio gets the tenant token inside its own server process and returns read-only JSON.
              Give the tenant&apos;s API client read entitlements only: tool hints don&apos;t stop
              anything, entitlements do.
            </p>
          </div>
        </div>
      ) : null}

      {/* Security Guarantees + Client Config */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-500" />
              Security boundary
              <ConceptPopover term="mcp_readonly_boundary" />
            </CardTitle>
            <CardDescription>Hard-enforced inside /api/mcp</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-[13px]">
            {[
              {
                title: "Read-only tools",
                desc: `All ${tools.length || 7} tools only read. Their readOnlyHint is a hint for clients; the server has no write tools at all.`,
              },
              {
                title: "Zero secret leakage",
                desc: "Client secrets stay encrypted in .verify-workbench/tenants.json and never enter MCP tool output.",
              },
              {
                title: "Localhost transport",
                desc: "Loopback only: other Hosts get 421 and foreign Origins 403. Clients need the local token.",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-md border border-border bg-surface-sunken p-2.5 space-y-0.5"
              >
                <div className="font-medium text-foreground flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  {item.title}
                </div>
                <p className="text-xs text-muted-foreground">{item.desc}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Terminal className="h-4 w-4 text-primary" />
              Connect your AI client
            </CardTitle>
            <CardDescription>
              Copy either the Streamable HTTP endpoint or the zero-dependency stdio bridge config.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="http" className="space-y-3">
              <TabsList>
                <TabsTrigger value="http">Streamable HTTP (recommended)</TabsTrigger>
                <TabsTrigger value="stdio">Stdio bridge (Claude Desktop / CLI)</TabsTrigger>
              </TabsList>

              <TabsContent value="http" className="space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Endpoint: <code className="font-mono text-foreground">http://localhost:10100/api/mcp</code>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void copySnippet("http", httpConfigSnippet)}
                  >
                    {copiedKey === "http" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === "http" ? "Copied" : "Copy JSON"}
                  </Button>
                </div>
                <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                  {httpConfigSnippet}
                </pre>
              </TabsContent>

              <TabsContent value="stdio" className="space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Command: <code className="font-mono text-foreground">npm run mcp:stdio</code>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void copySnippet("stdio", stdioConfigSnippet)}
                  >
                    {copiedKey === "stdio" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === "stdio" ? "Copied" : "Copy JSON"}
                  </Button>
                </div>
                <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto">
                  {stdioConfigSnippet}
                </pre>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>

      {/* Interactive MCP Tool Playground */}
      <McpPermissions refreshKey={auditTick} />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Interactive MCP Tool Playground</CardTitle>
          <CardDescription>
            Invoke any registered MCP tool via real JSON-RPC 2.0 (<code className="font-mono">POST /api/mcp</code>) against{" "}
            <strong>{effectiveTenantId === "__demo__" ? "Demo Tenant" : activeTenant?.label}</strong>.
          </CardDescription>
          <GuidedCallout title="How AI coding agents chain these tools">
            When you ask an AI assistant &ldquo;Why is login failing on my Verify tenant?&rdquo;,
            it calls <code className="font-mono">verify_list_tenants</code> to discover your
            tenantId, then chains{" "}
            <code className="font-mono">verify_list_applications</code> and{" "}
            <code className="font-mono">verify_query_audit_events</code>—without ever seeing a
            single client secret.
          </GuidedCallout>
        </CardHeader>
        <CardContent className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Tool selector list */}
          <div className="lg:col-span-5 space-y-2" data-testid="mcp-tools">
            {tools.map((tool) => {
              const selected = tool.name === selectedTool?.name;
              return (
                <button
                  key={tool.name}
                  type="button"
                  data-tool={tool.name}
                  onClick={() => setSelectedToolName(tool.name)}
                  className={cn(
                    "w-full text-left rounded-lg border p-3 transition-colors duration-150 cursor-pointer space-y-1",
                    selected
                      ? "border-2 border-[var(--border-selected)] bg-[var(--surface-selected)]"
                      : "border-border bg-card hover:bg-secondary/50"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px] font-semibold text-foreground">
                      {tool.name}
                    </span>
                    {selected ? (
                      <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                    ) : (
                      <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                        read-only
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {tool.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Tool runner & JSON-RPC inspector */}
          <div className="lg:col-span-7 space-y-4 min-w-0">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">
                  Tool arguments (JSON)
                </label>
                <Button size="sm" onClick={() => void runTool()} disabled={running || !selectedTool} data-testid="mcp-run">
                  {running ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {running ? "Executing tools/call..." : "Run MCP tool"}
                </Button>
              </div>
              <Textarea
                aria-label="Tool arguments (JSON)"
                data-testid="mcp-args"
                value={argsJson}
                onChange={(e) => setArgsJson(e.target.value)}
                rows={4}
                className="font-mono text-xs bg-surface-sunken"
              />
              {lastError ? (
                <div className="text-xs text-destructive">{lastError}</div>
              ) : null}
            </div>

            {lastResponse ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    JSON-RPC 2.0 Response
                    {lastLatencyMs !== null ? ` · ${lastLatencyMs} ms` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copySnippet("mcp-resp", lastResponse)}
                    className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === "mcp-resp" ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    Copy response
                  </button>
                </div>
                <pre tabIndex={0} role="region" aria-label="MCP response" data-testid="mcp-response" className="rounded-lg border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto max-h-96">
                  {lastResponse}
                </pre>

                {lastRequest ? (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-muted-foreground hover:text-foreground font-medium">
                      View raw JSON-RPC request envelope
                    </summary>
                    <pre className="mt-2 rounded-lg border border-border bg-surface-sunken p-3 font-mono text-foreground overflow-x-auto">
                      {lastRequest}
                    </pre>
                  </details>
                ) : null}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                Select any tool on the left and click <strong>Run MCP tool</strong> to send a live
                JSON-RPC 2.0 <code className="font-mono">tools/call</code> request to{" "}
                <code className="font-mono">/api/mcp</code>.
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

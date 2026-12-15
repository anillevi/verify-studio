"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  FileCode2,
  FileSearch,
  GitCompareArrows,
  Globe,
  Info,
  Loader2,
  Radio,
  Server,
  ShieldCheck,
  Upload,
  Wand2,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProtocolSequenceDiagram } from "@/components/xray/protocol-sequence-diagram";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import {
  analyzeHarDocument,
  buildHopSanitizedCurl,
  buildIncidentBriefMarkdown,
  compareHarAgainstLiveApp,
  sanitizeHarDocument,
  VERIFY_DOMAIN_LABELS,
  type HarAuthHop,
  type HarAutopsyReport,
  type HarDocument,
  type VerifyApiDomain,
} from "@/lib/har-analyzer";
import { buildSampleHar, type SampleHarId } from "@/lib/har-samples";
import {
  computeHarTimeWindow,
  correlateHarWithVerifyEvents,
  type HarEventCorrelationSummary,
} from "@/lib/har-event-correlator";
import { studioFetch } from "@/lib/studio-fetch";
import type {
  VerifyApplicationSummary,
  VerifyAuditEvent,
  XRayDiagnostic,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export function HarAutopsy() {
  const router = useRouter();
  const { activeTenant, demoMode, safeMode, dispatchHandoff } = useStudio();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [rawHar, setRawHar] = useState<HarDocument | null>(null);
  const [report, setReport] = useState<HarAutopsyReport | null>(null);
  const [runKey, setRunKey] = useState("");
  const [selectedHopId, setSelectedHopId] = useState<string | null>(null);
  const [sanitizedExported, setSanitizedExported] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Timeline domain & error filters
  const [domainFilter, setDomainFilter] = useState<"all" | VerifyApiDomain>("all");
  const [errorsOnly, setErrorsOnly] = useState(false);

  // Live tenant apps for config cross-check
  const [tenantApps, setTenantApps] = useState<VerifyApplicationSummary[]>([]);
  const [compareAppId, setCompareAppId] = useState<string>("__none__");

  // Decoded SAML XML cache for selected hop
  const [decodedSamlMap, setDecodedSamlMap] = useState<Record<string, string>>({});
  const [decodingSaml, setDecodingSaml] = useState(false);

  // Verify Server Event Correlator (/v1.0/events) state
  const [eventWindowMode, setEventWindowMode] = useState<"har-2m" | "har-15m" | "last-24h">("har-2m");
  const [fetchingEvents, setFetchingEvents] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [correlation, setCorrelation] = useState<HarEventCorrelationSummary | null>(null);
  const [eventsSourceDemo, setEventsSourceDemo] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadApps() {
      if (!activeTenant) {
        setTenantApps([]);
        return;
      }
      try {
        const qs = demoMode
          ? "demoMode=true"
          : `tenantId=${encodeURIComponent(activeTenant.id)}`;
        const res = await studioFetch(`/api/verify/applications?${qs}`, {
          cache: "no-store",
          verifyLabel: "GET /v1.0/applications (HAR diff)",
          demoMode,
          safeMode,
          tenantLabel: activeTenant.label,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setTenantApps((data.applications ?? []) as VerifyApplicationSummary[]);
        }
      } catch {}
    }
    void loadApps();
    return () => {
      cancelled = true;
    };
  }, [activeTenant, demoMode, safeMode]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {}
  };

  const ingestHarObject = useCallback(
    (harObj: HarDocument, filename: string) => {
      setParseError(null);
      setDecodedSamlMap({});
      setSanitizedExported(false);
      setDomainFilter("all");
      setErrorsOnly(false);
      setCorrelation(null);
      setEventsError(null);

      if (!harObj?.log || !Array.isArray(harObj.log.entries)) {
        setParseError(
          "Invalid HAR file format. Expected a standard JSON HAR document with log.entries[]."
        );
        return;
      }

      const analyzed = analyzeHarDocument(harObj, filename, activeTenant?.tenantUrl);
      setRawHar(harObj);
      setReport(analyzed);
      setRunKey(String(Date.now()));

      const firstErr = analyzed.hops.find((h) => h.isError) ?? analyzed.hops[0];
      setSelectedHopId(firstErr?.id ?? null);
    },
    [activeTenant?.tenantUrl]
  );

  useEffect(() => {
    if (!report || tenantApps.length === 0) return;
    const matched = tenantApps.find(
      (a) =>
        (report.scenario.clientId && a.clientId === report.scenario.clientId) ||
        (report.scenario.samlAcsUrl && a.acsUrl === report.scenario.samlAcsUrl)
    );
    if (matched) {
      setCompareAppId(matched.id);
    } else if (compareAppId === "__none__" && tenantApps[0]) {
      setCompareAppId(tenantApps[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, tenantApps]);

  const handleFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as HarDocument;
      ingestHarObject(parsed, file.name);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Could not parse "${file.name}": ${err.message}`
          : "Could not parse HAR file as JSON."
      );
    }
  };

  const handleLoadSample = (sampleId: SampleHarId) => {
    const { filename, har } = buildSampleHar(sampleId);
    ingestHarObject(har, filename);
  };

  const handleExportSanitized = () => {
    if (!rawHar || !report) return;
    const clean = sanitizeHarDocument(rawHar);
    const blob = new Blob([JSON.stringify(clean, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = report.filename.replace(/\.har$/i, "") + ".sanitized.har";
    a.click();
    URL.revokeObjectURL(url);
    setSanitizedExported(true);
  };

  const handleCopyIncidentBrief = () => {
    if (!report) return;
    void copyText("brief", buildIncidentBriefMarkdown(report, correlation?.correlated));
  };

  const handleCorrelateEvents = async () => {
    if (!report) return;
    setFetchingEvents(true);
    setEventsError(null);
    try {
      const now = Date.now();
      let fromMs: number;
      let toMs: number;

      if (eventWindowMode === "last-24h") {
        toMs = now;
        fromMs = now - 24 * 60 * 60 * 1000;
      } else {
        const pad = eventWindowMode === "har-15m" ? 15 : 2;
        const win = computeHarTimeWindow(report, pad);
        fromMs = win.fromMs;
        toMs = win.toMs;
      }

      const qs = new URLSearchParams({
        from: String(Math.floor(fromMs)),
        to: String(Math.floor(toMs)),
        size: "100",
      });
      if (demoMode || !activeTenant) {
        qs.set("demoMode", "true");
      } else {
        qs.set("tenantId", activeTenant.id);
      }

      const res = await studioFetch(`/api/verify/events?${qs.toString()}`, {
        cache: "no-store",
        verifyLabel: "GET /v1.0/events (HAR Correlator)",
        demoMode: demoMode || !activeTenant,
        safeMode,
        tenantLabel: activeTenant?.label,
      });
      const data = await res.json();
      if (!res.ok) {
        setEventsError(
          `${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription || "Failed to fetch Verify audit events"}`
        );
        setCorrelation(null);
        return;
      }

      const events = (data.events ?? []) as VerifyAuditEvent[];
      setEventsSourceDemo(Boolean(data.isDemo));
      setCorrelation(correlateHarWithVerifyEvents(report, events));
    } catch (err) {
      setEventsError(err instanceof Error ? err.message : "Network error fetching Verify events");
    } finally {
      setFetchingEvents(false);
    }
  };

  const filteredHops = useMemo(() => {
    if (!report) return [];
    return report.hops.filter((h) => {
      if (domainFilter !== "all" && h.domain !== domainFilter) return false;
      if (errorsOnly && !h.isError) return false;
      return true;
    });
  }, [report, domainFilter, errorsOnly]);

  const selectedHop: HarAuthHop | null = useMemo(() => {
    if (!report) return null;
    return (
      filteredHops.find((h) => h.id === selectedHopId) ??
      report.hops.find((h) => h.id === selectedHopId) ??
      filteredHops[0] ??
      report.hops[0] ??
      null
    );
  }, [report, filteredHops, selectedHopId]);

  const selectedHopCurl = useMemo(
    () => (selectedHop ? buildHopSanitizedCurl(selectedHop) : ""),
    [selectedHop]
  );

  const selectedCompareApp = useMemo(
    () => tenantApps.find((a) => a.id === compareAppId) ?? null,
    [tenantApps, compareAppId]
  );

  const liveDiffItems = useMemo(() => {
    if (!report || !selectedCompareApp) return [];
    if (report.scenario.protocol !== "oidc" && report.scenario.protocol !== "saml") return [];
    return compareHarAgainstLiveApp(report.scenario, selectedCompareApp);
  }, [report, selectedCompareApp]);

  const handleDecodeSamlHop = async (hop: HarAuthHop) => {
    const payload = hop.params.SAMLResponse || hop.params.SAMLRequest;
    if (!payload) return;
    setDecodingSaml(true);
    try {
      const res = await fetch("/api/har/decode-saml", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload }),
      });
      const data = await res.json();
      if (res.ok && data.xml) {
        setDecodedSamlMap((prev) => ({ ...prev, [hop.id]: data.xml }));
      }
    } finally {
      setDecodingSaml(false);
    }
  };

  const handleInspectCapturedInXRay = () => {
    if (!report) return;
    const raw =
      report.scenario.capturedSamlResponse ||
      report.scenario.capturedIdToken ||
      report.scenario.capturedAccessToken;
    if (!raw) return;
    dispatchHandoff({
      kind: "token-to-xray",
      rawToken: raw,
      fromModule: "har-autopsy",
    });
    router.push("/xray");
  };

  const handleRerunInXRay = () => {
    if (!report) return;
    dispatchHandoff({
      kind: "app-to-xray",
      appName: `HAR Replay (${report.scenario.clientId?.slice(0, 10) ?? "OIDC"})`,
      clientId: report.scenario.clientId,
      protocol: report.scenario.protocol === "saml" ? "saml" : "oidc",
      scopes:
        report.scenario.scopes.length > 0
          ? report.scenario.scopes
          : ["openid", "profile", "email"],
      fromModule: "har-autopsy",
    });
    router.push("/xray");
  };

  const handleCloneToWizard = () => {
    if (!report) return;
    const isSaml = report.scenario.protocol === "saml";
    const cleanRedirect = report.scenario.redirectUri?.replace(/\/+$/, "");
    dispatchHandoff({
      kind: "har-to-wizard",
      protocol: isSaml ? "saml" : "oidc",
      appName: isSaml ? "HAR Repro SAML App" : "HAR Repro OIDC App",
      redirectUris: cleanRedirect
        ? [cleanRedirect, "http://localhost:10100/api/xray/callback"]
        : ["http://localhost:10100/api/xray/callback"],
      scopes:
        report.scenario.scopes.length > 0
          ? report.scenario.scopes
          : ["openid", "profile", "email"],
      requirePkce: true,
      acsUrl: report.scenario.samlAcsUrl,
      fromModule: "har-autopsy",
    });
    router.push("/wizard");
  };

  const hasCapturedArtifact = Boolean(
    report?.scenario.capturedSamlResponse ||
      report?.scenario.capturedIdToken ||
      report?.scenario.capturedAccessToken
  );

  const showSsoActions =
    hasCapturedArtifact ||
    report?.scenario.protocol === "oidc" ||
    report?.scenario.protocol === "saml";

  return (
    <div className="space-y-6">
      {/* Borderless Architectural Masthead */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-1">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-tight text-foreground">
            Verify HAR Autopsy
          </h1>
          <p className="text-sm text-muted-foreground max-w-[66ch]">
            Drop any customer <code className="font-mono text-foreground">.har</code> file locally
            to inspect all IBM Verify SaaS API domains (SSO, MFA, SCIM Directory, Apps, Policies &amp;
            Flows, Branding), redact secrets, and generate triage briefs.
          </p>
        </div>

        {/* Sample Scenario Selector */}
        <div className="w-full sm:w-[290px] shrink-0">
          <Select
            value=""
            onValueChange={(val) => {
              if (
                val === "redirect-pkce-fail" ||
                val === "entitlement-denied" ||
                val === "saml-captured" ||
                val === "mfa-polling-timeout" ||
                val === "scim-admin-errors"
              ) {
                handleLoadSample(val);
              }
            }}
          >
            <SelectTrigger className="bg-card border-border-strong text-[13px]">
              <SelectValue placeholder="Load sample customer HAR..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="redirect-pkce-fail">
                SSO: OIDC Redirect URI &amp; PKCE failure
              </SelectItem>
              <SelectItem value="entitlement-denied">
                SSO: Verify entitlement access denied
              </SelectItem>
              <SelectItem value="saml-captured">
                SSO: SAML 2.0 AWS login + assertion
              </SelectItem>
              <SelectItem value="mfa-polling-timeout">
                MFA: Push polling loop + timeout &amp; latency
              </SelectItem>
              <SelectItem value="scim-admin-errors">
                REST APIs: SCIM 409, Apps 403 &amp; Flows 429
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".har,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = "";
        }}
      />

      {/* Drop Zone OR Loaded Telemetry Strip */}
      {!report ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFile(f);
          }}
          className={cn(
            "rounded-lg border-2 border-dashed p-10 text-center space-y-4 transition-colors duration-150",
            dragging
              ? "border-primary bg-primary/10"
              : "border-border-strong bg-surface-sunken"
          )}
        >
          <FileSearch className="h-9 w-9 text-primary mx-auto" />
          <div className="space-y-1.5 max-w-xl mx-auto">
            <h2 className="text-[17px] font-semibold text-foreground">
              Drop a customer .har trace here
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Parsed 100% locally in your browser across all 6 IBM Verify SaaS API domains. Static
              browser assets and noisy MFA/QR polling loops are collapsed automatically.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <Button onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" />
              Select .har file
            </Button>
          </div>
          <GuidedCallout title="Tip for collecting customer HARs" className="max-w-xl mx-auto text-left">
            Ask customers to open DevTools → Network, check{" "}
            <strong className="text-foreground">Preserve log</strong>, reproduce the issue across
            SSO, MFA, or the Verify Admin Console, and click{" "}
            <strong className="text-foreground">Export HAR</strong>.
          </GuidedCallout>
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-surface-sunken px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap text-sm">
              <FileCode2 className="h-4 w-4 text-primary shrink-0" />
              <span className="font-semibold text-foreground truncate">{report.filename}</span>
              <span className="text-xs font-mono text-muted-foreground tabular-nums">
                {report.totalEntries} requests → {report.hops.length} Verify hops (
                {report.filteredNoiseCount} static filtered
                {report.scenario.collapsedPollsCount > 0
                  ? `, ${report.scenario.collapsedPollsCount} polls collapsed`
                  : ""}
                )
              </span>
            </div>
            <div className="flex items-center gap-3 flex-wrap text-xs text-muted-foreground">
              <span>
                Domains:{" "}
                <strong className="text-foreground">
                  {report.scenario.domainsObserved
                    .map((d) => VERIFY_DOMAIN_LABELS[d])
                    .join(", ") || "None"}
                </strong>
              </span>
              {report.scenario.verifyHost ? (
                <span>
                  Tenant:{" "}
                  <code className="font-mono text-foreground">{report.scenario.verifyHost}</code>
                </span>
              ) : null}
              {report.scenario.correlationIds.length > 0 ? (
                <span className="tabular-nums inline-flex items-center gap-1">
                  Correlation IDs:{" "}
                  <strong className="text-foreground">
                    {report.scenario.correlationIds.length}
                  </strong>
                  <ConceptPopover term="correlation_id" />
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <Button variant="outline" size="sm" onClick={handleCopyIncidentBrief}>
              {copiedKey === "brief" ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <ClipboardList className="h-3.5 w-3.5" />
              )}
              {copiedKey === "brief" ? "Brief copied" : "Copy incident brief"}
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportSanitized}>
              {sanitizedExported ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {sanitizedExported ? "Sanitized HAR saved" : "Export sanitized HAR"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              Load another
            </Button>
          </div>
        </div>
      )}

      {parseError ? (
        <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3.5 text-[13px] text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {parseError}
        </div>
      ) : null}

      {/* Autopsy Results Workspace */}
      {report ? (
        <>
          <ProtocolSequenceDiagram steps={report.traceSteps} runKey={runKey} />

          {/* Split Forensic Bench */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT (7 cols): Findings + Live Config Diff + Domain-Filtered Timeline */}
            <div className="xl:col-span-7 space-y-6 min-w-0">
              {/* 1. Universal + Domain Autopsy Findings */}
              <section className="space-y-3">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  Autopsy findings ({report.diagnostics.length})
                </h2>
                <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
                  {report.diagnostics.map((d) => (
                    <AutopsyFindingRow key={d.id} diagnostic={d} />
                  ))}
                </div>
              </section>

              {/* 1B. HAR + IBM Verify Server Audit Event Correlator (GET /v1.0/events) */}
              <section className="rounded-lg border border-border bg-surface-sunken p-4 sm:p-5 space-y-4">
                <div className="space-y-3">
                  <div className="space-y-1">
                    <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
                      <Server className="h-4 w-4 text-emerald-500" />
                      Verify server audit event correlator
                      <ConceptPopover term="server_event_stitching" />
                    </h2>
                    <p className="text-[13px] text-muted-foreground leading-relaxed">
                      Query <code className="font-mono text-foreground">GET /v1.0/events</code> on{" "}
                      <strong className="text-foreground">
                        {activeTenant?.label ?? "Demo tenant"}
                      </strong>{" "}
                      to stitch server-side IdP decisions directly onto these browser HAR hops.
                    </p>
                    <GuidedCallout title="Why stitch browser HARs with server events">
                      Browser HAR captures only show the HTTP status returned to the user (often a
                      generic 400 or 403). Pulling Verify&apos;s server audit log reveals the exact
                      backend policy or entitlement denial—and repetitive MFA polling calls are
                      collapsed automatically{" "}
                      <ConceptPopover term="mfa_polling_collapse" />.
                    </GuidedCallout>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Select
                      value={eventWindowMode}
                      onValueChange={(v) =>
                        setEventWindowMode(v as "har-2m" | "har-15m" | "last-24h")
                      }
                    >
                      <SelectTrigger className="h-8 w-[165px] text-xs bg-card">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="har-2m">HAR window (±2 min)</SelectItem>
                        <SelectItem value="har-15m">HAR window (±15 min)</SelectItem>
                        <SelectItem value="last-24h">Last 24h on tenant</SelectItem>
                      </SelectContent>
                    </Select>

                    <Button
                      size="sm"
                      onClick={() => void handleCorrelateEvents()}
                      disabled={fetchingEvents}
                    >
                      {fetchingEvents ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Server className="h-3.5 w-3.5" />
                      )}
                      Fetch &amp; correlate events
                    </Button>
                  </div>
                </div>

                {eventsError ? (
                  <div className="rounded-md border border-red-500/35 bg-red-500/10 p-3 text-[13px] text-red-700 dark:text-red-300 flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{eventsError}</span>
                  </div>
                ) : null}

                {correlation ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        Fetched <strong className="text-foreground tabular-nums">{correlation.fetchedCount}</strong>{" "}
                        {eventsSourceDemo ? "demo" : "live"} Verify events ·{" "}
                        <strong className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                          {correlation.correlated.filter((c) => c.confidence === "exact" || c.confidence === "strong").length}
                        </strong>{" "}
                        exact/strong matches
                      </span>
                    </div>

                    <Tabs defaultValue="matched">
                      <TabsList>
                        <TabsTrigger value="matched">
                          Matched server events ({correlation.correlated.length})
                        </TabsTrigger>
                        <TabsTrigger value="stitched">
                          Stitched client ↔ server timeline ({correlation.stitched.length})
                        </TabsTrigger>
                      </TabsList>

                      <TabsContent value="matched">
                        {correlation.correlated.length === 0 ? (
                          <div className="rounded-md border border-border bg-card p-6 text-center text-[13px] text-muted-foreground">
                            No Verify audit events were returned for this time window. Try switching
                            to <strong className="text-foreground">Last 24h on tenant</strong>.
                          </div>
                        ) : (
                          <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden max-h-[420px] overflow-y-auto">
                            {correlation.correlated.slice(0, 20).map((item) => (
                              <div
                                key={item.event.id}
                                className={cn(
                                  "p-3.5 border-l-[3px] space-y-1.5 text-[13px]",
                                  item.confidence === "exact"
                                    ? "border-l-emerald-500"
                                    : item.confidence === "strong"
                                      ? "border-l-primary"
                                      : item.event.result === "failure"
                                        ? "border-l-red-500"
                                        : "border-l-transparent"
                                )}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Badge
                                      variant={
                                        item.confidence === "exact"
                                          ? "success"
                                          : item.confidence === "strong"
                                            ? "info"
                                            : "secondary"
                                      }
                                      className="capitalize"
                                    >
                                      {item.confidence} match
                                    </Badge>
                                    <span className="font-mono text-xs font-semibold text-foreground">
                                      {item.event.type}
                                      {item.event.subtype ? ` / ${item.event.subtype}` : ""}
                                    </span>
                                    <Badge
                                      variant={
                                        item.event.result === "failure"
                                          ? "destructive"
                                          : item.event.result === "success"
                                            ? "success"
                                            : "secondary"
                                      }
                                    >
                                      {item.event.result}
                                    </Badge>
                                  </div>
                                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                    {new Date(item.event.timeMs).toLocaleTimeString()}
                                  </span>
                                </div>

                                {item.event.cause ? (
                                  <p className="text-foreground/90 leading-relaxed text-xs break-words">
                                    {item.event.cause}
                                  </p>
                                ) : null}

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                  <span>
                                    <strong className="text-foreground">Signals:</strong>{" "}
                                    {item.reasons.join(" · ")}
                                  </span>
                                  {item.event.username ? (
                                    <span>
                                      User: <code className="font-mono text-foreground">{item.event.username}</code>
                                    </span>
                                  ) : null}
                                  {item.event.location || item.event.ip ? (
                                    <span>
                                      Origin: {item.event.location ? `${item.event.location} ` : ""}
                                      {item.event.ip ? `(${item.event.ip})` : ""}
                                    </span>
                                  ) : null}
                                </div>

                                <details className="text-xs pt-0.5">
                                  <summary className="cursor-pointer text-primary font-medium">
                                    Inspect raw Verify event payload
                                  </summary>
                                  <pre className="mt-2 rounded bg-surface-terminal text-surface-terminal-foreground border border-[#24324d] p-2.5 text-[11px] font-mono overflow-x-auto max-h-[180px]">
                                    <code>{JSON.stringify(item.event, null, 2)}</code>
                                  </pre>
                                </details>
                              </div>
                            ))}
                          </div>
                        )}
                      </TabsContent>

                      <TabsContent value="stitched">
                        <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden max-h-[420px] overflow-y-auto">
                          {correlation.stitched.map((row) =>
                            row.kind === "har-hop" ? (
                              <div
                                key={row.id}
                                onClick={() => setSelectedHopId(row.hop.id)}
                                className="p-3 border-l-[3px] border-l-primary flex items-start justify-between gap-3 hover:bg-secondary/40 cursor-pointer text-xs"
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  <Globe className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                                  <div className="min-w-0">
                                    <div className="font-semibold text-foreground">
                                      Browser HAR · Hop #{row.hop.index}: {row.hop.label}
                                    </div>
                                    <div className="font-mono text-muted-foreground truncate">
                                      {row.hop.method} {row.hop.path} → HTTP {row.hop.status}
                                    </div>
                                  </div>
                                </div>
                                <span className="font-mono text-muted-foreground shrink-0 tabular-nums">
                                  {new Date(row.timeMs).toLocaleTimeString()}
                                </span>
                              </div>
                            ) : (
                              <div
                                key={row.id}
                                className={cn(
                                  "p-3 border-l-[3px] flex items-start justify-between gap-3 bg-surface-sunken/70 text-xs",
                                  row.correlated.event.result === "failure"
                                    ? "border-l-red-500"
                                    : "border-l-emerald-500"
                                )}
                              >
                                <div className="flex items-start gap-2 min-w-0">
                                  <Server className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="font-semibold text-foreground">
                                      Verify Server · {row.correlated.event.type}
                                      {row.correlated.event.subtype
                                        ? ` / ${row.correlated.event.subtype}`
                                        : ""}{" "}
                                      ({row.correlated.event.result})
                                    </div>
                                    {row.correlated.event.cause ? (
                                      <div className="text-muted-foreground">
                                        {row.correlated.event.cause}
                                      </div>
                                    ) : null}
                                  </div>
                                </div>
                                <span className="font-mono text-muted-foreground shrink-0 tabular-nums">
                                  {new Date(row.timeMs).toLocaleTimeString()}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      </TabsContent>
                    </Tabs>
                  </div>
                ) : null}
              </section>

              {/* 2. Live Tenant Config Cross-Check (when OIDC/SAML detected) */}
              {tenantApps.length > 0 &&
              (report.scenario.protocol === "oidc" || report.scenario.protocol === "saml") ? (
                <section className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GitCompareArrows className="h-4 w-4 text-primary" />
                      <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                        Compare against live Verify app
                      </h2>
                    </div>
                    <Select value={compareAppId} onValueChange={setCompareAppId}>
                      <SelectTrigger className="h-8 w-full sm:w-[260px] text-xs bg-card">
                        <SelectValue placeholder="Choose Verify app to diff..." />
                      </SelectTrigger>
                      <SelectContent>
                        {tenantApps.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name} ({a.protocol.toUpperCase()})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {liveDiffItems.length > 0 ? (
                    <div className="border-y border-border bg-card/50 overflow-x-auto">
                      <table className="w-full text-[13px]">
                        <thead>
                          <tr className="border-b border-border bg-surface-sunken text-left text-muted-foreground">
                            <th className="py-2 pl-3 pr-2 font-medium">Setting</th>
                            <th className="py-2 px-2 font-medium">Observed in HAR</th>
                            <th className="py-2 px-2 font-medium">Configured in Verify</th>
                            <th className="py-2 pl-2 pr-3 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {liveDiffItems.map((item) => (
                            <tr key={item.id} className="align-top">
                              <td className="py-2.5 pl-3 pr-2 font-medium text-foreground whitespace-nowrap">
                                {item.field}
                              </td>
                              <td className="py-2.5 px-2 font-mono text-xs break-all text-foreground">
                                {item.harValue}
                              </td>
                              <td className="py-2.5 px-2 font-mono text-xs break-all text-muted-foreground">
                                {item.liveValue}
                              </td>
                              <td className="py-2.5 pl-2 pr-3">
                                <Badge
                                  variant={
                                    item.severity === "match"
                                      ? "success"
                                      : item.severity === "mismatch"
                                        ? "destructive"
                                        : "warning"
                                  }
                                >
                                  {item.severity === "match"
                                    ? "Match"
                                    : item.severity === "mismatch"
                                      ? "Mismatch"
                                      : "Check"}
                                </Badge>
                                <div className="text-xs text-muted-foreground mt-1 leading-snug max-w-[220px]">
                                  {item.note}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* 3. Domain-Filtered Verify Timeline */}
              <section className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                    Verify API timeline ({filteredHops.length})
                  </h2>

                  <label className="inline-flex items-center gap-2 text-[13px] text-muted-foreground cursor-pointer">
                    <Switch checked={errorsOnly} onCheckedChange={setErrorsOnly} />
                    <span>Errors only</span>
                  </label>
                </div>

                {/* Connected Segmented Domain Filter */}
                {report.scenario.domainsObserved.length > 1 ? (
                  <div
                    role="tablist"
                    aria-label="Filter timeline by Verify API domain"
                    className="inline-flex flex-wrap items-center rounded-md border border-border bg-surface-sunken p-0.5 text-xs gap-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={domainFilter === "all"}
                      onClick={() => setDomainFilter("all")}
                      className={cn(
                        "px-2.5 py-1 rounded-sm font-medium transition-colors duration-150 cursor-pointer",
                        domainFilter === "all"
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      All ({report.hops.length})
                    </button>
                    {report.scenario.domainsObserved.map((dom) => {
                      const count = report.hops.filter((h) => h.domain === dom).length;
                      return (
                        <button
                          key={dom}
                          type="button"
                          role="tab"
                          aria-selected={domainFilter === dom}
                          onClick={() => setDomainFilter(dom)}
                          className={cn(
                            "px-2.5 py-1 rounded-sm font-medium transition-colors duration-150 cursor-pointer",
                            domainFilter === dom
                              ? "bg-card text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {VERIFY_DOMAIN_LABELS[dom]} ({count})
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <div className="border-y border-border bg-card/50 overflow-x-auto">
                  {filteredHops.length === 0 ? (
                    <div className="py-8 text-center text-[13px] text-muted-foreground">
                      No Verify API hops match the current domain / error filter.
                    </div>
                  ) : (
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-border bg-surface-sunken text-left text-muted-foreground">
                          <th className="py-2 pl-3 pr-2 font-medium">#</th>
                          <th className="py-2 px-2 font-medium">Endpoint &amp; domain</th>
                          <th className="py-2 px-2 font-medium">Status</th>
                          <th className="py-2 pl-2 pr-3 text-right font-medium">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {filteredHops.map((hop) => {
                          const selected = selectedHop?.id === hop.id;
                          return (
                            <tr
                              key={hop.id}
                              onClick={() => setSelectedHopId(hop.id)}
                              className={cn(
                                "cursor-pointer transition-colors duration-150",
                                selected
                                  ? "bg-surface-selected border-l-[3px] border-l-border-selected"
                                  : "hover:bg-secondary/50"
                              )}
                            >
                              <td className="py-2.5 pl-3 pr-2 font-mono text-xs text-muted-foreground tabular-nums">
                                {hop.index}
                              </td>
                              <td className="py-2.5 px-2 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-foreground truncate max-w-[300px]">
                                    {hop.label}
                                  </span>
                                  <span className="text-xs text-muted-foreground shrink-0">
                                    · {VERIFY_DOMAIN_LABELS[hop.domain]}
                                  </span>
                                </div>
                                <div className="font-mono text-xs text-muted-foreground truncate max-w-[380px]">
                                  <span className="text-primary font-semibold mr-1.5">
                                    {hop.method}
                                  </span>
                                  {hop.host}
                                  {hop.path}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                <Badge
                                  variant={
                                    hop.isError
                                      ? "destructive"
                                      : hop.status >= 300 && hop.status < 400
                                        ? "warning"
                                        : "success"
                                  }
                                  className="font-mono tabular-nums"
                                >
                                  {hop.status || "BLOCKED"}
                                </Badge>
                              </td>
                              <td
                                className={cn(
                                  "py-2.5 pl-2 pr-3 text-right font-mono text-xs tabular-nums whitespace-nowrap",
                                  hop.isSlow && !hop.pollCount
                                    ? "text-amber-600 dark:text-amber-400 font-semibold"
                                    : "text-muted-foreground"
                                )}
                              >
                                {hop.durationMs} ms
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            </div>

            {/* RIGHT (5 cols): Recreate Actions + Dark Terminal Hop Inspector + Correlation IDs */}
            <div className="xl:col-span-5 space-y-5 min-w-0">
              {/* Recreate Scenario / Escalation Actions */}
              {showSsoActions ? (
                <div className="rounded-lg border border-border border-l-[3px] border-l-primary bg-card p-5 space-y-3.5">
                  <div className="space-y-1">
                    <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                      Recreate scenario
                    </h2>
                    <p className="text-[13px] text-muted-foreground leading-relaxed">
                      Hand off extracted HAR parameters into Token X-Ray or clone a clean repro app
                      in the Onboarding Wizard.
                    </p>
                  </div>

                  <div className="space-y-2">
                    {hasCapturedArtifact ? (
                      <Button
                        className="w-full justify-between"
                        onClick={handleInspectCapturedInXRay}
                      >
                        <span className="flex items-center gap-2">
                          <Radio className="h-4 w-4" />
                          Inspect captured{" "}
                          {report.scenario.capturedSamlResponse ? "SAML assertion" : "JWT"} in X-Ray
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    ) : null}

                    {report.scenario.protocol === "oidc" ? (
                      <Button
                        variant={hasCapturedArtifact ? "outline" : "default"}
                        className="w-full justify-between"
                        onClick={handleRerunInXRay}
                      >
                        <span className="flex items-center gap-2">
                          <Radio className="h-4 w-4" />
                          Re-run OIDC flow in Token X-Ray
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    ) : null}

                    {report.scenario.protocol === "oidc" || report.scenario.protocol === "saml" ? (
                      <Button
                        variant="outline"
                        className="w-full justify-between"
                        onClick={handleCloneToWizard}
                      >
                        <span className="flex items-center gap-2">
                          <Wand2 className="h-4 w-4" />
                          Clone repro app in Onboarding Wizard
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Dark Recessed Hop Inspector Terminal */}
              {selectedHop ? (
                <div className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-5 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[15px] font-semibold text-white">
                        Hop {selectedHop.index}: {selectedHop.label}
                      </h2>
                      <span className="font-mono text-xs text-[#9fb0cc] tabular-nums shrink-0">
                        HTTP {selectedHop.status} · {selectedHop.durationMs} ms
                      </span>
                    </div>
                    <div className="font-mono text-xs text-[#8ea0c2] break-all">
                      {selectedHop.method} {selectedHop.url}
                    </div>
                    {selectedHop.correlationId ? (
                      <div className="flex items-center justify-between gap-2 rounded bg-[#0b101c] border border-[#22304c] px-2.5 py-1.5 text-xs font-mono">
                        <span className="text-[#8ea0c2] truncate">
                          Correlation ID:{" "}
                          <span className="text-emerald-300">{selectedHop.correlationId}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyText("corr", selectedHop.correlationId!)}
                          className="text-[#9fb0cc] hover:text-white cursor-pointer shrink-0"
                          aria-label="Copy correlation ID"
                        >
                          {copiedKey === "corr" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <Tabs defaultValue="params">
                    <TabsList className="bg-[#0b101c] border-[#22304c]">
                      <TabsTrigger value="params">Parameters</TabsTrigger>
                      <TabsTrigger value="headers">Headers</TabsTrigger>
                      <TabsTrigger value="body">Response</TabsTrigger>
                      <TabsTrigger value="curl">cURL</TabsTrigger>
                    </TabsList>

                    <TabsContent value="params" className="space-y-2.5">
                      {Object.keys(selectedHop.params).length === 0 ? (
                        selectedHop.requestBodyPreview ? (
                          <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 text-xs font-mono text-[#c9d6ed] overflow-x-auto max-h-[280px] whitespace-pre-wrap break-all">
                            <code>{selectedHop.requestBodyPreview}</code>
                          </pre>
                        ) : (
                          <p className="text-xs text-[#8ea0c2] py-3">
                            No query or form parameters captured on this hop.
                          </p>
                        )
                      ) : (
                        <div className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 font-mono text-xs space-y-1.5 max-h-[300px] overflow-y-auto">
                          {Object.entries(selectedHop.params).map(([k, v]) => (
                            <div key={k} className="flex flex-col gap-0.5">
                              <span className="text-blue-400">{k}</span>
                              <span className="text-[#c9d6ed] break-all">
                                {/password|secret|otp|totp|pin/i.test(k)
                                  ? "[REDACTED IN VIEW]"
                                  : v.length > 220
                                    ? `${v.slice(0, 220)}… (${v.length} chars)`
                                    : v}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {selectedHop.params.SAMLResponse || selectedHop.params.SAMLRequest ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={decodingSaml}
                          onClick={() => void handleDecodeSamlHop(selectedHop)}
                        >
                          {decodingSaml ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FileCode2 className="h-3.5 w-3.5" />
                          )}
                          Decode SAML XML payload
                        </Button>
                      ) : null}

                      {decodedSamlMap[selectedHop.id] ? (
                        <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-[260px] leading-relaxed">
                          <code>{decodedSamlMap[selectedHop.id]}</code>
                        </pre>
                      ) : null}
                    </TabsContent>

                    <TabsContent value="headers" className="space-y-2.5">
                      <div className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 font-mono text-xs space-y-2 max-h-[300px] overflow-y-auto">
                        <div className="text-blue-300 font-semibold">Response headers</div>
                        {Object.entries(selectedHop.responseHeaders).length === 0 ? (
                          <div className="text-[#8ea0c2]">None</div>
                        ) : (
                          Object.entries(selectedHop.responseHeaders).map(([k, v]) => (
                            <div key={k} className="break-all">
                              <span className="text-[#8ea0c2]">{k}: </span>
                              <span className="text-[#e6edf8]">{v}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </TabsContent>

                    <TabsContent value="body">
                      {decodedSamlMap[selectedHop.id] ? (
                        <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-[300px] leading-relaxed">
                          <code>{decodedSamlMap[selectedHop.id]}</code>
                        </pre>
                      ) : selectedHop.responsePreview ? (
                        <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 text-xs font-mono text-[#c9d6ed] overflow-x-auto max-h-[300px] leading-relaxed whitespace-pre-wrap break-all">
                          <code>{selectedHop.responsePreview}</code>
                        </pre>
                      ) : (
                        <p className="text-xs text-[#8ea0c2] py-3">
                          No response body captured (common for HTTP 302 redirects).
                        </p>
                      )}
                    </TabsContent>

                    <TabsContent value="curl" className="relative">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="absolute right-2 top-2 h-7 text-xs"
                        onClick={() => void copyText("hopCurl", selectedHopCurl)}
                      >
                        {copiedKey === "hopCurl" ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedKey === "hopCurl" ? "Copied" : "Copy cURL"}
                      </Button>
                      <pre className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 pr-24 text-xs font-mono text-[#c9d6ed] overflow-x-auto max-h-[300px] leading-relaxed">
                        <code>{selectedHopCurl}</code>
                      </pre>
                    </TabsContent>
                  </Tabs>
                </div>
              ) : null}

              {/* Support Escalation Correlation IDs Index */}
              {report.scenario.correlationIds.length > 0 ? (
                <div className="rounded-lg border border-border bg-surface-sunken p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-foreground">
                      Captured correlation IDs ({report.scenario.correlationIds.length})
                    </h3>
                    <button
                      type="button"
                      onClick={handleCopyIncidentBrief}
                      className="text-xs font-medium text-primary hover:underline cursor-pointer"
                    >
                      Copy all in brief
                    </button>
                  </div>
                  <div className="divide-y divide-border text-xs font-mono">
                    {report.scenario.correlationIds.slice(0, 8).map((c) => (
                      <div
                        key={`${c.hopIndex}-${c.id}`}
                        className="py-1.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-foreground truncate">{c.id}</div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            Hop #{c.hopIndex} · {c.endpoint} (HTTP {c.status})
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyText(`c-${c.hopIndex}`, c.id)}
                          className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0 p-1"
                          aria-label={`Copy ${c.id}`}
                        >
                          {copiedKey === `c-${c.hopIndex}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function AutopsyFindingRow({ diagnostic }: { diagnostic: XRayDiagnostic }) {
  const accent = {
    error: "border-l-red-500",
    warning: "border-l-amber-500",
    info: "border-l-blue-500",
    pass: "border-l-emerald-500",
  }[diagnostic.severity];

  const icon = {
    error: <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />,
    warning: <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />,
    info: <Info className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />,
    pass: <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />,
  }[diagnostic.severity];

  return (
    <div className={cn("p-4 border-l-[3px] space-y-1.5 text-[13px]", accent)}>
      <div className="flex items-start gap-2.5">
        {icon}
        <div className="space-y-1 min-w-0">
          <div className="font-semibold text-foreground">{diagnostic.title}</div>
          <p className="text-foreground/90 leading-relaxed">{diagnostic.explanation}</p>
          <p className="text-xs text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Why it matters:</strong> {diagnostic.whyItMatters}
          </p>
          {diagnostic.fix ? (
            <p className="text-xs text-foreground leading-relaxed pt-0.5">
              <strong className="text-primary">How to fix:</strong> {diagnostic.fix}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

"use client";

/** All HAR Autopsy state and handlers; panes read them via HarContext. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useStudio } from "@/components/providers/studio-provider";
import {
  analyzeHarDocument,
  buildHopSanitizedCurl,
  buildIncidentBriefMarkdown,
  compareHarAgainstLiveApp,
  type HarAuthHop,
  type HarAutopsyReport,
  type HarDocument,
  type VerifyApiDomain,
} from "@/lib/har-analyzer";
import { decodeSamlPayload } from "@/lib/har/saml-decode";
import { findResidualSecrets, redactHar, type RedactionResult } from "@/lib/har/redact";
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
  } from "@/lib/types";

export function useHarState() {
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
  const [redactionCounts, setRedactionCounts] = useState<RedactionResult["counts"] | null>(null);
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
      setRedactionCounts(null);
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

  // A new report (or app list) picks the matching tenant app to compare against
  // (adjust state during render).
  const [matchedFor, setMatchedFor] = useState<{ report: typeof report; apps: typeof tenantApps } | null>(null);
  if (report && tenantApps.length > 0 && (matchedFor?.report !== report || matchedFor.apps !== tenantApps)) {
    setMatchedFor({ report, apps: tenantApps });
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
  }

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

  /** Redact in the browser, refuse to export if anything secret-looking survives. */
  const handleExportSanitized = () => {
    if (!rawHar || !report) return;
    const { har: clean, counts } = redactHar(rawHar);
    const residual = findResidualSecrets(clean);
    if (residual.length) {
      setParseError(`Export stopped: the redacted HAR still contains ${residual.join(", ")}. Please report this file pattern.`);
      return;
    }
    setRedactionCounts(counts);
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = report.filename.replace(/\.har$/i, "") + ".redacted.har";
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

  /** Decoded in the browser (src/lib/har/saml-decode.ts): the SAML message never leaves this tab. */
  const handleDecodeSamlHop = async (hop: HarAuthHop) => {
    const payload = hop.params.SAMLResponse || hop.params.SAMLRequest;
    if (!payload) return;
    setDecodingSaml(true);
    try {
      const decoded = await decodeSamlPayload(payload);
      if (decoded) setDecodedSamlMap((prev) => ({ ...prev, [hop.id]: decoded.xml }));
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


  return {
    redactionCounts,
    activeTenant,
    compareAppId,
    copiedKey,
    copyText,
    correlation,
    decodedSamlMap,
    decodingSaml,
    demoMode,
    dispatchHandoff,
    domainFilter,
    dragging,
    errorsOnly,
    eventWindowMode,
    eventsError,
    eventsSourceDemo,
    fetchingEvents,
    fileInputRef,
    filteredHops,
    handleCloneToWizard,
    handleCopyIncidentBrief,
    handleCorrelateEvents,
    handleDecodeSamlHop,
    handleExportSanitized,
    handleFile,
    handleInspectCapturedInXRay,
    handleLoadSample,
    handleRerunInXRay,
    hasCapturedArtifact,
    ingestHarObject,
    liveDiffItems,
    parseError,
    rawHar,
    report,
    router,
    runKey,
    safeMode,
    sanitizedExported,
    selectedCompareApp,
    selectedHop,
    selectedHopCurl,
    selectedHopId,
    setCompareAppId,
    setCopiedKey,
    setCorrelation,
    setDecodedSamlMap,
    setDecodingSaml,
    setDomainFilter,
    setDragging,
    setErrorsOnly,
    setEventWindowMode,
    setEventsError,
    setEventsSourceDemo,
    setFetchingEvents,
    setParseError,
    setRawHar,
    setReport,
    setRunKey,
    setSanitizedExported,
    setSelectedHopId,
    setTenantApps,
    showSsoActions,
    tenantApps,
  };
}

export type HarState = ReturnType<typeof useHarState>;

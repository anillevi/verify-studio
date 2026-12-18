"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Globe,
  Laptop,
  Lock,
  Play,
  RotateCcw,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConceptPopover } from "@/components/learning/concept-popover";
import type { ProtocolTraceStep } from "@/lib/types";
import { OIDC_BLUEPRINT_STEPS, SAML_BLUEPRINT_STEPS } from "@/lib/xray/blueprints";
import { cn } from "@/lib/utils";

interface ProtocolSequenceDiagramProps {
  steps: ProtocolTraceStep[];
  runKey?: string;
}


export function ProtocolSequenceDiagram({ steps, runKey }: ProtocolSequenceDiagramProps) {
  const { experienceMode } = useStudio();
  const [expanded, setExpanded] = useState(experienceMode === "guided");
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [animatingIdx, setAnimatingIdx] = useState<number>(-1);

  const [blueprint, setBlueprint] = useState<"oidc" | "saml">("oidc");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isLiveData = steps.length > 0;
  const activeSteps = isLiveData ? steps : blueprint === "saml" ? SAML_BLUEPRINT_STEPS : OIDC_BLUEPRINT_STEPS;

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  // Sync default open/closed state when user switches between Standard and Guided mode
  const [modeSeen, setModeSeen] = useState(experienceMode);
  if (modeSeen !== experienceMode) {
    setModeSeen(experienceMode);
    setExpanded(experienceMode === "guided");
  }

  // Animate step-by-step whenever a new run arrives
  useEffect(() => {
    if (!isLiveData || !runKey) return;
    // Step 0 at once, then one step every 520 ms (setState in timers, not the effect body).
    let current = -1;
    const tick = () => {
      current += 1;
      if (current >= activeSteps.length) {
        clearInterval(timer);
        setAnimatingIdx(activeSteps.length - 1);
      } else {
        setAnimatingIdx(current);
        setSelectedStepId(activeSteps[current].id);
      }
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 520);

    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runKey]);

  const replayAnimation = () => {
    setExpanded(true);
    setAnimatingIdx(0);
    setSelectedStepId(activeSteps[0]?.id ?? null);
    if (timerRef.current) clearInterval(timerRef.current);
    let current = 0;
    const timer = setInterval(() => {
      current += 1;
      if (current >= activeSteps.length) {
        clearInterval(timer);
        timerRef.current = null;
      } else {
        setAnimatingIdx(current);
        setSelectedStepId(activeSteps[current].id);
      }
    }, 520);
    timerRef.current = timer;
  };

  const stepTo = (delta: number) => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setAnimatingIdx(-1);
    const i = Math.max(0, activeSteps.findIndex((x) => x.id === selectedStep?.id));
    const next = Math.min(activeSteps.length - 1, Math.max(0, i + delta));
    setSelectedStepId(activeSteps[next].id);
  };

  const chooseBlueprint = (b: "oidc" | "saml") => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setBlueprint(b);
    setAnimatingIdx(-1);
    setSelectedStepId(null);
  };

  const selectedStep =
    activeSteps.find((s) => s.id === selectedStepId) ??
    activeSteps[Math.max(0, animatingIdx)] ??
    activeSteps[0];

  const channelStyle = (channel: ProtocolTraceStep["channel"]) => {
    if (channel === "front-channel") {
      return {
        badge: "warning" as const,
        label: "Front-Channel (Browser)",
        bar: "bg-amber-400/70",
        text: "text-amber-400 light:text-amber-700",
      };
    }
    if (channel === "back-channel") {
      return {
        badge: "success" as const,
        label: "Back-Channel (Server TLS)",
        bar: "bg-emerald-400/80",
        text: "text-emerald-400 light:text-emerald-700",
      };
    }
    return {
      badge: "info" as const,
      label: "Local Crypto",
      bar: "bg-blue-400/80",
      text: "text-blue-400 light:text-blue-700",
    };
  };

  return (
    <div className="rounded-lg border border-border bg-surface-sunken overflow-hidden">
      {/* Collapsible Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-left text-[13px] font-semibold text-foreground hover:text-primary transition-colors duration-150 cursor-pointer"
        >
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          <span>Interactive protocol sequence diagram</span>
          <span className="text-xs font-normal text-muted-foreground">
            ({isLiveData ? `${steps.length} captured steps` : blueprint === "saml" ? "SAML 2.0 blueprint" : "OIDC PKCE blueprint"})
          </span>
        </button>

        <div className="flex items-center gap-2">
          {!isLiveData ? (
            <div role="group" aria-label="Blueprint protocol" className="flex rounded-md border border-border overflow-hidden text-xs">
              {(["oidc", "saml"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={blueprint === b}
                  onClick={() => chooseBlueprint(b)}
                  className={cn("px-2 py-1", blueprint === b ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
                  data-testid={`blueprint-${b}`}
                >
                  {b === "oidc" ? "OIDC" : "SAML"}
                </button>
              ))}
            </div>
          ) : null}
          <ConceptPopover term="front_vs_back_channel" label="Front vs back-channel" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={replayAnimation}
          >
            {isLiveData ? <RotateCcw className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isLiveData ? "Replay" : "Animate"}
          </Button>
        </div>
      </div>

      {expanded ? (
        <div className="p-4 border-t border-border space-y-4">
          {/* 3-Party Swimlane Headers */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-md border border-border bg-background/70 py-2 px-2 flex items-center justify-center gap-1.5 text-xs font-semibold">
              <Globe className="h-3.5 w-3.5 text-amber-400" />
              Browser
            </div>
            <div className="rounded-md border border-border bg-background/70 py-2 px-2 flex items-center justify-center gap-1.5 text-xs font-semibold">
              <Laptop className="h-3.5 w-3.5 text-blue-400" />
              Your App
            </div>
            <div className="rounded-md border border-border bg-background/70 py-2 px-2 flex items-center justify-center gap-1.5 text-xs font-semibold">
              <Server className="h-3.5 w-3.5 text-emerald-400" />
              IBM Verify
            </div>
          </div>

          {/* Interactive Sequence Rows */}
          <div className="space-y-1.5">
            {activeSteps.map((step, idx) => {
              const style = channelStyle(step.channel);
              const isSelected = selectedStep?.id === step.id;
              const isReached = animatingIdx === -1 || idx <= animatingIdx;
              const isCurrentPulse = animatingIdx === idx;

              // Determine horizontal visual span across 3 columns: browser(0), app(1), verify(2)
              const colMap = { browser: 0, app: 1, verify: 2 } as const;
              const fromCol = colMap[step.from];
              const toCol = colMap[step.to];
              const isRight = toCol >= fromCol;

              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setSelectedStepId(step.id)}
                  className={cn(
                    "w-full rounded-md px-3 py-2.5 text-left transition-colors duration-150 cursor-pointer",
                    isSelected
                      ? "border-2 border-border-selected bg-surface-selected shadow-xs"
                      : "border border-border bg-card hover:bg-secondary/60",
                    !isReached && "opacity-45"
                  )}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          "h-5 w-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0",
                          isCurrentPulse
                            ? "bg-primary text-primary-foreground animate-pulse"
                            : "bg-secondary text-foreground"
                        )}
                      >
                        {step.stepNumber}
                      </span>
                      <span className="text-xs font-medium truncate">{step.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {step.durationMs !== undefined ? (
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {step.durationMs}ms
                        </span>
                      ) : null}
                      <Badge variant={style.badge} className="text-[10px]">
                        {style.label}
                      </Badge>
                    </div>
                  </div>

                  {/* Visual arrow track across 3 lanes */}
                  <div className="grid grid-cols-3 items-center gap-2 text-[10px] font-mono">
                    <div
                      className={cn(
                        "col-span-3 flex items-center gap-2 px-2 py-1 rounded bg-muted/40",
                        fromCol === 1 && toCol === 2 && "pl-[33%]",
                        fromCol === 1 && toCol === 1 && "px-[30%]"
                      )}
                    >
                      <span className="uppercase text-[9px] text-muted-foreground shrink-0">
                        {step.from}
                      </span>
                      <div className="flex-1 flex items-center">
                        {!isRight ? <ArrowLeft className={cn("h-3 w-3 shrink-0", style.text)} /> : null}
                        <div className={cn("h-[2px] flex-1 rounded-full", style.bar)} />
                        {isRight ? <ArrowRight className={cn("h-3 w-3 shrink-0", style.text)} /> : null}
                      </div>
                      <span className="uppercase text-[9px] text-muted-foreground shrink-0">
                        {step.to}
                      </span>
                      {step.method ? (
                        <span className={cn("font-semibold shrink-0", style.text)}>
                          {step.method} {step.status ? `(${step.status})` : ""}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Step Deep-Dive Inspector */}
          {selectedStep ? (
            <div className="rounded-lg border border-border bg-background/80 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="font-semibold text-foreground flex items-center gap-1.5" data-testid="sequence-step-title">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Step {selectedStep.stepNumber}: {selectedStep.title}
                </div>
                <div className="flex items-center gap-1">
                  <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => stepTo(-1)} aria-label="Previous step">
                    <ArrowLeft className="h-3 w-3" /> Prev
                  </Button>
                  <span className="text-[10px] text-muted-foreground" aria-live="polite">
                    {activeSteps.findIndex((x) => x.id === selectedStep.id) + 1} / {activeSteps.length}
                  </span>
                  <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => stepTo(1)} aria-label="Next step" data-testid="sequence-next">
                    Next <ArrowRight className="h-3 w-3" />
                  </Button>
                </div>
                {selectedStep.url ? (
                  <code className="font-mono text-[10px] text-muted-foreground truncate max-w-full">
                    {selectedStep.method ? `${selectedStep.method} ` : ""}
                    {selectedStep.url.slice(0, 90)}
                    {selectedStep.url.length > 90 ? "…" : ""}
                  </code>
                ) : null}
              </div>

              <p className="text-muted-foreground leading-relaxed">{selectedStep.summary}</p>

              <div className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-2 flex items-start gap-2 text-emerald-300 light:text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-semibold">Security Check:</strong>{" "}
                  {selectedStep.securityCheck}
                </div>
              </div>

              {selectedStep.params && Object.keys(selectedStep.params).length > 0 ? (
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    Parameters Exchanged
                  </div>
                  <div className="rounded border border-border bg-card p-2 font-mono text-[11px] space-y-1 overflow-x-auto">
                    {Object.entries(selectedStep.params).map(([k, v]) => (
                      <div key={k} className="flex gap-2">
                        <span className="text-primary shrink-0">{k}:</span>
                        <span className="text-muted-foreground break-all">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

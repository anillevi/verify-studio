"use client";

import React from "react";
import Link from "next/link";
import { Activity, ArrowRight, FileSearch, Radio, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Workbench masthead, Guided-mode role tracks and the featured tool stages. */
export function HubIntro({
  guided,
  onOpenActivityLog,
}: {
  guided: boolean;
  onOpenActivityLog: () => void;
}) {
  return (
    <>
      {/* ZONE 1: Borderless Architectural Workspace Masthead */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-border">
        <div className="space-y-1.5">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-tight text-foreground">
            Verify Studio Workbench
          </h1>
          <p className="text-sm text-muted-foreground max-w-[62ch] leading-relaxed">
            Local-first engineering tools for IBM Verify (SaaS). Provision applications,
            inspect tokens, and manage tenants without leaving your keyboard.
          </p>
        </div>

        <Button size="default" asChild className="self-start sm:self-auto shrink-0">
          <Link href="/wizard">
            <Wand2 className="h-4 w-4" />
            New OIDC / SAML app
          </Link>
        </Button>
      </section>

      {/* Guided Mode: Role-Based Learning Tracks */}
      {guided ? (
        <section className="rounded-lg border border-indigo-500/35 bg-guided-bg p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <div>
              <h2 className="text-[15px] font-semibold text-foreground">
                Guided learning tracks — pick your role
              </h2>
              <p className="text-xs text-guided-text">
                Follow a connected path across Verify Studio modules, or press{" "}
                <kbd className="font-mono rounded border border-border bg-card px-1 py-0.5 text-[11px] text-foreground">
                  ⌘/
                </kbd>{" "}
                on any page for its tailored field guide.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              {
                role: "App Developer",
                summary: "Provision secure OIDC/SAML apps, trace live PKCE & JWKS, and test OAuth 2.1.",
                steps: [
                  { label: "App Wizard", href: "/wizard" },
                  { label: "Token X-Ray", href: "/xray" },
                  { label: "OAuth 2.1 & Passkey", href: "/passkey" },
                ],
              },
              {
                role: "IAM Security Engineer",
                summary: "Audit NHI blast radius, catch Dev -> Prod drift, and lint Verify Flows.",
                steps: [
                  { label: "Posture Auditor", href: "/posture" },
                  { label: "Verify Sync", href: "/sync" },
                  { label: "Flow Linter", href: "/flows" },
                ],
              },
              {
                role: "Support & Ops",
                summary: "Stitch customer HARs with audit events, inspect User 360°, and rescue MFA.",
                steps: [
                  { label: "HAR Autopsy", href: "/har" },
                  { label: "Directory Console", href: "/directory" },
                  { label: "MFA Rescue", href: "/mfa-rescue" },
                ],
              },
            ].map((track) => (
              <div
                key={track.role}
                className="rounded-md border border-border bg-card/90 p-3.5 space-y-2.5"
              >
                <div className="space-y-0.5">
                  <div className="text-[13px] font-semibold text-foreground">{track.role}</div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{track.summary}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {track.steps.map((s, idx) => (
                    <React.Fragment key={s.href}>
                      <Link
                        href={s.href}
                        className="rounded border border-border-selected/50 bg-surface-selected px-2 py-0.5 font-medium text-foreground hover:border-primary transition-colors duration-150"
                      >
                        {idx + 1}. {s.label}
                      </Link>
                      {idx < track.steps.length - 1 ? (
                        <span className="text-muted-foreground">→</span>
                      ) : null}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* ZONE 2: Two Visually Distinct Tool Stages */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Stage (7 cols): Elevated Architectural Cobalt Launchpad */}
        <div className="lg:col-span-7 rounded-lg border border-border border-l-[3px] border-l-primary bg-card p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  OIDC &amp; SAML App Onboarding Wizard
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-[54ch]">
                  Skip multi-tab admin forms. Start from a stack preset, map Cloud Directory
                  attributes, preview live JSON and cURL, and generate starter code in one flow.
                </p>
              </div>
              <Wand2 className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            </div>

            {/* Distinct visual schematic: 4-step pipeline strip */}
            <div className="grid grid-cols-4 gap-2 pt-2">
              {["1. Preset", "2. Sign-on", "3. Claims", "4. Starter kit"].map((stepLabel, idx) => (
                <div
                  key={stepLabel}
                  className={cn(
                    "rounded px-2.5 py-2 text-[13px] font-medium border",
                    idx === 0
                      ? "border-border-selected bg-surface-selected text-foreground"
                      : "border-border bg-surface-sunken text-muted-foreground"
                  )}
                >
                  {stepLabel}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-border text-[13px]">
            <Link
              href="/wizard"
              className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
            >
              Launch onboarding wizard
              <ArrowRight className="h-4 w-4" />
            </Link>
            <span className="text-muted-foreground">
              Requires <code className="font-mono text-foreground">Manage applications</code>
            </span>
          </div>
        </div>

        {/* Right Stage (5 cols): Recessed Obsidian Cryptographic Instrument Bench */}
        <div className="lg:col-span-5 rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-white">
                  Token X-Ray Debugger
                </h2>
                <p className="text-sm text-[#a6b6d4] leading-relaxed">
                  Run live OIDC PKCE flows, verify JWT signatures against live JWKS, and decode
                  SAML 2.0 assertions with Verify diagnostics.
                </p>
              </div>
              <Radio className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
            </div>

            {/* Bespoke JWT segment telemetry bar */}
            <div className="rounded-md bg-[#0b101c] border border-[#22304c] p-3 font-mono text-xs space-y-2">
              <div className="flex items-center justify-between text-[#8ea0c2]">
                <span>eyJhbGciOiJSUzI1NiIsImtpZCI6…</span>
                <span className="text-emerald-400">RS256</span>
              </div>
              <div className="grid grid-cols-12 gap-1 h-1.5">
                <div className="col-span-3 rounded-full bg-blue-400" />
                <div className="col-span-6 rounded-full bg-emerald-400" />
                <div className="col-span-3 rounded-full bg-amber-400" />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#8ea0c2]">
                <span className="text-blue-300">Header</span>
                <span className="text-emerald-300">Claims &amp; scopes</span>
                <span className="text-amber-300">JWKS signature</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#1e2a42] text-[13px]">
            <Link
              href="/xray"
              className="inline-flex items-center gap-1.5 font-semibold text-blue-400 hover:text-blue-300 hover:underline"
            >
              Open Token X-Ray
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={onOpenActivityLog}
              className="inline-flex items-center gap-1.5 text-[#9fb0cc] hover:text-white cursor-pointer"
            >
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              API log (⌘J)
            </button>
          </div>
        </div>

        {/* Full-Width Compact Forensic Utility Strip: HAR Auth Autopsy */}
        <div className="lg:col-span-12 rounded-lg border border-border bg-surface-sunken px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <FileSearch className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-[15px] font-semibold text-foreground">
                Verify HAR Autopsy &amp; Scenario Replayer
              </h2>
              <p className="text-[13px] text-muted-foreground leading-relaxed">
                Drop any customer <code className="font-mono text-foreground">.har</code> file
                locally to inspect all Verify SaaS API domains (SSO, MFA, SCIM, Apps, Flows,
                Branding), collapse polling loops, extract correlation IDs, and export sanitized
                triage briefs.
              </p>
            </div>
          </div>
          <Link
            href="/har"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline shrink-0"
          >
            Open HAR Autopsy
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    </>
  );
}

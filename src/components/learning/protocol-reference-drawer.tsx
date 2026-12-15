"use client";

import React, { useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  GraduationCap,
  KeyRound,
  Lightbulb,
  Search,
  Terminal,
  X,
} from "lucide-react";
import { useStudio } from "@/components/providers/studio-provider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { STANDARD_CLAIMS_REFERENCE, VERIFY_SAAS_GOTCHAS } from "@/lib/concepts";
import { getModuleGuideForPath } from "@/lib/module-guides";
import { cn } from "@/lib/utils";

/**
 * Context-aware right-side Field Guide & Reference Drawer (Cmd+/ or Book Icon).
 * Styled as a distinct editorial companion pane separated from the operational workbench.
 */
export function ProtocolReferenceDrawer() {
  const pathname = usePathname();
  const { referenceDrawerOpen, setReferenceDrawerOpen } = useStudio();
  const [query, setQuery] = useState("");
  const [protocolSubTab, setProtocolSubTab] = useState<"compare" | "claims" | "gotchas">("compare");

  const guide = useMemo(() => getModuleGuideForPath(pathname), [pathname]);

  const filteredClaims = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return STANDARD_CLAIMS_REFERENCE;
    return STANDARD_CLAIMS_REFERENCE.filter(
      (c) =>
        c.claim.toLowerCase().includes(q) ||
        c.meaning.toLowerCase().includes(q) ||
        c.verifySource.toLowerCase().includes(q) ||
        c.protocol.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredGotchas = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return VERIFY_SAAS_GOTCHAS;
    return VERIFY_SAAS_GOTCHAS.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.symptom.toLowerCase().includes(q) ||
        g.fix.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredCheatSheet = useMemo(() => {
    const items = guide.cheatSheet?.items ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.term.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        (item.badge ?? "").toLowerCase().includes(q) ||
        (item.code ?? "").toLowerCase().includes(q)
    );
  }, [guide.cheatSheet, query]);

  if (!referenceDrawerOpen) return null;

  return (
    <aside
      aria-label={`${guide.title} Drawer`}
      className="fixed right-0 top-12 bottom-0 z-40 w-full max-w-[460px] border-l-2 border-l-indigo-500/75 dark:border-l-indigo-400/70 bg-[#f8fafd] dark:bg-[#0c1120] shadow-[-12px_0_32px_rgba(0,0,0,0.32)] flex flex-col"
    >
      {/* Distinct Editorial Reference Header */}
      <div className="border-b border-indigo-500/25 bg-gradient-to-r from-indigo-500/12 via-blue-500/8 to-transparent px-4 py-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wider bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/35">
                <BookOpen className="h-3 w-3" />
                Reference Guide
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {guide.route}
              </span>
            </div>
            <h2 className="text-[15px] font-bold tracking-[-0.015em] text-foreground truncate">
              {guide.title}
            </h2>
            <p className="text-xs text-muted-foreground leading-snug">
              {guide.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <kbd className="hidden sm:inline-flex items-center rounded border border-indigo-500/30 bg-card/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
              ⌘/
            </kbd>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setReferenceDrawerOpen(false)}
              aria-label="Close module guide"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-4 py-3.5">
        <Tabs key={guide.route} defaultValue="guide" className="w-full space-y-4">
          {/* High-Contrast Solid-Fill Active Tab Bar */}
          <TabsList className="w-full grid grid-cols-3 h-10 p-1 bg-background/90 border border-border-strong rounded-lg">
            <TabsTrigger
              value="guide"
              className="text-xs gap-1.5 rounded-md data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:border-indigo-400 dark:data-[state=active]:bg-indigo-500 dark:data-[state=active]:text-white"
            >
              <Compass className="h-3.5 w-3.5" />
              How-To
            </TabsTrigger>
            <TabsTrigger
              value="learn"
              className="text-xs gap-1.5 rounded-md data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:border-indigo-400 dark:data-[state=active]:bg-indigo-500 dark:data-[state=active]:text-white"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Learn ({guide.links.length})
            </TabsTrigger>
            <TabsTrigger
              value="protocol"
              className="text-xs gap-1.5 rounded-md data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:border-indigo-400 dark:data-[state=active]:bg-indigo-500 dark:data-[state=active]:text-white"
            >
              <BookOpen className="h-3.5 w-3.5" />
              {guide.useOidcSamlProtocolRef
                ? "Protocol Ref"
                : guide.cheatSheet?.tabLabel ?? "Quick Ref"}
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: TAILORED PURPOSE, HOW-TO, APIS & TIPS */}
          <TabsContent value="guide" className="space-y-5 mt-0">
            {/* Editorial Purpose Callout */}
            <div className="rounded-r-lg border border-indigo-500/30 border-l-[3px] border-l-indigo-500 bg-indigo-500/8 dark:bg-indigo-500/12 p-3.5 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Purpose
              </div>
              <p className="text-[13px] text-foreground/95 leading-relaxed">
                {guide.purpose}
              </p>
            </div>

            {/* Connected Step-by-Step Timeline */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                How to use this module
              </div>
              <ol className="relative space-y-2.5 pl-1">
                {guide.howToSteps.map((step, idx) => (
                  <li
                    key={idx}
                    className="rounded-lg border border-border bg-card/85 p-3 flex items-start gap-3 text-[13px]"
                  >
                    <span className="h-5 w-5 rounded-full bg-indigo-600 dark:bg-indigo-500 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="text-foreground/90 leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Terminal-Style Verify SaaS APIs & Required Entitlements */}
            <div className="rounded-lg border border-border-strong bg-card/90 overflow-hidden text-xs">
              <div className="px-3 py-2 bg-surface-terminal text-surface-terminal-foreground border-b border-[#24324d] flex items-center gap-1.5 font-mono text-[11px] font-semibold">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                IBM Security Verify SaaS APIs
              </div>
              <div className="p-3 bg-surface-terminal/95 space-y-1.5">
                {guide.verifyApis.map((api) => (
                  <div
                    key={api}
                    className="font-mono text-[11px] text-emerald-300 break-all"
                  >
                    {api}
                  </div>
                ))}
              </div>
              <div className="p-3 border-t border-border space-y-1.5">
                <div className="font-semibold text-foreground flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                  Required API Client entitlements
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                  {guide.requiredEntitlements.map((ent) => (
                    <li key={ent}>{ent}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Module-Specific Pro Tips */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
                Verify SaaS tips &amp; gotchas
              </div>
              {guide.tips.map((tip) => (
                <div
                  key={tip.title}
                  className="rounded-r-lg border border-amber-500/30 border-l-[3px] border-l-amber-500 bg-amber-500/8 p-3 space-y-1 text-xs"
                >
                  <div className="font-semibold text-foreground">{tip.title}</div>
                  <p className="text-muted-foreground leading-relaxed">{tip.detail}</p>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* TAB 2: TAILORED EDUCATIONAL & DOC LINKS */}
          <TabsContent value="learn" className="space-y-3.5 mt-0">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Curated IBM Security Verify SaaS documentation and open standards for{" "}
              <strong className="text-foreground">{guide.title.replace(" Guide", "")}</strong>.
            </p>

            <div className="space-y-2.5">
              {guide.links.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-lg border border-border bg-card hover:bg-[var(--surface-selected)] hover:border-indigo-500/60 p-3.5 space-y-1.5 transition-colors duration-150 group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[13px] font-semibold text-foreground group-hover:text-indigo-600 dark:group-hover:text-indigo-300 leading-snug">
                      {link.title}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 text-muted-foreground group-hover:text-indigo-500 shrink-0 mt-0.5" />
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {link.summary}
                  </p>
                  <div className="flex items-center justify-between pt-1.5 border-t border-border/70 text-[11px]">
                    <Badge variant="secondary" className="text-[10px]">
                      {link.source}
                    </Badge>
                    <span className="font-mono text-muted-foreground truncate max-w-[230px]">
                      {link.url.replace(/^https?:\/\//, "")}
                    </span>
                  </div>
                </a>
              ))}
            </div>

            <div className="rounded-lg border border-border bg-card p-3.5 space-y-2 text-xs">
              <div className="font-semibold text-foreground">Workbench shortcuts</div>
              <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                <div>
                  <kbd className="font-mono rounded border border-border-strong bg-surface-sunken px-1.5 py-0.5 text-foreground">
                    ⌘K
                  </kbd>{" "}
                  Command Palette
                </div>
                <div>
                  <kbd className="font-mono rounded border border-border-strong bg-surface-sunken px-1.5 py-0.5 text-foreground">
                    ⌘J
                  </kbd>{" "}
                  API Activity Log
                </div>
                <div>
                  <kbd className="font-mono rounded border border-border-strong bg-surface-sunken px-1.5 py-0.5 text-foreground">
                    ⌘/
                  </kbd>{" "}
                  Toggle Reference
                </div>
                <div>
                  <kbd className="font-mono rounded border border-border-strong bg-surface-sunken px-1.5 py-0.5 text-foreground">
                    /
                  </kbd>{" "}
                  Directory Search
                </div>
              </div>
            </div>
          </TabsContent>

          {/* TAB 3: TAILORED QUICK-REF CHEAT SHEET (OR OIDC/SAML PROTOCOL REF ON SSO ROUTES) */}
          <TabsContent value="protocol" className="space-y-3 mt-0">
            {guide.useOidcSamlProtocolRef ? (
              <>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter claims, SAML elements, or gotchas..."
                    className="h-8 pl-8 text-xs bg-card"
                  />
                </div>

            <div className="grid grid-cols-3 rounded-md border border-border-strong bg-background p-0.5 text-xs gap-0.5">
              {(
                [
                  { id: "compare", label: "OIDC vs SAML" },
                  { id: "claims", label: "Claims" },
                  { id: "gotchas", label: "Gotchas" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setProtocolSubTab(st.id)}
                  className={cn(
                    "py-1.5 rounded-sm font-medium transition-colors duration-150 cursor-pointer",
                    protocolSubTab === st.id
                      ? "bg-[var(--surface-selected)] border border-[var(--border-selected)] text-foreground font-semibold"
                      : "border border-transparent text-muted-foreground hover:text-foreground"
                  )}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {protocolSubTab === "compare" ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-border bg-card overflow-x-auto text-xs">
                  <div className="grid grid-cols-3 bg-surface-sunken font-semibold border-b border-border min-w-0">
                    <div className="p-2.5">Dimension</div>
                    <div className="p-2.5 border-l border-border text-primary">OIDC 1.0</div>
                    <div className="p-2.5 border-l border-border text-amber-500 dark:text-amber-400">
                      SAML 2.0
                    </div>
                  </div>
                  {[
                    ["Token Format", "Compact JSON (JWT)", "Signed XML Assertion"],
                    ["Transport", "REST / JSON + Redirects", "Browser Form POST / Redirect"],
                    ["Best For", "SPAs, Mobile, Next.js, APIs, M2M", "Enterprise SaaS, AWS, Legacy Web"],
                    ["Signature Check", "JWKS (RS256/ES256 via kid)", "X.509 Cert in IdP Metadata XML"],
                    ["API Authorization", "Built-in (OAuth2 Access Tokens)", "Authentication only (SSO)"],
                    [
                      "Verify Endpoint",
                      "/oidc/endpoint/default",
                      "/saml/sps/saml20ip/saml20/login",
                    ],
                  ].map(([dim, oidc, saml]) => (
                    <div
                      key={dim}
                      className="grid grid-cols-3 border-b border-border last:border-b-0 min-w-0"
                    >
                      <div className="p-2.5 font-medium text-foreground bg-muted/20 break-words">
                        {dim}
                      </div>
                      <div className="p-2.5 border-l border-border text-muted-foreground break-all">
                        {oidc}
                      </div>
                      <div className="p-2.5 border-l border-border text-muted-foreground break-all">
                        {saml}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
                  <div className="font-semibold text-foreground flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    Quick Decision Rule
                  </div>
                  <p className="text-muted-foreground leading-relaxed">
                    Choose <strong className="text-foreground">OpenID Connect (OIDC)</strong> for any
                    modern custom app (React, Next.js, Spring Boot, FastAPI, mobile, or
                    service-to-service APIs). Choose <strong className="text-foreground">SAML 2.0</strong>{" "}
                    when integrating enterprise SaaS or cloud consoles that mandate SAML XML assertions.
                  </p>
                </div>
              </div>
            ) : null}

            {protocolSubTab === "claims" ? (
              <div className="space-y-2.5">
                {filteredClaims.map((item) => (
                  <div
                    key={item.claim}
                    className="rounded-lg border border-border bg-card p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <code className="font-mono font-semibold text-primary text-[12px]">
                        {item.claim}
                      </code>
                      <Badge
                        variant={item.protocol === "OIDC / JWT" ? "info" : "warning"}
                        className="text-[10px]"
                      >
                        {item.protocol}
                      </Badge>
                    </div>
                    <p className="text-foreground/90 leading-relaxed">{item.meaning}</p>
                    <div className="flex flex-wrap items-center justify-between gap-1 pt-1 text-[11px] text-muted-foreground border-t border-border/60">
                      <span>Source: {item.verifySource}</span>
                      <span className="font-mono text-[10px] bg-secondary px-1.5 py-0.5 rounded">
                        {item.scopeOrLocation}
                      </span>
                    </div>
                  </div>
                ))}
                {filteredClaims.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    No claims match &ldquo;{query}&rdquo;.
                  </p>
                ) : null}
              </div>
            ) : null}

            {protocolSubTab === "gotchas" ? (
              <div className="space-y-2.5">
                {filteredGotchas.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-lg border border-border bg-card p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                      <h3 className="font-semibold text-foreground leading-snug">{g.title}</h3>
                    </div>
                    <p className="text-muted-foreground">
                      <strong className="text-foreground/90">Symptom:</strong> {g.symptom}
                    </p>
                    <p className="text-muted-foreground">
                      <strong className="text-foreground/90">Cause:</strong> {g.cause}
                    </p>
                    <div className="rounded bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1.5 text-emerald-700 dark:text-emerald-300">
                      <strong>Fix:</strong> {g.fix}
                    </div>
                  </div>
                ))}
                {filteredGotchas.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    No gotchas match &ldquo;{query}&rdquo;.
                  </p>
                ) : null}
              </div>
            ) : null}
              </>
            ) : (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      guide.cheatSheet?.searchPlaceholder ?? "Filter quick reference..."
                    }
                    className="h-8 pl-8 text-xs bg-card"
                  />
                </div>

                <div className="space-y-2.5">
                  {filteredCheatSheet.map((item) => (
                    <div
                      key={item.term}
                      className="rounded-lg border border-border bg-card p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <code className="font-mono font-semibold text-indigo-600 dark:text-indigo-300 text-[12px]">
                          {item.term}
                        </code>
                        {item.badge ? (
                          <Badge variant="secondary" className="text-[10px] shrink-0">
                            {item.badge}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-foreground/90 leading-relaxed">{item.summary}</p>
                      {item.code ? (
                        <pre className="rounded bg-surface-terminal text-emerald-300 border border-[#24324d] px-2.5 py-1.5 font-mono text-[11px] overflow-x-auto">
                          <code>{item.code}</code>
                        </pre>
                      ) : null}
                    </div>
                  ))}
                  {filteredCheatSheet.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-6">
                      No reference items match &ldquo;{query}&rdquo;.
                    </p>
                  ) : null}
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </aside>
  );
}

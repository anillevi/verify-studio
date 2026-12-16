"use client";

import React from "react";
import { ArrowRight, CheckCircle2, ChevronRight, HelpCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useWizard } from "@/components/wizard/wizard-context";

export function StepPreset() {
  const { setStep, config, experienceMode, selectProtocol, selectPreset, presetsForProtocol } = useWizard();
  return (
        <div className="space-y-5">
          {/* Protocol Selector (High-Contrast Selected State) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => selectProtocol("oidc")}
              className={cn(
                "rounded-lg p-5 text-left transition-colors duration-150 cursor-pointer",
                config.protocol === "oidc"
                  ? "border-2 border-border-selected bg-surface-selected shadow-sm"
                  : "border border-border bg-card hover:border-border-strong hover:bg-secondary/50"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  OpenID Connect 1.0 (OIDC)
                </span>
                {config.protocol === "oidc" ? (
                  <CheckCircle2 className="h-5 w-5 text-primary shrink-0" />
                ) : null}
              </div>
              <p
                className={cn(
                  "text-sm mt-1.5 leading-relaxed",
                  config.protocol === "oidc" ? "text-guided-text" : "text-muted-foreground"
                )}
              >
                JSON and REST identity built on OAuth 2.0. Best for React SPAs, Next.js, Spring
                Boot, FastAPI, mobile apps, and machine-to-machine APIs.
              </p>
            </button>

            <button
              type="button"
              onClick={() => selectProtocol("saml")}
              className={cn(
                "rounded-lg p-5 text-left transition-colors duration-150 cursor-pointer",
                config.protocol === "saml"
                  ? "border-2 border-amber-400 bg-amber-500/15 shadow-sm"
                  : "border border-border bg-card hover:border-border-strong hover:bg-secondary/50"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  SAML 2.0
                </span>
                {config.protocol === "saml" ? (
                  <CheckCircle2 className="h-5 w-5 text-amber-400 shrink-0" />
                ) : null}
              </div>
              <p
                className={cn(
                  "text-sm mt-1.5 leading-relaxed",
                  config.protocol === "saml" ? "text-foreground/90" : "text-muted-foreground"
                )}
              >
                XML-based enterprise SSO assertions. Best for AWS IAM Identity Center, commercial
                SaaS vendors, and SP-initiated enterprise portals.
              </p>
            </button>
          </div>

          {/* Collapsible Helper Link (Educational Hook) */}
          <details className="rounded-lg border border-border bg-surface-sunken px-4 py-3 text-[13px] group">
            <summary className="cursor-pointer font-medium text-primary flex items-center gap-1.5 list-none">
              <HelpCircle className="h-4 w-4" />
              Not sure whether to pick OIDC or SAML?
              <ChevronRight className="h-4 w-4 transition-transform duration-150 group-open:rotate-90" />
            </summary>
            <div className="mt-3 pt-3 border-t border-border grid grid-cols-1 md:grid-cols-2 gap-4 text-muted-foreground leading-relaxed">
              <div>
                <div className="font-semibold text-foreground mb-1">Pick OpenID Connect (OIDC) if:</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>You are writing custom web, SPA, mobile, or API code.</li>
                  <li>You need both user authentication (ID token) and API access tokens.</li>
                  <li>You prefer compact JSON JWTs verified via automatic JWKS discovery.</li>
                </ul>
              </div>
              <div>
                <div className="font-semibold text-foreground mb-1">Pick SAML 2.0 if:</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Your target vendor (e.g., AWS, Salesforce, Zendesk) requires SAML metadata XML.</li>
                  <li>You only need browser SSO and want X.509 signed XML assertions via HTTP POST.</li>
                </ul>
              </div>
            </div>
          </details>

          {/* Preset Grid */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[17px] font-semibold tracking-[-0.015em]">
                Select {config.protocol === "oidc" ? "an OIDC" : "a SAML 2.0"} preset
              </h2>
              <span className="text-[13px] text-muted-foreground">
                Pre-fills secure defaults you can adjust in Step 2
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {presetsForProtocol.map((preset) => {
                const selected = config.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectPreset(preset.id)}
                    className={cn(
                      "rounded-lg p-4 text-left transition-colors duration-150 flex flex-col justify-between gap-3 cursor-pointer",
                      selected
                        ? "border-2 border-border-selected bg-surface-selected shadow-sm"
                        : "border border-border bg-card hover:border-border-strong hover:bg-secondary/50"
                    )}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[15px] text-foreground flex items-center gap-2">
                          {selected ? (
                            <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                          ) : null}
                          {preset.title}
                        </span>
                        <span
                          className={cn(
                            "text-xs font-mono shrink-0",
                            selected ? "text-foreground/90 font-medium" : "text-muted-foreground"
                          )}
                        >
                          {preset.badge}
                        </span>
                      </div>
                      <p
                        className={cn(
                          "text-[13px] leading-snug",
                          selected ? "text-foreground/90" : "text-muted-foreground"
                        )}
                      >
                        {preset.subtitle}
                      </p>
                    </div>

                    {experienceMode === "guided" ? (
                      <div
                        className={cn(
                          "pt-2.5 border-t text-[13px] leading-relaxed flex items-start gap-2",
                          selected
                            ? "border-border-selected/35 text-guided-text"
                            : "border-border text-guided-text/90"
                        )}
                      >
                        <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <span>{preset.guidedRationale}</span>
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button onClick={() => setStep(2)}>
              Continue to Sign-On Config
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
  );
}

"use client";

import React, { } from "react";
import {
  ArrowRight,
  Radio,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHar } from "@/components/har/har-context";

export function HarActions() {
  const { handleCloneToWizard, handleInspectCapturedInXRay, handleRerunInXRay, hasCapturedArtifact, report, showSsoActions } = useHar();
  if (!report) return null;
  return (
    <>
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
    </>
  );
}

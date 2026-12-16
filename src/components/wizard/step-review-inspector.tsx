"use client";

import React from "react";
import { Check, Code2, Copy, Loader2, Lock, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWizard } from "@/components/wizard/wizard-context";

export function StepReviewInspector() {
  const { resetWizard, dryRun, demoMode, safeMode, setSafeMode, tenantUrl, payloadJson, curlCommand, starterKit, provisioning, provisionError, provisionedApp, copiedKey, copyText, handleProvision } = useWizard();
  return (
    <>
          {/* Live JSON Payload & cURL Inspector */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-primary" />
                    Live Verify API Payload Inspector
                  </CardTitle>
                  <CardDescription className="mt-0.5">
                    Target endpoint:{" "}
                    <code className="font-mono text-foreground">
                      POST {tenantUrl}/v1.0/applications
                    </code>
                  </CardDescription>
                </div>

                {!provisionedApp ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    {!demoMode && safeMode ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSafeMode(false)}
                        className="border-emerald-500/40 text-emerald-400"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Safe Mode Active — Unlock Writes
                      </Button>
                    ) : null}
                    <Button
                      onClick={() => void handleProvision()}
                      disabled={provisioning || (!demoMode && safeMode) || !dryRun.canCreate}
                      title={dryRun.canCreate ? undefined : "Fix the blockers in the dry run first"}
                      data-testid="wizard-provision"
                    >
                      {provisioning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Rocket className="h-4 w-4" />
                      )}
                      {demoMode ? "Create on practice tenant" : "Provision in IBM Verify"}
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      resetWizard();
                    }}
                  >
                    Create Another App
                  </Button>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {provisionError ? (
                <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs space-y-1">
                  <div className="font-semibold text-red-300">
                    Provisioning Failed {provisionError.status ? `(HTTP ${provisionError.status})` : ""}
                  </div>
                  {provisionError.messageId ? (
                    <div className="font-mono text-[11px] text-red-300/90">
                      messageId: {provisionError.messageId}
                    </div>
                  ) : null}
                  <div className="text-muted-foreground">{provisionError.messageDescription}</div>
                </div>
              ) : null}

              <Tabs defaultValue="json">
                <TabsList className="flex flex-wrap h-auto">
                  <TabsTrigger value="json">JSON Body</TabsTrigger>
                  <TabsTrigger value="curl">cURL Command</TabsTrigger>
                  <TabsTrigger value="starter">{starterKit.codeFilename}</TabsTrigger>
                  <TabsTrigger value="env">{starterKit.envFilename}</TabsTrigger>
                </TabsList>

                <TabsContent value="json" className="relative">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute right-2.5 top-2.5 h-7 text-xs"
                    onClick={() => void copyText("json", payloadJson)}
                  >
                    {copiedKey === "json" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "json" ? "Copied" : "Copy JSON"}
                  </Button>
                  <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-28 overflow-x-auto max-h-[420px] text-xs font-mono leading-relaxed">
                    <code>{payloadJson}</code>
                  </pre>
                </TabsContent>

                <TabsContent value="curl" className="relative">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute right-2.5 top-2.5 h-7 text-xs"
                    onClick={() => void copyText("curl", curlCommand)}
                  >
                    {copiedKey === "curl" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "curl" ? "Copied" : "Copy cURL"}
                  </Button>
                  <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-28 overflow-x-auto max-h-[420px] text-xs font-mono leading-relaxed">
                    <code>{curlCommand}</code>
                  </pre>
                </TabsContent>

                <TabsContent value="starter" className="relative">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute right-2.5 top-2.5 h-7 text-xs"
                    onClick={() => void copyText("starterPreviewCode", starterKit.code)}
                  >
                    {copiedKey === "starterPreviewCode" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "starterPreviewCode" ? "Copied" : "Copy"}
                  </Button>
                  <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-28 overflow-x-auto max-h-[420px] text-xs font-mono leading-relaxed">
                    <code>{starterKit.code}</code>
                  </pre>
                </TabsContent>

                <TabsContent value="env" className="relative">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="absolute right-2.5 top-2.5 h-7 text-xs"
                    onClick={() => void copyText("starterPreviewEnv", starterKit.envContent)}
                  >
                    {copiedKey === "starterPreviewEnv" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "starterPreviewEnv" ? "Copied" : "Copy"}
                  </Button>
                  <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-28 overflow-x-auto max-h-[420px] text-xs font-mono leading-relaxed">
                    <code>{starterKit.envContent}</code>
                  </pre>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

    </>
  );
}

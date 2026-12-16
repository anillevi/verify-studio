"use client";

import React from "react";
import { Check, CheckCircle2, Copy, Eye, EyeOff, FileCode2, KeyRound, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CredentialField } from "@/components/wizard/credential-field";
import { useWizard } from "@/components/wizard/wizard-context";

export function StepReviewResult() {
  const { starterKit, provisionedApp, secretRevealed, setSecretRevealed, copiedKey, copyText, handleSendToXRay } = useWizard();
  if (!provisionedApp) return null;
  return (

            <div className="space-y-5">
              <Card className="border-emerald-500/40 bg-emerald-500/5">
                <CardHeader className="pb-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      <div>
                        <CardTitle className="text-base">
                          Application Provisioned: {provisionedApp.name}
                        </CardTitle>
                        <CardDescription>
                          {provisionedApp.isDemo
                            ? "Simulated in Demo Mode (demo.verify.ibm.com) — added to your session app list."
                            : "Created live via POST /v1.0/applications on your Verify tenant."}
                        </CardDescription>
                      </div>
                    </div>

                    <Button onClick={handleSendToXRay} className="shrink-0">
                      <Radio className="h-4 w-4" />
                      Test in Token X-Ray →
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <CredentialField
                      label="Application ID"
                      value={provisionedApp.id}
                      copied={copiedKey === "appId"}
                      onCopy={() => void copyText("appId", provisionedApp.id)}
                    />
                    {provisionedApp.clientId ? (
                      <CredentialField
                        label="Client ID"
                        value={provisionedApp.clientId}
                        copied={copiedKey === "clientId"}
                        onCopy={() => void copyText("clientId", provisionedApp.clientId!)}
                      />
                    ) : null}
                    {provisionedApp.clientSecret ? (
                      <div className="rounded-md border border-amber-500/30 bg-background/80 p-2.5 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-amber-400 flex items-center gap-1">
                            <KeyRound className="h-3 w-3" />
                            Client Secret (One-Time Copy)
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() => setSecretRevealed(!secretRevealed)}
                              aria-label={secretRevealed ? "Hide secret" : "Reveal secret"}
                            >
                              {secretRevealed ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() => void copyText("secret", provisionedApp.clientSecret!)}
                              aria-label="Copy client secret"
                            >
                              {copiedKey === "secret" ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                        </div>
                        <div className="font-mono text-[11px] break-all text-foreground">
                          {secretRevealed
                            ? provisionedApp.clientSecret
                            : "•".repeat(Math.min(32, provisionedApp.clientSecret.length))}
                        </div>
                      </div>
                    ) : null}
                    {provisionedApp.discoveryUrl ? (
                      <CredentialField
                        label="OIDC Discovery URL"
                        value={provisionedApp.discoveryUrl}
                        copied={copiedKey === "discovery"}
                        onCopy={() => void copyText("discovery", provisionedApp.discoveryUrl!)}
                      />
                    ) : null}
                    {provisionedApp.samlSsoUrl ? (
                      <CredentialField
                        label="Verify SAML SSO URL"
                        value={provisionedApp.samlSsoUrl}
                        copied={copiedKey === "samlSso"}
                        onCopy={() => void copyText("samlSso", provisionedApp.samlSsoUrl!)}
                      />
                    ) : null}
                    {provisionedApp.samlMetadataUrl ? (
                      <CredentialField
                        label="Verify IdP Metadata URL"
                        value={provisionedApp.samlMetadataUrl}
                        copied={copiedKey === "samlMeta"}
                        onCopy={() => void copyText("samlMeta", provisionedApp.samlMetadataUrl!)}
                      />
                    ) : null}
                  </div>
                </CardContent>
              </Card>

              {/* Auto-Generated Starter Kit */}
              {starterKit ? (
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <CardTitle className="flex items-center gap-2">
                          <FileCode2 className="h-4 w-4 text-primary" />
                          Auto-Generated Starter Kit
                        </CardTitle>
                        <CardDescription className="mt-0.5">
                          Pre-filled with your new application&apos;s real Verify endpoints and{" "}
                          <code className="font-mono">client_id</code> ·{" "}
                          <span className="font-mono text-foreground">{starterKit.installHint}</span>
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <Tabs defaultValue="code">
                      <TabsList>
                        <TabsTrigger value="code">{starterKit.codeFilename}</TabsTrigger>
                        <TabsTrigger value="env">{starterKit.envFilename}</TabsTrigger>
                      </TabsList>

                      <TabsContent value="code" className="relative">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="absolute right-2.5 top-2.5 h-7 text-xs"
                          onClick={() => void copyText("starterCode", starterKit.code)}
                        >
                          {copiedKey === "starterCode" ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === "starterCode" ? "Copied" : "Copy"}
                        </Button>
                        <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-24 overflow-x-auto text-xs font-mono leading-relaxed">
                          <code>{starterKit.code}</code>
                        </pre>
                      </TabsContent>

                      <TabsContent value="env" className="relative">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="absolute right-2.5 top-2.5 h-7 text-xs"
                          onClick={() => void copyText("starterEnv", starterKit.envContent)}
                        >
                          {copiedKey === "starterEnv" ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === "starterEnv" ? "Copied" : "Copy"}
                        </Button>
                        <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 pr-24 overflow-x-auto text-xs font-mono leading-relaxed">
                          <code>{starterKit.envContent}</code>
                        </pre>
                      </TabsContent>
                    </Tabs>
                  </CardContent>
                </Card>
              ) : null}
            </div>
  );
}

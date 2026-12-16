"use client";

/** Right pane: signature banner, diagnostics, claim table, raw view (extracted from token-xray.tsx, unchanged). */
import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Info, KeyRound, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConceptPopover } from "@/components/learning/concept-popover";
import type { XRayDiagnostic } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useXRay } from "@/components/xray/xray-context";

export function XRayInspectionView() {
  const { inspection, countdown } = useXRay();
  if (!inspection) return null;
  return (
    <>
              {/* 1. Signature & Trust Verification Banner */}
              {inspection.kind === "jwt" && inspection.signatureVerification ? (
                <Card
                  className={cn(
                    inspection.signatureVerification.status === "verified" ||
                      inspection.signatureVerification.status === "demo-verified"
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : inspection.signatureVerification.status === "invalid"
                        ? "border-red-500/40 bg-red-500/5"
                        : "border-amber-500/40 bg-amber-500/5"
                  )}
                >
                  <CardContent className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {inspection.signatureVerification.status === "verified" ||
                        inspection.signatureVerification.status === "demo-verified" ? (
                          <Badge variant="success" className="text-xs py-1 px-2.5">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified Signature
                          </Badge>
                        ) : inspection.signatureVerification.status === "invalid" ? (
                          <Badge variant="destructive" className="text-xs py-1 px-2.5">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Invalid Signature
                          </Badge>
                        ) : (
                          <Badge variant="warning" className="text-xs py-1 px-2.5">
                            <ShieldQuestion className="h-3.5 w-3.5" />
                            Unverified
                          </Badge>
                        )}

                        {inspection.signatureVerification.algorithm ? (
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            alg: {inspection.signatureVerification.algorithm}
                          </Badge>
                        ) : null}

                        {inspection.signatureVerification.kid ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] bg-background/70 border border-border rounded px-2 py-0.5">
                            <KeyRound className="h-3 w-3 text-primary" />
                            kid: {inspection.signatureVerification.kid}
                            <ConceptPopover term="kid" />
                          </span>
                        ) : null}

                        <ConceptPopover
                          term="asymmetric_verification"
                          label="How JWKS works"
                        />
                      </div>

                      {countdown ? (
                        <Badge
                          variant={countdown.isExpired ? "destructive" : "outline"}
                          className="font-mono text-[11px]"
                        >
                          <Clock className="h-3 w-3" />
                          {countdown.label}
                        </Badge>
                      ) : null}
                    </div>

                    <p className="text-xs text-muted-foreground">
                      {inspection.signatureVerification.message}
                    </p>
                  </CardContent>
                </Card>
              ) : null}

              {/* SAML Summary Banner */}
              {inspection.kind === "saml" && inspection.samlSummary ? (
                <Card className="border-amber-500/35 bg-amber-500/5">
                  <CardContent className="p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="warning">SAML 2.0 Assertion</Badge>
                        <Badge
                          variant={
                            inspection.samlSummary.signaturePresent ? "success" : "destructive"
                          }
                        >
                          {inspection.samlSummary.signaturePresent
                            ? "XML Signature Present"
                            : "Unsigned XML"}
                        </Badge>
                      </div>
                      {inspection.samlSummary.statusCode ? (
                        <span className="font-mono text-[11px] text-emerald-400">
                          {inspection.samlSummary.statusCode.split(":").pop()}
                        </span>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-muted-foreground">
                      {inspection.samlSummary.nameId ? (
                        <div>
                          <span className="text-foreground font-medium">NameID: </span>
                          <code className="font-mono">{inspection.samlSummary.nameId}</code>
                        </div>
                      ) : null}
                      {inspection.samlSummary.destination ? (
                        <div className="truncate">
                          <span className="text-foreground font-medium">Destination: </span>
                          <code className="font-mono">{inspection.samlSummary.destination}</code>
                        </div>
                      ) : null}
                      {inspection.samlSummary.audience ? (
                        <div className="truncate">
                          <span className="text-foreground font-medium">Audience: </span>
                          <code className="font-mono">{inspection.samlSummary.audience}</code>
                        </div>
                      ) : null}
                      {inspection.samlSummary.authnContext ? (
                        <div className="truncate">
                          <span className="text-foreground font-medium">AuthnContext: </span>
                          <code className="font-mono">
                            {inspection.samlSummary.authnContext.split(":").pop()}
                          </code>
                        </div>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* 2. Verify SaaS Diagnostics Engine */}
              <Card>
                <CardHeader className="pb-2.5">
                  <CardTitle className="text-sm flex items-center justify-between">
                    <span>IBM Verify SaaS Diagnostics Engine</span>
                    <Badge variant="secondary" className="text-[10px]">
                      {inspection.diagnostics.length} checks
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {inspection.diagnostics.map((d) => (
                    <DiagnosticCard key={d.id} diagnostic={d} />
                  ))}
                </CardContent>
              </Card>

              {/* 3. Claim-to-Source Mapping Table */}
              {inspection.claims.length > 0 ? (
                <Card>
                  <CardHeader className="pb-2.5">
                    <CardTitle className="text-sm">
                      {inspection.kind === "saml"
                        ? "SAML Subject & Attribute Mapping Table"
                        : "Claim-to-Source Mapping Table"}
                    </CardTitle>
                    <CardDescription>
                      Decoded claims mapped to their likely IBM Verify Cloud Directory
                      source and OIDC scope requirement.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border text-left text-muted-foreground">
                            <th className="pb-2 pr-3 font-medium">Claim / Attribute</th>
                            <th className="pb-2 pr-3 font-medium">Decoded Value</th>
                            <th className="pb-2 pr-3 font-medium">Likely Verify Source</th>
                            <th className="pb-2 font-medium">Scope</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {inspection.claims.map((row) => (
                            <tr key={row.name} className="align-top hover:bg-secondary/20">
                              <td className="py-2.5 pr-3">
                                <div className="font-mono font-semibold text-primary">
                                  {row.name}
                                </div>
                                <div className="text-[10px] text-muted-foreground max-w-[180px] leading-snug mt-0.5">
                                  {row.plainEnglish}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-[11px] break-all max-w-[240px]">
                                <div className="text-foreground">{row.displayValue}</div>
                                {row.formattedTimestamp ? (
                                  <div className="text-[10px] text-emerald-400 light:text-emerald-700 mt-0.5">
                                    {row.formattedTimestamp}
                                  </div>
                                ) : null}
                              </td>
                              <td className="py-2.5 pr-3 text-[11px] text-muted-foreground">
                                {row.verifySource}
                              </td>
                              <td className="py-2.5">
                                {row.scopeRequirement ? (
                                  <Badge variant="secondary" className="font-mono text-[10px]">
                                    {row.scopeRequirement}
                                  </Badge>
                                ) : (
                                  <span className="text-muted-foreground text-[10px]">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* 4. Raw Decoded JSON / SAML XML Inspector */}
              <Card>
                <CardHeader className="pb-2.5">
                  <CardTitle className="text-sm">Raw Decoded Structure</CardTitle>
                </CardHeader>
                <CardContent>
                  {inspection.kind === "jwt" ? (
                    <Tabs defaultValue="payload">
                      <TabsList>
                        <TabsTrigger value="payload">Payload JSON</TabsTrigger>
                        <TabsTrigger value="header">Protected Header</TabsTrigger>
                        <TabsTrigger value="raw">Raw JWT</TabsTrigger>
                      </TabsList>
                      <TabsContent value="payload">
                        <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 text-xs font-mono overflow-x-auto max-h-[360px] leading-relaxed">
                          <code>{JSON.stringify(inspection.payload, null, 2)}</code>
                        </pre>
                      </TabsContent>
                      <TabsContent value="header">
                        <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                          <code>{JSON.stringify(inspection.header, null, 2)}</code>
                        </pre>
                      </TabsContent>
                      <TabsContent value="raw">
                        <div className="rounded-lg border border-[#24324d] bg-surface-terminal text-[#9fb0cc] p-4 text-xs font-mono break-all leading-relaxed">
                          {inspection.raw}
                        </div>
                      </TabsContent>
                    </Tabs>
                  ) : inspection.kind === "saml" && inspection.samlSummary ? (
                    <pre className="rounded-lg border border-[#24324d] bg-surface-terminal text-surface-terminal-foreground p-4 text-xs font-mono overflow-x-auto max-h-[400px] leading-relaxed">
                      <code>{inspection.samlSummary.formattedXml}</code>
                    </pre>
                  ) : (
                    <div className="rounded-lg border border-[#24324d] bg-surface-terminal text-[#9fb0cc] p-4 text-xs font-mono break-all leading-relaxed">
                      {inspection.raw}
                    </div>
                  )}
                </CardContent>
              </Card>
    </>
  );
}



function DiagnosticCard({ diagnostic }: { diagnostic: XRayDiagnostic }) {
  const styles = {
    pass: {
      box: "border-emerald-500/25 bg-emerald-500/8",
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />,
      title: "text-emerald-400 light:text-emerald-700",
    },
    warning: {
      box: "border-amber-500/30 bg-amber-500/10",
      icon: <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />,
      title: "text-amber-400 light:text-amber-700",
    },
    error: {
      box: "border-red-500/30 bg-red-500/10",
      icon: <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />,
      title: "text-red-400 light:text-red-700",
    },
    info: {
      box: "border-blue-500/25 bg-blue-500/10",
      icon: <Info className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />,
      title: "text-blue-400 light:text-blue-700",
    },
  }[diagnostic.severity];

  return (
    <div className={cn("rounded-md border p-3 text-xs space-y-1", styles.box)}>
      <div className="flex items-start gap-2">
        {styles.icon}
        <div className="space-y-1 min-w-0">
          <div className={cn("font-semibold", styles.title)}>{diagnostic.title}</div>
          <p className="text-foreground/90 leading-relaxed">{diagnostic.explanation}</p>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            <strong className="text-foreground/80">Why it matters:</strong>{" "}
            {diagnostic.whyItMatters}
          </p>
          {diagnostic.fix ? (
            <div className="pt-1 text-[11px] text-foreground">
              <strong className="text-primary">How to fix in Verify:</strong> {diagnostic.fix}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

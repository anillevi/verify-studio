"use client";

/** Right pane: userinfo, loading, error and empty states (extracted from token-xray.tsx, unchanged). */
import React from "react";
import { AlertCircle, Check, Copy, FileCode, Loader2, Play, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useXRay } from "@/components/xray/xray-context";

export function XRayResultState() {
  const { mode, selectedArtifact, liveRun, inspecting, inspectError, inspection, copiedKey, copyText, handleRunLiveFlow, loadSampleToken } = useXRay();
  return mode === "live" && selectedArtifact === "userinfo" && liveRun?.userinfo ? (
            <Card>
              <CardHeader className="pb-3 flex flex-row items-center justify-between">
                <div>
                  <CardTitle>/userinfo Endpoint Response</CardTitle>
                  <CardDescription>
                    Live Cloud Directory profile attributes retrieved using{" "}
                    <code className="font-mono">Authorization: Bearer &lt;access_token&gt;</code>
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void copyText("userinfo", JSON.stringify(liveRun.userinfo, null, 2))
                  }
                >
                  {copiedKey === "userinfo" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy JSON
                </Button>
              </CardHeader>
              <CardContent>
                <pre className="rounded-lg border border-border bg-background p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                  <code>{JSON.stringify(liveRun.userinfo, null, 2)}</code>
                </pre>
              </CardContent>
            </Card>
          ) : inspecting ? (
            <Card className="p-12 text-center space-y-2">
              <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
              <p className="text-xs text-muted-foreground">
                Decoding payload &amp; verifying cryptographic trust against Verify JWKS...
              </p>
            </Card>
          ) : inspectError ? (
            <Card className="border-red-500/30 bg-red-500/5 p-5 text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {inspectError}
            </Card>
          ) : !inspection ? (
            <Card className="border-dashed p-10 text-center space-y-3">
              <Radio className="h-8 w-8 text-muted-foreground/50 mx-auto" />
              <div className="space-y-1">
                <h2 className="text-sm font-semibold">Ready for X-Ray Inspection</h2>
                <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                  Run a live (or Demo Mode) OIDC PKCE flow on the left, or switch to{" "}
                  <strong className="text-foreground">Manual Paste</strong> to inspect any JWT or
                  SAML 2.0 assertion instantly.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <Button size="sm" onClick={() => void handleRunLiveFlow()}>
                  <Play className="h-3.5 w-3.5" />
                  Quick Demo OIDC Flow
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void loadSampleToken("saml")}
                >
                  <FileCode className="h-3.5 w-3.5" />
                  Load Sample SAML 2.0
                </Button>
              </div>
            </Card>
          ) : null;
}

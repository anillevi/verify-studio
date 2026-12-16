"use client";

/** Manual paste / sample inspector (extracted from token-xray.tsx, unchanged). */
import React from "react";
import { Loader2, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { useXRay } from "@/components/xray/xray-context";

export function XRayPasteInspector() {
  const { pasteInput, setPasteInput, loadingSample, inspecting, setInspection, inspectValue, loadSampleToken } = useXRay();
  return (
            <div className="rounded-lg border border-border bg-surface-sunken p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] flex items-center gap-2">
                  Manual paste inspector
                  <ConceptPopover term="jwks" />
                </h2>
                <p className="text-[13px] text-muted-foreground leading-relaxed">
                  Paste any raw JWT, opaque access token, or Base64/XML{" "}
                  <code className="font-mono text-foreground">SAMLResponse</code> to decode and
                  verify instantly.
                </p>
              </div>

              {/* Clean Select Sample Loader (no button wall) */}
              <div className="space-y-1.5">
                <Label className="text-[13px]">Load a sample payload</Label>
                <Select
                  value=""
                  onValueChange={(val) => {
                    if (
                      val === "valid_id" ||
                      val === "expired_id" ||
                      val === "opaque_at" ||
                      val === "saml"
                    ) {
                      void loadSampleToken(val);
                    }
                  }}
                >
                  <SelectTrigger className="bg-card text-[13px]" aria-label="Sample token">
                    <SelectValue
                      placeholder={
                        loadingSample ? "Loading sample token..." : "Choose a sample OIDC or SAML token..."
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="valid_id">Valid Verify OIDC ID token (RS256)</SelectItem>
                    <SelectItem value="expired_id">Expired Verify OIDC ID token</SelectItem>
                    <SelectItem value="opaque_at">Opaque Verify access token</SelectItem>
                    <SelectItem value="saml">Verify SAML 2.0 assertion (Base64)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Textarea
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                rows={10}
                placeholder="eyJhbGciOiJSUzI1NiIsImtpZCI6Ii4uLiJ9... or Base64 SAMLResponse / <samlp:Response>..."
                className="font-mono text-xs leading-relaxed bg-surface-terminal text-surface-terminal-foreground border-[#24324d] placeholder:text-[#7a8cad]"
              />

              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPasteInput("");
                    setInspection(null);
                  }}
                >
                  Clear
                </Button>
                <Button
                  type="button"
                  onClick={() => void inspectValue(pasteInput)}
                  disabled={inspecting || !pasteInput.trim()}
                >
                  {inspecting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Radio className="h-4 w-4" />
                  )}
                  Inspect token / SAML
                </Button>
              </div>
            </div>
  );
}

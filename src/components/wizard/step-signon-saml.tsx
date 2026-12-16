"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import type { WizardConfigState } from "@/lib/types";
import { useWizard } from "@/components/wizard/wizard-context";

export function StepSignonSaml() {
  const { config, setConfig } = useWizard();
  return (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  SAML 2.0 Sign-On Configuration
                  <ConceptPopover term="sp_initiated" label="SP-Initiated" />
                </CardTitle>
                <CardDescription>
                  Configure Service Provider Entity ID, ACS URL, NameID format, and XML signature
                  options.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="saml-provider-id" className="flex items-center gap-1.5">
                    Provider ID / Entity ID
                    <ConceptPopover term="entity_id" />
                  </Label>
                  <Input
                    id="saml-provider-id"
                    value={config.providerId}
                    onChange={(e) => setConfig({ ...config, providerId: e.target.value })}
                    placeholder="https://app.example.com/saml/metadata"
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="saml-acs" className="flex items-center gap-1.5">
                    Assertion Consumer Service (ACS) URL
                    <ConceptPopover term="acs_url" />
                  </Label>
                  <Input
                    id="saml-acs"
                    value={config.acsUrl}
                    onChange={(e) => setConfig({ ...config, acsUrl: e.target.value })}
                    placeholder="https://app.example.com/saml/acs"
                    className="font-mono text-xs"
                  />
                  <GuidedCallout>
                    IBM Verify sends the Base64-encoded SAMLResponse via browser HTTP POST directly
                    to this URL and sets it as the XML <code className="font-mono">Destination</code>{" "}
                    attribute.
                  </GuidedCallout>
                </div>

                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5">
                    NameID Format
                    <ConceptPopover term="nameid" />
                  </Label>
                  <Select
                    value={config.nameIdFormat}
                    onValueChange={(val) =>
                      setConfig({
                        ...config,
                        nameIdFormat: val as WizardConfigState["nameIdFormat"],
                      })
                    }
                  >
                    <SelectTrigger className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email">
                        Email Address (urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress)
                      </SelectItem>
                      <SelectItem value="username">
                        Username / Unspecified (urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified)
                      </SelectItem>
                      <SelectItem value="persistent">
                        Persistent ID (urn:oasis:names:tc:SAML:2.0:nameid-format:persistent)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        Sign SAML Assertion
                        <ConceptPopover term="sign_assertion_response" />
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Places RSA-SHA256 signature inside &lt;saml:Assertion&gt;
                      </div>
                    </div>
                    <Switch
                      aria-label="Sign SAML Assertion"
                      checked={config.signAssertion}
                      onCheckedChange={(checked) =>
                        setConfig({ ...config, signAssertion: checked })
                      }
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold">Sign SAML Response</div>
                      <div className="text-[11px] text-muted-foreground">
                        Signs outer &lt;samlp:Response&gt; envelope
                      </div>
                    </div>
                    <Switch
                      aria-label="Sign SAML Response"
                      checked={config.signResponse}
                      onCheckedChange={(checked) =>
                        setConfig({ ...config, signResponse: checked })
                      }
                    />
                  </label>
                </div>
              </CardContent>
            </Card>
  );
}

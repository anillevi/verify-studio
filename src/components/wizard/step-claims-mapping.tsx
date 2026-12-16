"use client";

import React from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GuidedCallout } from "@/components/learning/concept-popover";
import { useWizard } from "@/components/wizard/wizard-context";

export function StepClaimsMapping() {
  const { config, directoryAttributes, attributesLoading, addAttributeMapping, updateAttributeMapping, removeAttributeMapping } = useWizard();
  return (
    <>
          {/* Attribute Mapping Builder */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle>
                  {config.protocol === "oidc"
                    ? "OIDC Claim & Attribute Mapping Builder"
                    : "SAML Attribute Statement Mapping Builder"}
                </CardTitle>
                <CardDescription className="mt-0.5">
                  Loaded from <code className="font-mono text-[11px]">GET /v1.0/attributes</code>{" "}
                  ({directoryAttributes.length} Verify Cloud Directory attributes available)
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => addAttributeMapping("", "department")}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Mapping
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <GuidedCallout>
                Map your application&apos;s expected claim or SAML attribute name (left) to a Cloud
                Directory source attribute (right). Adding{" "}
                <code className="font-mono">groupIds</code> lets your app enforce role-based access
                control directly from Verify tokens.
              </GuidedCallout>

              {attributesLoading ? (
                <div className="py-4 text-xs text-muted-foreground flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading Verify directory attributes...
                </div>
              ) : null}

              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-medium text-muted-foreground">
                  <div className="col-span-5">
                    {config.protocol === "oidc" ? "Target JWT Claim Name" : "Target SAML Attribute"}
                  </div>
                  <div className="col-span-6">IBM Verify Cloud Directory Attribute</div>
                  <div className="col-span-1" />
                </div>

                {config.attributeMappings.map((row) => (
                  <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-5">
                      <Input
                        value={row.targetName}
                        onChange={(e) =>
                          updateAttributeMapping(row.id, "targetName", e.target.value)
                        }
                        placeholder="e.g., groups"
                        className="font-mono text-xs h-8"
                      />
                    </div>
                    <div className="col-span-6">
                      <Select
                        value={row.sourceAttribute}
                        onValueChange={(val) =>
                          updateAttributeMapping(row.id, "sourceAttribute", val)
                        }
                      >
                        <SelectTrigger className="h-8 text-xs font-mono">
                          <SelectValue placeholder="Choose directory attribute..." />
                        </SelectTrigger>
                        <SelectContent>
                          {directoryAttributes.map((attr) => (
                            <SelectItem key={attr.id} value={attr.name}>
                              <span className="font-mono">{attr.name}</span>
                              <span className="text-muted-foreground ml-1.5 text-[10px]">
                                — {attr.description}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => removeAttributeMapping(row.id)}
                        aria-label="Remove mapping"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

    </>
  );
}

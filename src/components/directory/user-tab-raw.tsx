"use client";

/** User inspector: Raw SCIM tab (extracted from directory-console.tsx, unchanged). */
import React from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { useDirectory } from "@/components/directory/directory-context";

export function UserRawTab() {
  const { selectedUser, copiedId, copyText } = useDirectory();
  if (!selectedUser) return null;
  return (
    <>
                      <TabsContent value="raw" className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            Complete SCIM 2.0 payload returned by{" "}
                            <code className="font-mono">GET /v2.0/Users/{selectedUser.id}</code>
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void copyText(
                                "raw-scim",
                                JSON.stringify(selectedUser.raw ?? selectedUser, null, 2)
                              )
                            }
                          >
                            {copiedId === "raw-scim" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            {copiedId === "raw-scim" ? "Copied" : "Copy JSON"}
                          </Button>
                        </div>
                        <pre className="rounded-md border border-border bg-surface-sunken p-3 text-xs font-mono text-foreground overflow-x-auto max-h-[420px]">
                          {JSON.stringify(selectedUser.raw ?? selectedUser, null, 2)}
                        </pre>
                      </TabsContent>
    </>
  );
}

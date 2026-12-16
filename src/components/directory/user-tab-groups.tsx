"use client";

/** User inspector: Groups tab (extracted from directory-console.tsx, unchanged). */
import React from "react";
import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { useDirectory } from "@/components/directory/directory-context";

export function UserGroupsTab() {
  const { setTab, setQuery, selectedUser, fetchList } = useDirectory();
  if (!selectedUser) return null;
  return (
    <>
                      <TabsContent value="groups" className="space-y-3">
                        {selectedUser.groups.length === 0 ? (
                          <div className="rounded-md border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                            This user does not belong to any Cloud Directory groups.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {selectedUser.groups.map((g) => (
                              <div
                                key={g.id}
                                className="rounded-md border border-border bg-surface-sunken px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-foreground truncate">
                                    {g.displayName}
                                  </div>
                                  <div className="font-mono text-[11px] text-muted-foreground">
                                    Group ID: {g.id}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setQuery(g.displayName);
                                    setTab("groups");
                                    void fetchList(g.displayName, "groups");
                                  }}
                                >
                                  View group
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </TabsContent>
    </>
  );
}

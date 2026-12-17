"use client";

/** Groups tab (extracted from directory-console.tsx, unchanged). */
import React from "react";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TabsContent } from "@/components/ui/tabs";
import { useDirectory } from "@/components/directory/directory-context";

export function DirectoryGroupsTab() {
  const { setTab, groups, loadingList, setSelectedUserId } = useDirectory();
  return (
    <>
        <TabsContent value="groups" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              Direct group members hydrated from <code className="font-mono">GET /v2.0/Groups/&#123;id&#125;</code>
              <ConceptPopover term="group_member_hydration" />
            </span>
          </div>
          <GuidedCallout title="Reading group memberships">
            Click any hydrated member pill below to jump straight to that user&apos;s 360° profile.
            In IBM Verify OIDC/SAML apps, group names are commonly emitted via the{" "}
            <code className="font-mono">groupIds</code> claim or filtered in the Attribute Function Playground.
          </GuidedCallout>
          {groups.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                {loadingList ? "Loading SCIM groups..." : "No groups found."}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {groups.map((g) => (
                <Card key={g.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base truncate">{g.displayName}</CardTitle>
                      <span className="font-mono text-xs text-muted-foreground shrink-0">
                        {g.memberCount} member(s)
                      </span>
                    </div>
                    {g.description ? (
                      <CardDescription className="text-xs">{g.description}</CardDescription>
                    ) : null}
                  </CardHeader>
                  <CardContent>
                    {g.members.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {g.members.slice(0, 16).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            title={[m.displayName, m.userName, m.email, m.realm]
                              .filter(Boolean)
                              .join(" · ")}
                            onClick={() => {
                              if (m.type?.toLowerCase() !== "group") {
                                setTab("users");
                                setSelectedUserId(m.id);
                              }
                            }}
                            className="rounded px-2 py-0.5 text-xs bg-surface-sunken border border-border hover:border-[var(--border-selected)] hover:bg-[var(--surface-selected)] text-foreground cursor-pointer transition-colors duration-150"
                          >
                            {m.displayName}
                          </button>
                        ))}
                        {g.members.length > 16 ? (
                          <span className="text-xs text-muted-foreground self-center">
                            +{g.members.length - 16} more
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground">No direct members listed.</p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
    </>
  );
}

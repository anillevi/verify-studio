"use client";

/** User inspector: Profile tab (extracted from directory-console.tsx, unchanged). */
import React from "react";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { TabsContent } from "@/components/ui/tabs";
import { useDirectory } from "@/components/directory/directory-context";

export function UserProfileTab() {
  const { selectedUser } = useDirectory();
  if (!selectedUser) return null;
  return (
    <>
                      <TabsContent value="profile" className="space-y-4">
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-foreground">
                            Identity &amp; contact
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {[
                              { label: "Username", value: selectedUser.userName },
                              {
                                label: "Unqualified username",
                                value: selectedUser.unqualifiedUserName || "—",
                              },
                              {
                                label: "Given / Family name",
                                value:
                                  [
                                    selectedUser.givenName,
                                    selectedUser.middleName,
                                    selectedUser.familyName,
                                  ]
                                    .filter(Boolean)
                                    .join(" ") || "—",
                              },
                              { label: "Primary email", value: selectedUser.email || "—" },
                              { label: "Phone", value: selectedUser.phoneNumber || "—" },
                              { label: "External ID", value: selectedUser.externalId || "—" },
                              {
                                label: "Language / Timezone",
                                value:
                                  [selectedUser.preferredLanguage, selectedUser.timezone]
                                    .filter(Boolean)
                                    .join(" · ") || "—",
                              },
                            ].map((kv) => (
                              <div
                                key={kv.label}
                                className="rounded-md bg-surface-sunken border border-border px-2.5 py-2 min-w-0"
                              >
                                <div className="text-[11px] text-muted-foreground">{kv.label}</div>
                                <div className="font-mono text-foreground break-all">
                                  {kv.value}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-foreground">
                            Organization &amp; enterprise extension
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                            {[
                              { label: "Title", value: selectedUser.title || "—" },
                              { label: "Department", value: selectedUser.department || "—" },
                              { label: "Organization", value: selectedUser.organization || "—" },
                              { label: "Division", value: selectedUser.division || "—" },
                              {
                                label: "Employee #",
                                value: selectedUser.employeeNumber || "—",
                              },
                              { label: "Manager", value: selectedUser.manager || "—" },
                            ].map((kv) => (
                              <div
                                key={kv.label}
                                className="rounded-md bg-surface-sunken border border-border px-2.5 py-2 min-w-0"
                              >
                                <div className="text-[11px] text-muted-foreground">{kv.label}</div>
                                <div className="font-mono text-foreground truncate">{kv.value}</div>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            IBM Verify security &amp; lifecycle
                            <ConceptPopover term="identity_realm" />
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                            {[
                              { label: "Identity realm", value: selectedUser.realm },
                              {
                                label: "User category",
                                value: selectedUser.userCategory || "regular",
                              },
                              {
                                label: "2FA enabled flag",
                                value:
                                  selectedUser.twoFactorAuthentication === undefined
                                    ? "—"
                                    : selectedUser.twoFactorAuthentication
                                      ? "Yes"
                                      : "No",
                              },
                              {
                                label: "Password changed",
                                value: selectedUser.pwdChangedTime
                                  ? new Date(selectedUser.pwdChangedTime).toLocaleString()
                                  : "—",
                              },
                              {
                                label: "Account locked at",
                                value: selectedUser.pwdAccountLockedTime
                                  ? new Date(selectedUser.pwdAccountLockedTime).toLocaleString()
                                  : "Not locked",
                              },
                              {
                                label: "Created / Modified",
                                value: selectedUser.metaCreated
                                  ? new Date(selectedUser.metaCreated).toLocaleDateString()
                                  : "—",
                              },
                            ].map((kv) => (
                              <div
                                key={kv.label}
                                className="rounded-md bg-surface-sunken border border-border px-2.5 py-2 min-w-0"
                              >
                                <div className="text-[11px] text-muted-foreground">{kv.label}</div>
                                <div className="font-mono text-foreground truncate" title={kv.value}>
                                  {kv.value}
                                </div>
                              </div>
                            ))}
                          </div>

                          <GuidedCallout
                            title={
                              selectedUser.userCategory === "federated"
                                ? `Federated user (${selectedUser.realm})`
                                : `Cloud Directory user (${selectedUser.realm})`
                            }
                          >
                            {selectedUser.userCategory === "federated"
                              ? "This account is federated from an external identity provider. Password resets and lockouts must be handled at the upstream IdP, while group entitlements and MFA step-up policies are still enforced by IBM Verify."
                              : "This account is mastered directly in IBM Verify Cloud Directory. Password expiration, SCIM account unlocks, and MFA factor resets take effect immediately inside Verify."}
                          </GuidedCallout>
                        </div>

                        {selectedUser.customAttributes &&
                        selectedUser.customAttributes.length > 0 ? (
                          <div className="space-y-2">
                            <div className="text-xs font-semibold text-foreground">
                              Custom Cloud Directory attributes (
                              {selectedUser.customAttributes.length})
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              {selectedUser.customAttributes.map((ca) => (
                                <div
                                  key={ca.name}
                                  className="rounded-md bg-surface-sunken border border-border px-2.5 py-2 min-w-0"
                                >
                                  <div className="text-[11px] font-mono text-muted-foreground">
                                    {ca.name}
                                  </div>
                                  <div className="font-mono text-foreground break-all">
                                    {ca.values.join(", ") || "—"}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </TabsContent>
    </>
  );
}

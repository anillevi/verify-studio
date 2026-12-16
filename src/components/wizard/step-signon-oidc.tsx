"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConceptPopover, GuidedCallout } from "@/components/learning/concept-popover";
import { cn } from "@/lib/utils";
import type { WizardConfigState } from "@/lib/types";
import { useWizard } from "@/components/wizard/wizard-context";

const QUICK_SCOPES = ["openid", "profile", "email", "phone", "offline_access"];

export function StepSignonOidc() {
  const { setRedirectError, config, setConfig, newRedirectUri, setNewRedirectUri, redirectError, addRedirectUri, removeRedirectUri, toggleScope } = useWizard();
  return (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  OpenID Connect 1.0 Sign-On Settings
                  <ConceptPopover term="front_vs_back_channel" label="Front vs Back-Channel" />
                </CardTitle>
                <CardDescription>
                  Configure OAuth2 grant types, PKCE security, Redirect URIs, and Verify token policy.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Grant Types */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">
                    OAuth 2.0 Grant Types
                    <ConceptPopover term="client_credentials" />
                  </Label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      {
                        key: "authorizationCode" as const,
                        label: "authorization_code",
                        desc: "Interactive user sign-in",
                      },
                      {
                        key: "refreshToken" as const,
                        label: "refresh_token",
                        desc: "Silent token renewal",
                      },
                      {
                        key: "clientCredentials" as const,
                        label: "client_credentials",
                        desc: "Machine-to-machine APIs",
                      },
                    ].map((gt) => (
                      <label
                        key={gt.key}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg border p-3 cursor-pointer transition-colors duration-150",
                          config.grantTypes[gt.key]
                            ? "border-border-selected bg-surface-selected"
                            : "border-border bg-surface-sunken"
                        )}
                      >
                        <div>
                          <div className="font-mono text-xs font-medium">{gt.label}</div>
                          <div className="text-[11px] text-muted-foreground">{gt.desc}</div>
                        </div>
                        <Switch
                          aria-label={gt.label}
                          checked={config.grantTypes[gt.key]}
                          onCheckedChange={(checked) =>
                            setConfig({
                              ...config,
                              grantTypes: { ...config.grantTypes, [gt.key]: checked },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* PKCE & Public Client Toggles */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold">Require PKCE (S256)</span>
                        <ConceptPopover term="pkce" />
                      </div>
                      <Switch
                        aria-label="Require PKCE (S256)"
                        checked={config.requirePkce}
                        onCheckedChange={(checked) =>
                          setConfig({ ...config, requirePkce: checked })
                        }
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Enforces <code className="font-mono">code_challenge</code> /{" "}
                      <code className="font-mono">code_verifier</code> verification at{" "}
                      <code className="font-mono">/token</code>.
                    </p>
                    <GuidedCallout>
                      PKCE eliminates authorization code interception even on mobile devices and
                      browser SPAs. Keep it enabled for all Authorization Code apps.
                    </GuidedCallout>
                  </div>

                  <div className="rounded-lg border border-border p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold">Public Client (No Secret)</span>
                        <ConceptPopover term="code_verifier" />
                      </div>
                      <Switch
                        aria-label="Public client (no client secret)"
                        checked={config.isPublicClient}
                        onCheckedChange={(checked) =>
                          setConfig({ ...config, isPublicClient: checked })
                        }
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Sets <code className="font-mono">doNotGenerateClientSecret: true</code> for
                      browser SPAs and native apps.
                    </p>
                    <GuidedCallout>
                      Enable for React/Vite SPAs because anything shipped to the browser is readable
                      in DevTools. Disable for Next.js, Spring Boot, FastAPI, and M2M backends.
                    </GuidedCallout>
                  </div>
                </div>

                {/* Redirect URIs Multi-Input */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <Label className="flex items-center gap-1.5">
                      Redirect URIs (Exact Match)
                      <ConceptPopover term="redirect_uri" />
                    </Label>
                    {!config.redirectUris.includes("http://localhost:10100/api/xray/callback") ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-[11px]"
                        onClick={() => addRedirectUri("http://localhost:10100/api/xray/callback")}
                      >
                        <Plus className="h-3 w-3" />
                        Add Token X-Ray Callback
                      </Button>
                    ) : null}
                  </div>

                  <div className="flex gap-2">
                    <Input
                      value={newRedirectUri}
                      onChange={(e) => {
                        setNewRedirectUri(e.target.value);
                        setRedirectError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addRedirectUri();
                        }
                      }}
                      placeholder="https://yourapp.com/auth/callback"
                      className="font-mono text-xs"
                    />
                    <Button type="button" variant="secondary" onClick={() => addRedirectUri()}>
                      <Plus className="h-4 w-4" />
                      Add
                    </Button>
                  </div>

                  {redirectError ? (
                    <p className="text-xs text-red-400">{redirectError}</p>
                  ) : null}

                  <div className="space-y-1.5">
                    {config.redirectUris.map((uri) => (
                      <div
                        key={uri}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-3 py-1.5 text-xs font-mono"
                      >
                        <span className="truncate">{uri}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive"
                          onClick={() => removeRedirectUri(uri)}
                          aria-label={`Remove ${uri}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                    {config.redirectUris.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">
                        No redirect URIs configured (normal for M2M client_credentials apps).
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Endpoint Prefix & Access Token Format */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5">
                      Sign-On Endpoint Version
                      <ConceptPopover term="endpoint_version" />
                    </Label>
                    <Select
                      value={config.endpointVersion}
                      onValueChange={(val) =>
                        setConfig({
                          ...config,
                          endpointVersion: val as WizardConfigState["endpointVersion"],
                        })
                      }
                    >
                      <SelectTrigger className="font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="/oidc/endpoint/default">
                          /oidc/endpoint/default (Recommended)
                        </SelectItem>
                        <SelectItem value="/v1.0/endpoint/default">
                          /v1.0/endpoint/default (Legacy / API)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5">
                      Access Token Format
                      <ConceptPopover term="opaque_vs_jwt" />
                    </Label>
                    <Select
                      value={config.accessTokenType}
                      onValueChange={(val) =>
                        setConfig({ ...config, accessTokenType: val as "jwt" | "opaque" })
                      }
                    >
                      <SelectTrigger className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="jwt">JWT (Self-contained, verifiable via JWKS)</SelectItem>
                        <SelectItem value="opaque">Opaque (Reference token via /introspect)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Scopes & Token Lifetimes */}
                <div className="space-y-2">
                  <Label>Default Requested Scopes</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SCOPES.map((sc) => {
                      const active = config.scopes.includes(sc);
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => toggleScope(sc)}
                          className={cn(
                            "rounded-md border px-3 py-1 text-xs font-mono font-medium transition-colors duration-150 cursor-pointer",
                            active
                              ? "border-border-selected bg-surface-selected text-foreground"
                              : "border-border bg-card text-muted-foreground hover:text-foreground hover:border-border-strong"
                          )}
                        >
                          {sc}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="at-life">Access Token Lifetime (sec)</Label>
                    <Input
                      id="at-life"
                      type="number"
                      min={60}
                      max={86400}
                      value={config.accessTokenLifetime}
                      onChange={(e) =>
                        setConfig({ ...config, accessTokenLifetime: Number(e.target.value) || 3600 })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="id-life">ID Token Lifetime (sec)</Label>
                    <Input
                      id="id-life"
                      type="number"
                      min={60}
                      max={86400}
                      value={config.idTokenLifetime}
                      onChange={(e) =>
                        setConfig({ ...config, idTokenLifetime: Number(e.target.value) || 3600 })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="rt-life">Refresh Token Lifetime (sec)</Label>
                    <Input
                      id="rt-life"
                      type="number"
                      min={300}
                      max={2592000}
                      value={config.refreshTokenLifetime}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          refreshTokenLifetime: Number(e.target.value) || 259200,
                        })
                      }
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
  );
}

"use client";

import React, { } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHar } from "@/components/har/har-context";

export function HarMasthead() {
  const { handleLoadSample } = useHar();
  return (
    <>
      {/* Borderless Architectural Masthead */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-1">
          <h1 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.03em] leading-tight text-foreground">
            Verify HAR Autopsy
          </h1>
          <p className="text-sm text-muted-foreground max-w-[66ch]">
            Drop any customer <code className="font-mono text-foreground">.har</code> file locally
            to inspect all IBM Verify SaaS API domains (SSO, MFA, SCIM Directory, Apps, Policies &amp;
            Flows, Branding), redact secrets, and generate triage briefs.
          </p>
        </div>

        {/* Sample Scenario Selector */}
        <div className="w-full sm:w-[290px] shrink-0">
          <Select
            value=""
            onValueChange={(val) => {
              if (
                val === "redirect-pkce-fail" ||
                val === "entitlement-denied" ||
                val === "saml-captured" ||
                val === "mfa-polling-timeout" ||
                val === "scim-admin-errors"
              ) {
                handleLoadSample(val);
              }
            }}
          >
            <SelectTrigger aria-label="Load a sample customer HAR" className="bg-card border-border-strong text-[13px]">
              <SelectValue placeholder="Load sample customer HAR..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="redirect-pkce-fail">
                SSO: OIDC Redirect URI &amp; PKCE failure
              </SelectItem>
              <SelectItem value="entitlement-denied">
                SSO: Verify entitlement access denied
              </SelectItem>
              <SelectItem value="saml-captured">
                SSO: SAML 2.0 AWS login + assertion
              </SelectItem>
              <SelectItem value="mfa-polling-timeout">
                MFA: Push polling loop + timeout &amp; latency
              </SelectItem>
              <SelectItem value="scim-admin-errors">
                REST APIs: SCIM 409, Apps 403 &amp; Flows 429
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </>
  );
}

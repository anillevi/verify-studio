"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useWizard } from "@/components/wizard/wizard-context";

export function StepSignonCommon() {
  const { config, setConfig } = useWizard();
  return (
    <>
          {/* Common Details */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Application Identity</CardTitle>
              <CardDescription>
                Basic metadata shown in IBM Verify Admin Console and App Launchpad.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="app-name">Application Name</Label>
                <Input
                  id="app-name"
                  value={config.appName}
                  onChange={(e) => setConfig({ ...config, appName: e.target.value })}
                  placeholder="e.g., Partner Portal SPA"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-name">Company Name</Label>
                <Input
                  id="company-name"
                  value={config.companyName}
                  onChange={(e) => setConfig({ ...config, companyName: e.target.value })}
                  placeholder="e.g., Acme Corp"
                />
              </div>
              <div className="md:col-span-2 space-y-1.5">
                <Label htmlFor="app-desc">Description</Label>
                <Textarea
                  id="app-desc"
                  rows={2}
                  value={config.description}
                  onChange={(e) => setConfig({ ...config, description: e.target.value })}
                  placeholder="Brief description of what this application does"
                />
              </div>
            </CardContent>
          </Card>
    </>
  );
}

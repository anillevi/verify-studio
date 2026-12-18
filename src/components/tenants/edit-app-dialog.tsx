"use client";

/**
 * Edit an existing application: the three settings the App Wizard labs are
 * about — redirect URIs (OIDC), who may sign in (entitlements), and the SAML
 * NameID. Each save is one documented API call, shown in the activity log.
 */
import React, { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import { NAME_ID_FORMAT_URN } from "@/lib/wizard-presets";
import type { VerifyApplicationSummary } from "@/lib/types";
import { AppAccessEditor } from "@/components/tenants/app-access-editor";

interface Props {
  app: VerifyApplicationSummary | null;
  onClose: () => void;
  onSaved: () => void;
}

const SUBJECT_SOURCES = [
  { id: "attr-email", label: "email" },
  { id: "attr-pref-username", label: "preferred_username" },
  { id: "attr-uid", label: "uid (immutable id)" },
];

export function EditAppDialog({ app, onClose, onSaved }: Props) {
  return (
    <Dialog open={Boolean(app)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      {/* key: each app gets fresh form state, filled from the app itself. */}
      {app ? <EditAppBody key={app.id} app={app} onSaved={onSaved} /> : null}
    </Dialog>
  );
}

function EditAppBody({ app, onSaved }: { app: VerifyApplicationSummary; onSaved: () => void }) {
  const { activeTenant, demoMode, safeMode } = useStudio();
  const [redirects, setRedirects] = useState(() => (app.redirectUris ?? []).join("\n"));
  const [nameIdFormat, setNameIdFormat] = useState<string>(NAME_ID_FORMAT_URN.email);
  const [subjectSource, setSubjectSource] = useState("attr-email");
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const sandbox = demoMode || !activeTenant;
  const locked = !demoMode && safeMode;
  const tenantQs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;

  // SAML: read the current NameID settings once (setState only after the response).
  useEffect(() => {
    if (app.protocol !== "saml") return;
    void (async () => {
      const res = await studioFetch(`/api/verify/applications/${encodeURIComponent(app.id)}?${tenantQs}`, {
        cache: "no-store",
        verifyLabel: `GET /v1.0/applications/${app.id}`,
        demoMode: sandbox,
        safeMode,
        tenantLabel: activeTenant?.label,
      });
      if (!res.ok) return;
      const data = (await res.json()) as { application?: { providers?: { saml?: { properties?: Record<string, string> } } } };
      const props = data.application?.providers?.saml?.properties ?? {};
      if (props.defaultNameIdFormat) setNameIdFormat(props.defaultNameIdFormat);
      if (props.ici_reserved_subjectNameID) setSubjectSource(props.ici_reserved_subjectNameID);
    })();
  }, [app, tenantQs, sandbox, safeMode, activeTenant?.label]);

  const save = async (what: string, edit: Record<string, unknown>) => {
    setSaving(what);
    setMessage(null);
    try {
      const res = await studioFetch(`/api/verify/applications/${encodeURIComponent(app.id)}/edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        verifyLabel: `PUT /v1.0/applications/${app.id}`,
        mutatesTenant: true,
        demoMode: sandbox,
        safeMode,
        tenantLabel: activeTenant?.label,
        body: JSON.stringify({ tenantId: activeTenant?.id, demoMode: sandbox, edit }),
      });
      const data = (await res.json()) as { messageDescription?: string };
      if (!res.ok) {
        setMessage({ ok: false, text: data.messageDescription ?? `Save failed (HTTP ${res.status}).` });
        return;
      }
      setMessage({ ok: true, text: `${what} saved.` });
      onSaved();
    } finally {
      setSaving(null);
    }
  };

  return (
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="edit-app-dialog">
        <DialogHeader>
          <DialogTitle>Edit {app.name}</DialogTitle>
          <DialogDescription>
            Each save reads the current application and sends it back with one change (
            <code className="font-mono">PUT /v1.0/applications/{"{id}"}</code> replaces the whole app).
            {locked ? " Read-only Safe Mode is on: unlock it to save changes to this live tenant." : ""}
          </DialogDescription>
        </DialogHeader>

        {app.protocol === "oidc" ? (
          <section className="space-y-2" aria-labelledby="edit-redirects">
            <h3 id="edit-redirects" className="text-sm font-semibold">Redirect URIs</h3>
            <p className="text-xs text-muted-foreground">
              One per line. Verify compares the URI the app sends with these, character by character.
            </p>
            <Textarea
              value={redirects}
              onChange={(e) => setRedirects(e.target.value)}
              rows={4}
              className="font-mono text-xs"
              aria-label="Redirect URIs, one per line"
              data-testid="edit-redirects"
            />
            <Button
              size="sm"
              disabled={locked || saving !== null}
              onClick={() => void save("Redirect URIs", { kind: "redirectUris", redirectUris: redirects.split("\n") })}
              data-testid="edit-redirects-save"
            >
              {saving === "Redirect URIs" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save redirect URIs
            </Button>
          </section>
        ) : null}

        {app.protocol === "saml" ? (
          <section className="space-y-2" aria-labelledby="edit-nameid">
            <h3 id="edit-nameid" className="text-sm font-semibold">SAML subject NameID</h3>
            <p className="text-xs text-muted-foreground">
              The NameID is how the service provider recognises the user. Its format and source attribute must match
              what the service provider looks users up by.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="font-medium">Format</span>
                <select
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5"
                  value={nameIdFormat}
                  onChange={(e) => setNameIdFormat(e.target.value)}
                  data-testid="edit-nameid-format"
                >
                  {Object.entries(NAME_ID_FORMAT_URN).map(([k, urn]) => (
                    <option key={k} value={urn}>
                      {k} — {urn.split(":").pop()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-medium">Taken from attribute</span>
                <select
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5"
                  value={subjectSource}
                  onChange={(e) => setSubjectSource(e.target.value)}
                  data-testid="edit-nameid-source"
                >
                  {SUBJECT_SOURCES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Button
              size="sm"
              disabled={locked || saving !== null}
              onClick={() =>
                void save("NameID", { kind: "samlNameId", defaultNameIdFormat: nameIdFormat, subjectAttributeId: subjectSource })
              }
              data-testid="edit-nameid-save"
            >
              {saving === "NameID" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save NameID
            </Button>
          </section>
        ) : null}

        <AppAccessEditor app={app} locked={locked} onSaved={onSaved} />

        {message ? (
          <p role="status" className={message.ok ? "text-xs text-emerald-600 dark:text-emerald-400" : "text-xs text-red-500"} data-testid="edit-app-message">
            {message.text}
          </p>
        ) : null}
      </DialogContent>
  );
}

"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { useResource } from "@/hooks/use-resource";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import { runAttributeFunction, type AttrDatatype, type RunResult } from "@/lib/attrfn/run";
import { gateLivePreviewClient } from "@/lib/attrfn/gate";

export interface TestUser {
  id: string;
  label: string;
  scim?: Record<string, unknown>;
}
export interface AttrWithFn {
  id: string;
  name: string;
  datatype: string;
  description?: string;
  custom: string;
}
export interface TenantResult {
  value?: unknown;
  type?: string;
  errorCode?: string;
  error?: string;
}

const START = `user.name.givenName + " " + user.name.familyName`;

export function useAttrFnState() {
  const { activeTenant, demoMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const tenantLabel = sandbox ? "Practice Tenant" : activeTenant!.label;
  const tenantQs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;
  const tenantBody = useMemo(() => (sandbox ? { demoMode: true } : { tenantId: activeTenant!.id }), [sandbox, activeTenant]);

  const [expression, setExpression] = useState(START);
  const [datatype, setDatatype] = useState<AttrDatatype>("string");
  const [currentValue, setCurrentValue] = useState("");
  const [attrId, setAttrId] = useState<string | null>(null);
  const [tenantResult, setTenantResult] = useState<TenantResult | null>(null);
  const [tenantError, setTenantError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  type Context = { users?: TestUser[]; attributes?: AttrWithFn[]; warnings?: string[] };
  const ctx = useResource(tenantQs, (signal) =>
    studioFetch(`/api/verify/attribute-functions/context?${tenantQs}`, { signal }).then(async (res) => (await res.json().catch(() => ({}))) as Context)
  );
  const load = ctx.reload;
  const users = useMemo(() => ctx.data?.users ?? [], [ctx.data]);
  const attributes = useMemo(() => ctx.data?.attributes ?? [], [ctx.data]);
  const warnings = ctx.data?.warnings ?? [];
  const [pickedUser, setUserId] = useState("");
  const userId = users.some((u) => u.id === pickedUser) ? pickedUser : users[0]?.id ?? "";
  // A tenant switch clears the last tenant run (adjust state during render).
  const [resultsFor, setResultsFor] = useState(tenantQs);
  if (resultsFor !== tenantQs) {
    setResultsFor(tenantQs);
    setTenantResult(null);
    setTenantError(null);
  }

  const user = users.find((u) => u.id === userId);

  /** Offline engine: practice users carry SCIM; live users don't leave the tenant, so use an empty user. */
  const local: RunResult = useMemo(
    () => runAttributeFunction({ expression, datatype, user: user?.scim ?? {}, currentValue }),
    [expression, datatype, user, currentValue]
  );
  const gate = useMemo(() => gateLivePreviewClient(expression), [expression]);

  const openAttribute = (id: string | null) => {
    setAttrId(id);
    setSaved(null);
    const a = attributes.find((x) => x.id === id);
    if (a) {
      setExpression(a.custom);
      if (["string", "string[]", "integer", "integer[]", "boolean"].includes(a.datatype)) setDatatype(a.datatype as AttrDatatype);
    }
    setTenantResult(null);
  };

  const runOnTenant = async () => {
    setBusy("preview");
    setTenantError(null);
    setTenantResult(null);
    try {
      const res = await studioFetch("/api/verify/attribute-functions/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...tenantBody, expression, datatype, currentValue, ...(userId ? { uid: userId } : {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const refused = Array.isArray(data.refused) ? ` Refused: ${data.refused.join(", ")}.` : "";
        setTenantError(`${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription ?? "Preview failed."}${refused}`);
      } else setTenantResult(data.result as TenantResult);
    } finally {
      setBusy(null);
    }
  };

  const saveToAttribute = async () => {
    if (!attrId) return;
    setBusy("save");
    setSaved(null);
    try {
      const res = await studioFetch("/api/verify/attribute-functions/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...tenantBody, id: attrId, expression, datatype }),
      });
      const data = await res.json().catch(() => ({}));
      setSaved(res.ok ? "Saved to the attribute." : `${data.messageId ? `[${data.messageId}] ` : ""}${data.messageDescription ?? "Save failed."}`);
      if (res.ok) await load();
    } finally {
      setBusy(null);
    }
  };

  return {
    sandbox, tenantLabel, expression, setExpression, datatype, setDatatype, currentValue, setCurrentValue,
    users, userId, setUserId, user, attributes, attrId, openAttribute, warnings, local, gate,
    tenantResult, tenantError, busy, runOnTenant, saveToAttribute, saved,
  };
}

export type AttrFnState = ReturnType<typeof useAttrFnState>;
export const AttrFnContext = createContext<AttrFnState | null>(null);
export function useAttrFn(): AttrFnState {
  const v = useContext(AttrFnContext);
  if (!v) throw new Error("useAttrFn outside AttrFnContext");
  return v;
}

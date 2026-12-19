"use client";

/**
 * Access Policy Simulator: pick a policy, describe a sign-in, see which rule decides and why.
 * Evaluation runs in the browser (src/lib/policy/eval.ts) on the policy as read from the
 * tenant. Live tenants are read-only; the practice tenant also lets you save a draft.
 */
import { useMemo, useState } from "react";
import { jsonOrThrow, useResource } from "@/hooks/use-resource";
import { Loader2, RefreshCw, Route } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuidedCallout } from "@/components/learning/concept-popover";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import type { PoliciesPayload } from "@/app/api/verify/access-policies/route";
import type { PolicyRule } from "@/lib/policy/types";
import { simulatePolicy, unreachableRules } from "@/lib/policy/eval";
import { toApiRules } from "@/lib/policy/normalize";
import { EMPTY_FORM, SignInForm, toContext, type SimForm } from "@/components/policies/sign-in-form";
import { SimTrace } from "@/components/policies/sim-trace";
import { DraftEditor } from "@/components/policies/draft-editor";

type Policy = PoliciesPayload["policies"][number];

export function PolicySimulator() {
  const { activeTenant, demoMode } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const qs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;
  const { data, error, loading, reload: load } = useResource(qs, (signal) =>
    studioFetch(`/api/verify/access-policies?${qs}`, { signal }).then((res) => jsonOrThrow<PoliciesPayload>(res, "Couldn't read access policies."))
  );
  const policies: Policy[] = useMemo(() => data?.policies ?? [], [data]);
  const [picked, setPicked] = useState("");
  // The picked policy if it still exists after a reload, else the first custom one.
  const policyId = policies.some((p) => p.id === picked) ? picked : (policies.find((p) => !p.predefined) ?? policies[0])?.id ?? "";
  const setPolicyId = (id: string) => {
    setPicked(id);
    setMsg(null);
  };
  const [draft, setDraft] = useState<PolicyRule[]>([]);
  const [form, setForm] = useState<SimForm>(EMPTY_FORM);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const policy = policies.find((p) => p.id === policyId);
  // A different policy, or a reload of this one, starts the draft again (adjust state during render).
  const [draftOf, setDraftOf] = useState<Policy | undefined>(undefined);
  if (draftOf !== policy) {
    setDraftOf(policy);
    setDraft(policy ? structuredClone(policy.rules) : []);
  }

  const dirty = !!policy && JSON.stringify(draft) !== JSON.stringify(policy.rules);
  const result = useMemo(() => (policy ? simulatePolicy({ ...policy, rules: draft }, toContext(form)) : null), [policy, draft, form]);
  // Live: only the policy a live lab created (vs-learn-…, assigned to no app) can be saved from here.
  const labPolicy = !sandbox && !!policy?.name.startsWith("vs-learn-");
  const editable = (sandbox || labPolicy) && !!policy && !policy.predefined;

  const save = async () => {
    if (!policy) return;
    setBusy(true);
    const res = await studioFetch("/api/verify/access-policies", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(sandbox ? { demoMode: true } : { tenantId: activeTenant!.id }), policyId: policy.id, rules: toApiRules(draft) }),
    });
    const d = (await res.json().catch(() => ({}))) as { messageDescription?: string };
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: sandbox ? "Saved to the practice tenant." : `Saved ${policy.name} on ${activeTenant!.label}.` } : { ok: false, text: d.messageDescription ?? "Couldn't save." });
    if (res.ok) await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Route className="h-4 w-4" aria-hidden /> Access policies
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em]">Access Policy Simulator</h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            What would Verify decide for this sign-in? Rules are read from the tenant and evaluated the way IBM documents: first full match wins, alwaysRun rules add the most restrictive result.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />} Reload policies
        </Button>
      </div>

      <GuidedCallout title="How to use this">
        Pick a policy, then try the people it is meant for, including those it should block. If a result surprises you, read the trace: the first rule marked
        &quot;matched&quot; decided it. A simulation is a model of IBM&apos;s documented rules, not a sign-in; risk signals such as new-device detection can&apos;t be simulated.
      </GuidedCallout>

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}

      {policies.length > 0 && (
        <div className="space-y-1">
          <label htmlFor="ps-policy" className="text-sm font-medium">Policy</label>
          <select
            id="ps-policy"
            data-testid="ps-policy"
            className="h-9 w-full max-w-2xl rounded-md border border-input bg-background px-2 text-sm"
            value={policyId}
            onChange={(e) => setPolicyId(e.target.value)}
          >
            {policies.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}{p.predefined ? " (IBM preset)" : ""}{p.state && p.state !== "ACTIVE" ? ` [${p.state}]` : ""}
              </option>
            ))}
          </select>
          {policy && (
            <p className="text-xs text-muted-foreground">
              {policy.enforcementType ?? "unknown type"} · {policy.rules.length} rules
              {policy.subscriptionsNeeded.length ? ` · needs ${policy.subscriptionsNeeded.join(", ")}` : ""}
              {!sandbox && !labPolicy && " · live tenant: simulate only. Edit in Security → Access policies → Edit draft."}
              {labPolicy && " · created by a live lab and assigned to no app: you can save it from here."}
            </p>
          )}
        </div>
      )}

      {policy && result && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="ps-who" className="space-y-4">
            <h2 id="ps-who" className="text-lg font-semibold">Who is signing in</h2>
            <SignInForm form={form} setForm={setForm} />
            <DraftEditor
              rules={draft}
              setRules={setDraft}
              editable={editable}
              saveLabel={labPolicy ? "Save to the lab policy" : undefined}
              dirty={dirty}
              busy={busy}
              onSave={() => void save()}
              onReset={() => setDraft(structuredClone(policy.rules))}
              unreachable={unreachableRules({ ...policy, rules: draft })}
            />
            {msg && (
              <p role="status" data-testid="ps-msg" className={msg.ok ? "text-sm text-emerald-800 dark:text-emerald-300" : "text-sm text-red-700 dark:text-red-400"}>
                {msg.text}
              </p>
            )}
          </section>
          <section aria-labelledby="ps-what" className="space-y-3">
            <h2 id="ps-what" className="text-lg font-semibold">What Verify would decide{dirty ? " (with your draft)" : ""}</h2>
            <SimTrace result={result} />
          </section>
        </div>
      )}
    </div>
  );
}

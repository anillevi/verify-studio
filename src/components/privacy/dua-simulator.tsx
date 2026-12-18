"use client";

/** Data usage approval simulator: runs in the browser against the loaded policy. */
import { useMemo, useState } from "react";
import type { PurposeView, RuleView } from "@/lib/privacy/model";
import { CONSENT_STATE } from "@/lib/privacy/model";
import { policyRules, simulateDua, type DuaResult } from "@/lib/privacy/simulate";

const OUTCOME: Record<DuaResult["outcome"], { label: string; cls: string }> = {
  approved: { label: "Approved", cls: "text-emerald-800 dark:text-emerald-300" },
  denied: { label: "Denied", cls: "text-red-700 dark:text-red-400" },
  "consent-required": { label: "Ask the user first", cls: "text-amber-800 dark:text-amber-300" },
  unusable: { label: "Purpose can't be used", cls: "text-red-700 dark:text-red-400" },
  "no-rule": { label: "No rule triggers", cls: "text-amber-800 dark:text-amber-300" },
};
const STEP: Record<string, string> = { triggered: "Decides", "no-match": "No match", "skipped-inactive": "Inactive", "not-reached": "Not reached" };
const field = "h-8 rounded-md border border-input bg-background px-2 text-sm block";

export function DuaSimulator({ purposes, rules, ruleList }: { purposes: PurposeView[]; rules: RuleView[]; ruleList: string[] }) {
  const [purposeId, setPurpose] = useState(purposes[0]?.id ?? "");
  const purpose = purposes.find((p) => p.id === purposeId);
  const [attributeId, setAttr] = useState("");
  const [continent, setContinent] = useState("EU");
  const [country, setCountry] = useState("DE");
  const [consent, setConsent] = useState("none");
  const [oldVersion, setOld] = useState(false);
  // Taken once when the simulator opens, so the result doesn't change between renders.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const result = useMemo(() => {
    const ordered = policyRules(ruleList, rules);
    const c = consent === "none" ? undefined : { state: Number(consent), purposeVersion: oldVersion && purpose?.activeVersion ? purpose.activeVersion - 1 : purpose?.activeVersion };
    return simulateDua({ purposeId, attributeId: attributeId || purpose?.attributes[0]?.id, continentCode: continent, countryCode: country, consent: c }, ordered, purposes, now);
  }, [purposeId, attributeId, continent, country, consent, oldVersion, purpose, purposes, rules, ruleList, now]);

  return (
    <section aria-labelledby="priv-sim" className="space-y-3">
      <h2 id="priv-sim" className="text-lg font-semibold">Simulate a data usage approval</h2>
      <p className="text-xs text-muted-foreground">Runs in your browser against the policy shown here. Verify Studio never calls the approval API on a live tenant.</p>
      <div className="flex flex-wrap gap-3 items-end">
        <div className="space-y-1">
          <label htmlFor="priv-purpose" className="text-xs">Purpose</label>
          <select id="priv-purpose" data-testid="priv-sim-purpose" className={field} value={purposeId} onChange={(e) => { setPurpose(e.target.value); setAttr(""); }}>
            {purposes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="priv-attr" className="text-xs">Attribute</label>
          <select id="priv-attr" className={field} value={attributeId} onChange={(e) => setAttr(e.target.value)}>
            {(purpose?.attributes.length ? purpose.attributes : [{ id: "", mandatory: false }]).map((a) => <option key={a.id} value={a.id}>{a.id || "(any)"}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="priv-cont" className="text-xs">Continent code</label>
          <input id="priv-cont" data-testid="priv-sim-continent" className={`${field} w-20`} value={continent} maxLength={2} onChange={(e) => setContinent(e.target.value.toUpperCase())} />
        </div>
        <div className="space-y-1">
          <label htmlFor="priv-country" className="text-xs">Country code</label>
          <input id="priv-country" className={`${field} w-20`} value={country} maxLength={2} onChange={(e) => setCountry(e.target.value.toUpperCase())} />
        </div>
        <div className="space-y-1">
          <label htmlFor="priv-consent" className="text-xs">The user&apos;s answer so far</label>
          <select id="priv-consent" data-testid="priv-sim-consent" className={field} value={consent} onChange={(e) => setConsent(e.target.value)}>
            <option value="none">No answer</option>
            {Object.entries(CONSENT_STATE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        {(purpose?.activeVersion ?? 1) > 1 && (
          <label className="inline-flex items-center gap-2 text-xs">
            <input type="checkbox" checked={oldVersion} onChange={(e) => setOld(e.target.checked)} /> Answer was for the previous version
          </label>
        )}
      </div>
      <div className="rounded-md border p-3 text-sm space-y-2" data-testid="priv-sim-result" data-outcome={result.outcome} data-rule={result.decidedBy?.ruleId ?? ""}>
        <p className={`font-semibold ${OUTCOME[result.outcome].cls}`}>{OUTCOME[result.outcome].label}</p>
        <p>{result.explanation}</p>
        {result.trace.length > 0 && (
          <ol className="text-xs space-y-1 list-decimal pl-5">
            {result.trace.map((t) => (
              <li key={t.ruleId} data-step={t.status}>
                <span className="font-medium">{t.name}</span>: {STEP[t.status]}. <span className="text-muted-foreground">{t.why}</span>
              </li>
            ))}
          </ol>
        )}
        <p className="text-xs text-muted-foreground">
          Assumes the first rule that triggers decides: IBM says rules are checked in sequence and the default rule is last, but doesn&apos;t say so in those words. Region conditions and rule scripts aren&apos;t simulated.
        </p>
      </div>
    </section>
  );
}

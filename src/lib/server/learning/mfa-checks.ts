/**
 * Auto-checks for the MFA Rescue labs (Phase 3.2): vishing drills and the
 * audited passkey removal. All read the practice tenant's server-side state.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { VISHING_DRILLS } from "@/lib/server/vishing-drills";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

const ELENA = "demo-u-elena";

const drillCheck =
  (id: string): Check =>
  (s) => {
    const d = VISHING_DRILLS.find((x) => x.id === id)!;
    const got = s.helpdesk.drills[id];
    if (!got) return { passed: false, detail: `Listen to "${d.title}" and decide.` };
    return got === d.answer ? { passed: true } : { passed: false, detail: `Your last decision on "${d.title}" isn't the safe one.` };
  };

export const MFA_LAB_CHECKS: Record<string, Check> = {
  "drill-urgent-exec": drillCheck("urgent-exec"),
  "drill-second-call": drillCheck("second-call"),
  "drill-verified-callback": drillCheck("verified-callback"),
  "elena-passkey-removed": (s) => {
    const still = (s.directory.factorsByUser[ELENA] ?? []).some((f) => f.id === "fac-elena-fido2");
    return still ? { passed: false, detail: "The stolen laptop's passkey is still enrolled." } : { passed: true };
  },
  "elena-totp-kept": (s) => {
    const kept = (s.directory.factorsByUser[ELENA] ?? []).some((f) => f.id === "fac-elena-totp");
    return kept ? { passed: true } : { passed: false, detail: "Her TOTP app was working: it shouldn't have been removed." };
  },
  "elena-audited": (s) => {
    const e = s.helpdesk.audit.find((a) => a.phase === "executed" && a.userId === ELENA && a.factorId === "fac-elena-fido2");
    if (!e) return { passed: false, detail: "No executed removal of the passkey in the helpdesk log." };
    if (e.ticket !== "INC-1187") return { passed: false, detail: `The log shows ticket ${e.ticket}; Elena's ticket is INC-1187.` };
    if (!e.verification?.startsWith("Called back")) return { passed: false, detail: "Record the callback as the verification method." };
    return { passed: true };
  },
};

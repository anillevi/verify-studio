/**
 * Auto-checks for the Token X-Ray labs. A case passes when the learner
 * inspected its token in X-Ray and then picked the right diagnosis.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { XRAY_CASES, type XRayCaseId } from "@/lib/server/xray-cases";

type Check = (s: SandboxState) => { passed: boolean; detail: string };

function caseChecks(id: XRayCaseId): Record<string, Check> {
  return {
    [`xray-${id}-inspected`]: (s) =>
      s.xray.inspected.includes(id)
        ? { passed: true, detail: "You inspected the token in Token X-Ray." }
        : { passed: false, detail: "Open the case file in Token X-Ray and inspect its token." },
    [`xray-${id}-diagnosed`]: (s) => {
      const answer = s.xray.diagnoses[id];
      if (!answer) return { passed: false, detail: "Pick a diagnosis in the case file." };
      return answer === XRAY_CASES[id].correct
        ? { passed: true, detail: "Right diagnosis." }
        : { passed: false, detail: "That isn't it. Re-read the diagnostics X-Ray reported, then try another answer." };
    },
  };
}

export const XRAY_LAB_CHECKS: Record<string, Check> = Object.assign(
  {},
  ...(Object.keys(XRAY_CASES) as XRayCaseId[]).map(caseChecks)
);

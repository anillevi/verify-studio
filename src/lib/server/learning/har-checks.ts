/** Auto-checks for the HAR case labs: the HAR was opened and the right cause picked. */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { HAR_CASES } from "@/lib/server/har-cases";

type Check = (s: SandboxState) => { passed: boolean; detail?: string };

export const HAR_LAB_CHECKS: Record<string, Check> = Object.fromEntries(
  HAR_CASES.flatMap((c) => [
    [
      `har-${c.id}-opened`,
      ((s) =>
        s.har.opened.includes(c.id)
          ? { passed: true }
          : { passed: false, detail: `Open "${c.title}" in HAR Autopsy's case files.` }) as Check,
    ],
    [
      `har-${c.id}-diagnosed`,
      ((s) => {
        const a = s.har.diagnoses[c.id];
        if (!a) return { passed: false, detail: "Pick a root cause and submit it." };
        return a === c.answer ? { passed: true } : { passed: false, detail: "Your diagnosis isn't the root cause yet." };
      }) as Check,
    ],
  ])
);

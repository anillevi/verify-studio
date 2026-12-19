/**
 * Live versions of learning items. Each entry makes one mission or lab
 * runnable on a real tenant (docs/LIVE-LEARNING-PLAN.md). Items not listed
 * here stay practice-only.
 *
 * L0 ships the directory mission as the first live item: it creates nothing
 * and grades the learner opening a real user profile in Studio.
 */
import { registerLiveItems } from "@/lib/server/learning/live-engine";

registerLiveItems({
  "m-explore-directory": {
    endpoints: ["scimUsers"],
    creates: [],
    checks: [{ id: "viewed-directory", label: "You opened a user's profile in your tenant's Directory" }],
    liveChecks: {
      "viewed-directory": async ({ session }) => {
        const viewed = Array.isArray(session.evidence["user-viewed"]) ? session.evidence["user-viewed"] : [];
        return viewed.length
          ? { passed: true, detail: `You opened ${viewed.length} profile(s) since the run started.` }
          : { passed: false, detail: "Open any user's profile in the Directory (with this tenant active), then check again." };
      },
    },
  },
});

/**
 * Live versions of learning items. Each entry makes one mission or lab
 * runnable on a real tenant (docs/LIVE-LEARNING-PLAN.md). Items not listed
 * here stay practice-only.
 *
 * L0: the directory mission (grades a real profile view).
 * L1: items graded on what the learner does in Studio (live-items-l1.ts).
 * L2: the learner creates something; graded against a baseline (live-items-l2.ts).
 * L3: Start plants a broken vs-learn- resource, and checks grade the fix (live-items-l3-*.ts).
 */
import { registerLiveItems } from "@/lib/server/learning/live-engine";
import { L1_LIVE_ITEMS } from "@/lib/server/learning/live-items-l1";
import { L2_LIVE_ITEMS } from "@/lib/server/learning/live-items-l2";
import { L3_APP_ITEMS } from "@/lib/server/learning/live-items-l3-apps";
import { L3_CLIENT_ITEMS } from "@/lib/server/learning/live-items-l3-clients";
import { L3_DIRECTORY_ITEMS } from "@/lib/server/learning/live-items-l3-directory";
import { L4_LIVE_ITEMS } from "@/lib/server/learning/live-items-l4";
import { L5_POLICY_ITEMS } from "@/lib/server/learning/live-items-l5-policy";
import { L5_EVENTS_ITEMS } from "@/lib/server/learning/live-items-l5-events";
import { L6_LIVE_ITEMS } from "@/lib/server/learning/live-items-l6";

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

registerLiveItems(L1_LIVE_ITEMS);
registerLiveItems(L2_LIVE_ITEMS);
registerLiveItems(L3_APP_ITEMS);
registerLiveItems(L3_CLIENT_ITEMS);
registerLiveItems(L3_DIRECTORY_ITEMS);
registerLiveItems(L4_LIVE_ITEMS);
registerLiveItems(L5_POLICY_ITEMS);
registerLiveItems(L5_EVENTS_ITEMS);
registerLiveItems(L6_LIVE_ITEMS);

/**
 * L5 live lab: who removed access (docs/LIVE-LEARNING-PLAN.md §2 Group D).
 *
 * Events can't be inserted, so Start makes a real change for the learner to find:
 * it creates a `vs-learn-` user and group with the user as a member, then removes
 * the user from the group with Studio's own API client. Verified live: the group
 * "modified" management event (performedby_type "api") shows up within about 20 s.
 * The learner finds it in Events & Reports and records who did it and what changed.
 */
import type { LiveCheckContext, LiveItem, LiveSeedContext } from "@/lib/server/learning/live-engine";
import { evidenceAnswers, evidenceList } from "@/lib/server/learning/session";
import { buildEventQuery } from "@/lib/events/query";
import { VERIFY_API } from "@/lib/verify-api/manifest";

type Json = Record<string, unknown>;
const CORE = "urn:ietf:params:scim:schemas:core:2.0:User";
const NOTIFY = "urn:ietf:params:scim:schemas:extension:ibm:2.0:Notification";

/** On live the change is made by an API client and is a group removal. */
export const LIVE_EVENTS_ANSWER = { actor: "api-hr-sync", change: "group-removed" };

async function seed(ctx: LiveSeedContext) {
  const userName = ctx.name("user");
  const u = await ctx.send<Json>("POST", VERIFY_API.scimUserCreate.path, {
    schemas: [CORE, NOTIFY],
    userName,
    name: { givenName: "Lab", familyName: "Leaver" },
    emails: [{ type: "work", value: `${userName}@acme-corp.example` }],
    [NOTIFY]: { notifyType: "NONE" },
  });
  const uid = String(u.data?.id ?? "");
  if (!uid) throw new Error("The tenant created the user but didn't return its id.");
  ctx.track({ kind: "user", id: uid, name: userName, role: "user" });
  const displayName = ctx.name("crm-users");
  const g = await ctx.send<Json>("POST", VERIFY_API.scimGroupCreate.path, {
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
    displayName,
    members: [{ type: "user", value: uid }],
  });
  const gid = String(g.data?.id ?? "");
  if (!gid) throw new Error("The tenant created the group but didn't return its id.");
  ctx.track({ kind: "group", id: gid, name: displayName, role: "group" });
  await ctx.send("PATCH", VERIFY_API.scimGroupPatch.path.replace("{id}", encodeURIComponent(gid)), {
    schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
    Operations: [{ op: "remove", path: `members[value eq "${uid}"]` }],
  });
}

async function removalEvent(ctx: LiveCheckContext): Promise<Json | undefined> {
  const gid = ctx.session.seeded.find((r) => r.kind === "group")?.id;
  if (!gid) return undefined;
  const from = Date.parse(ctx.session.startedAt) - 60_000;
  const { qs } = buildEventQuery({ types: ["management"], resources: [], filterValues: [], fromMs: from, toMs: Date.now(), size: 200, sortOrder: "desc" });
  const data = await ctx.get<Json>(`/v1.0/events?${qs}`);
  const container = (((data.response as Json | undefined) ?? data).events ?? {}) as Json;
  const events = (Array.isArray(container.events) ? container.events : []) as Json[];
  return events.find((e) => {
    const d = (e.data ?? {}) as Json;
    return d.targetid === gid && d.action === "modified";
  });
}

const answerCheck = (key: "actor" | "change", wrong: string) => async (ctx: LiveCheckContext) => {
  const a = evidenceAnswers(ctx.session, "events-lab")[key];
  if (!a) return { passed: false, detail: key === "actor" ? "Record who made the change." : "Record what changed." };
  return a === LIVE_EVENTS_ANSWER[key] ? { passed: true } : { passed: false, detail: wrong };
};

export const L5_EVENTS_ITEMS: Record<string, LiveItem> = {
  "lab-who-removed-access": {
    endpoints: ["eventsSearch", "scimUserCreate", "scimGroupCreate", "scimGroupPatch", "scimUserDelete", "scimGroupDelete"],
    creates: ["One user and one group (vs-learn-…); Start then removes the user from the group, so there's a real event to find"],
    ticket:
      "INC-5210 · A user (vs-learn-…-user) says they lost access to the CRM a moment ago. Their access came from the vs-learn-…-crm-users group. Studio just made that change on your tenant so there's a real event; find out who removed them and how. Events can take a minute to appear.",
    steps: [
      { text: "Open Events & Reports for the last hour.", href: "/events" },
      { text: "Filter to event type Management. Find the vs-learn group's 'modified' event (wait a minute and reload if it isn't there yet)." },
      { text: "Read performedby_type and performedby_clientname. Was it an admin, an API client or the user?" },
      { text: "Record your answer in the lab panel on the Events page, then run the check." },
    ],
    checks: [
      { id: "ev-arrived", label: "The tenant has logged the change (events can take a minute)" },
      { id: "ev-filtered", label: "You filtered to management events" },
      { id: "ev-actor", label: "You named who made the change" },
      { id: "ev-change", label: "You named what changed" },
    ],
    seed,
    liveChecks: {
      "ev-arrived": async (ctx) =>
        (await removalEvent(ctx)) ? { passed: true } : { passed: false, detail: "The event hasn't reached the event service yet. Wait a minute and run the check again." },
      "ev-filtered": async (ctx) =>
        evidenceList(ctx.session, "events-types").some((t) => t.split(",").includes("management"))
          ? { passed: true }
          : { passed: false, detail: "Narrow the search: event type Management instead of reading every sign-in event." },
      "ev-actor": answerCheck("actor", "Not quite: performedby_type on the event says what kind of caller it was."),
      "ev-change": answerCheck("change", "Not quite: look at the event's resource (group) and action (modified)."),
    },
  },
};

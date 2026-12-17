/**
 * Flow Linter rule catalogue (Phase 4.3). Rules are versioned data with sources, like the
 * Posture Auditor's. Each rule was run against IBM's ten published sample flows
 * (IBM-Security/verify-saas-resources/flows): the publish rules raise nothing on them, and
 * every other hit on them was read by hand and is real (see flows.test.ts).
 */
import { describeCondition, hasCondition, taskLabel } from "@/lib/flows/parse";
import { assignedContextKeys, findCycles, functionSource, waitsForUser, type FlowGraph } from "@/lib/flows/graph";
import { FLOW_DOCS, FLOW_GUIDES, KNOWN_TASK_TYPES, type FlowBranch, type FlowTask, type ParsedFlow } from "@/lib/flows/types";

export type FlowSeverity = "critical" | "high" | "medium" | "low";
export type FlowRuleCategory = "publish" | "security" | "reliability" | "portability";

export interface FlowRuleHit {
  taskId?: string;
  detail: string;
}

export interface FlowRule {
  id: string;
  version: number;
  title: string;
  severity: FlowSeverity;
  category: FlowRuleCategory;
  /** True when IBM documents that the tenant refuses to publish a model with this problem. */
  blocksPublish?: boolean;
  why: string;
  fix: string;
  sources: { label: string; url: string }[];
  check: (flow: ParsedFlow, g: FlowGraph) => FlowRuleHit[];
}

const SRC = {
  details: { label: "Verify API: Get details of a model (showErrors)", url: `${FLOW_DOCS}/get_v1-0-config-models-reference` },
  create: { label: "Verify API: Add a model (autoConnect, publish validation)", url: `${FLOW_DOCS}/post_v1-0-config-models` },
  tasks: { label: "Verify API: Get all tasks", url: `${FLOW_DOCS}/get_v1-0-config-models-tasks` },
  trace: { label: "IBM: Trace flows in Flow designer", url: `${FLOW_GUIDES}/flow-designer-trace-flows-in-flow-designer` },
  username: { label: "IBM: Login with username (sample; 'never production')", url: `${FLOW_GUIDES}/flow-designer-login-with-username` },
  owaspRedirect: { label: "OWASP: Unvalidated redirects and forwards", url: "https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html" },
  owaspSecrets: { label: "OWASP: Secrets management cheat sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html" },
  owaspTls: { label: "OWASP: Transport layer security cheat sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html" },
};

/** Services whose purpose is to capture and show whatever is sent to them. */
export const INSPECTION_HOSTS = ["webhook.site", "requestbin", "pipedream.net", "beeceptor.com", "requestcatcher.com", "hookbin.com", "ngrok"];

const SECRET_KEY = /(client_?secret|api_?key|apikey|password|passwd|private_?key|access_?token|bearer)/i;

const isEnd = (t: FlowTask) => t.taskType === "End";
const nextIds = (t: FlowTask) => [t.next?.node, ...(t.branches ?? []).map((b) => b.next?.node)].filter((x): x is string => Boolean(x));

/** Branches that are each other's negation (eq x / neq x on the same attribute) cover every case. */
export function branchesExhaustive(branches: FlowBranch[]): boolean {
  if (branches.some((b) => !hasCondition(b.condition))) return true;
  const sig = (b: FlowBranch) => describeCondition(b.condition);
  const flip = (s: string) =>
    s.replace(/ (eq|neq|isTrue|isFalse) /g, (_, op: string) => ` ${{ eq: "neq", neq: "eq", isTrue: "isFalse", isFalse: "isTrue" }[op]} `)
      .replace(/ (isTrue|isFalse)$/g, (_, op: string) => ` ${op === "isTrue" ? "isFalse" : "isTrue"}`);
  const all = branches.map(sig);
  return all.some((a) => all.includes(flip(a)) && flip(a) !== a);
}

/** String values inside Function source that are literal secrets (not ctx./context. references). */
export function literalSecrets(src: string): string[] {
  const hits: string[] = [];
  const pairs = /["']?([A-Za-z_][\w-]*)["']?\s*(?::=|:|=)\s*["']([^"'\n]{6,})["'](?!\s*\+)/g;
  for (const m of src.matchAll(pairs)) {
    const v = m[2].trim();
    const placeholder = /^<[^>]+>$/.test(v) || /^(your|changeme|xxx)/i.test(v);
    if (SECRET_KEY.test(m[1]) && !placeholder && !/\b(ctx|context)\./.test(v) && !/^(@|\$\{|ctx\.|context\.)/.test(v) && !/^(urn:|application\/|Bearer$)/.test(v)) hits.push(m[1]);
  }
  if (/Bearer\s+eyJ[\w-]{10,}\.[\w-]{10,}/.test(src)) hits.push("Bearer JWT");
  for (const m of src.matchAll(/[?&](client_secret|api_?key|password)=([A-Za-z0-9._~-]{6,})/gi)) hits.push(m[1]);
  return [...new Set(hits)];
}

export const FLOW_RULES: FlowRule[] = [
  {
    id: "FLOW-P01",
    version: 1,
    title: "Exactly one Start task",
    severity: "high",
    category: "publish",
    blocksPublish: true,
    why: "The tenant validates models before publishing. IBM's own example error is CSIBZ0059E 'The model cannot have multiple start nodes'.",
    fix: "Keep one Start task and connect any second entry point to it.",
    sources: [SRC.details],
    check: (_f, g) =>
      g.starts.length === 1 ? [] : [{ detail: g.starts.length === 0 ? "The model has no Start task." : `The model has ${g.starts.length} Start tasks.` }],
  },
  {
    id: "FLOW-P02",
    version: 1,
    title: "Task is not connected to a next task",
    severity: "high",
    category: "publish",
    blocksPublish: true,
    why: "IBM: a task without `next` is allowed in a draft, 'but while publishing, the disconnected nodes cause validation errors'.",
    fix: "Set the task's next task, or connect it to an End task.",
    sources: [SRC.create],
    check: (f) =>
      f.tasks
        .filter((t) => !isEnd(t) && nextIds(t).length === 0)
        .map((t) => ({ taskId: t.id, detail: `'${taskLabel(t)}' (${t.taskType}) has no next task.` })),
  },
  {
    id: "FLOW-P03",
    version: 1,
    title: "Connection points at a task that doesn't exist",
    severity: "high",
    category: "publish",
    blocksPublish: true,
    why: "`next.node` must be the id of a task in the model. A dangling id usually comes from deleting a task or editing the JSON by hand.",
    fix: "Point the connection at an existing task id.",
    sources: [SRC.details],
    check: (f, g) =>
      f.tasks.flatMap((t) =>
        nextIds(t)
          .filter((id) => !g.byId.has(id))
          .map((id) => ({ taskId: t.id, detail: `'${taskLabel(t)}' goes to '${id}', which isn't in the model.` }))
      ),
  },
  {
    id: "FLOW-P04",
    version: 1,
    title: "Task names must be unique",
    severity: "medium",
    category: "publish",
    why: "The model schema says taskName is unique except for End and ConditionPoint tasks. Duplicates also make trace logs ambiguous.",
    fix: "Give each task a distinct name that says what it does.",
    sources: [SRC.details],
    check: (f) => {
      const seen = new Map<string, FlowTask[]>();
      for (const t of f.tasks) {
        if (isEnd(t) || t.taskType === "ConditionPoint" || !t.name?.trim()) continue;
        const k = t.name.trim().toLowerCase();
        seen.set(k, [...(seen.get(k) ?? []), t]);
      }
      return [...seen.values()].filter((l) => l.length > 1).map((l) => ({ taskId: l[1].id, detail: `${l.length} tasks are named '${l[0].name}'.` }));
    },
  },
  {
    id: "FLOW-R01",
    version: 1,
    title: "Task can't be reached from Start",
    severity: "medium",
    category: "reliability",
    why: "An unreachable task never runs. It is often a forgotten error page, so failures fall through to the wrong place.",
    fix: "Connect the task into the flow, or delete it if it isn't needed.",
    sources: [SRC.details],
    check: (f, g) =>
      g.starts.length === 0 ? [] : f.tasks.filter((t) => !g.reachable.has(t.id)).map((t) => ({ taskId: t.id, detail: `'${taskLabel(t)}' is never reached.` })),
  },
  {
    id: "FLOW-R02",
    version: 1,
    title: "Decision has no default path",
    severity: "low",
    category: "reliability",
    why: "IBM: 'If no condition is specified on a branch, that branch acts as the default path.' Without one, a value nobody expected has nowhere to go.",
    fix: "Add a branch without a condition (for example to an error page), or make the conditions cover every case.",
    sources: [SRC.details],
    check: (f) =>
      f.tasks
        .filter((t) => t.taskType === "ConditionPoint" && (t.branches?.length ?? 0) > 0 && !branchesExhaustive(t.branches!))
        .map((t) => ({ taskId: t.id, detail: `'${taskLabel(t)}' has ${t.branches!.length} conditional branches and no default.` })),
  },
  {
    id: "FLOW-R03",
    version: 1,
    title: "Loop that never waits for the user",
    severity: "medium",
    category: "reliability",
    why: "A retry loop is fine when it shows a page and waits for input. A loop of server-side tasks repeats without anyone to stop it.",
    fix: "Put a Page or UserForm with 'Action required' in the loop, or count attempts in a Function and leave the loop after a limit.",
    sources: [SRC.tasks],
    check: (_f, g) =>
      findCycles(g)
        .filter((c) => !c.some((id) => waitsForUser(g.byId.get(id)!)))
        .map((c) => ({ taskId: c[0], detail: `Loop: ${c.map((id) => taskLabel(g.byId.get(id)!)).join(" → ")}.` })),
  },
  {
    id: "FLOW-R04",
    version: 1,
    title: "HTTP call result is never checked",
    severity: "medium",
    category: "reliability",
    why: "hc.* calls return a statusCode and responseBody. If nothing checks them, an outage at the other end looks like success.",
    fix: "Check statusCode (or has(…responseBody)) in the Function, and branch on it in the next ConditionPoint.",
    sources: [SRC.tasks],
    check: (f) =>
      f.tasks
        .filter((t) => t.taskType === "Function" && /\bhc\.\w+\(/.test(functionSource(t)) && !/statusCode|has\(/.test(functionSource(t)))
        .map((t) => ({ taskId: t.id, detail: `'${taskLabel(t)}' calls hc.* without checking the response.` })),
  },
  {
    id: "FLOW-S01",
    version: 1,
    title: "Credential written into the flow",
    severity: "critical",
    category: "security",
    why: "Exported flows end up in git, tickets and chat. A secret in the model is readable by anyone with readFlows and every copy of the file.",
    fix: "Remove it from the model, rotate it, and pass it in at run time (for example from an API client's credentials) instead of the file.",
    sources: [SRC.owaspSecrets],
    check: (f) =>
      f.tasks.flatMap((t) => {
        const hits = literalSecrets(functionSource(t) + "\n" + JSON.stringify(t.input ?? {}));
        return hits.length ? [{ taskId: t.id, detail: `'${taskLabel(t)}' contains a literal value for: ${hits.join(", ")}.` }] : [];
      }),
  },
  {
    id: "FLOW-S02",
    version: 1,
    title: "Data sent to a request-inspection service",
    severity: "high",
    category: "security",
    why: "Sites such as webhook.site exist to display whatever is posted to them. IBM's 'Login with username' sample posts the token response to one, which is fine for a demo and a leak anywhere else.",
    fix: "Delete the call. Use the Flow designer trace view for debugging instead.",
    sources: [SRC.username, SRC.trace],
    check: (f) =>
      f.tasks.flatMap((t) => {
        const host = INSPECTION_HOSTS.find((h) => functionSource(t).toLowerCase().includes(h));
        return host ? [{ taskId: t.id, detail: `'${taskLabel(t)}' sends data to ${host}.` }] : [];
      }),
  },
  {
    id: "FLOW-S03",
    version: 1,
    title: "Plain http:// URL",
    severity: "high",
    category: "security",
    why: "Without TLS, tokens and user data on the call or redirect can be read and changed on the way.",
    fix: "Use https://.",
    sources: [SRC.owaspTls],
    check: (f) =>
      f.tasks.flatMap((t) => {
        const text = t.taskType === "Redirect" ? String(t.input?.redirectUrl ?? "") : functionSource(t);
        const m = text.match(/["'(\s]http:\/\/(?!localhost|127\.0\.0\.1)[^\s"')]+/) ?? text.match(/^http:\/\/(?!localhost)\S+/);
        return m ? [{ taskId: t.id, detail: `'${taskLabel(t)}' uses ${m[0].replace(/^["'(\s]/, "").slice(0, 60)}.` }] : [];
      }),
  },
  {
    id: "FLOW-S04",
    version: 1,
    title: "Redirect target comes straight from the request",
    severity: "high",
    category: "security",
    why: "IBM: submitted parameters are stored in the flow context. A Redirect to @context.x@ that no Function sets lets anyone choose where the user is sent (open redirect, phishing).",
    fix: "Compute the URL in a Function from an allow list of known destinations, and redirect to that.",
    sources: [SRC.username, SRC.owaspRedirect],
    check: (f) => {
      const assigned = assignedContextKeys(f.tasks);
      return f.tasks
        .filter((t) => t.taskType === "Redirect")
        .flatMap((t) => {
          const url = String(t.input?.redirectUrl ?? "").trim();
          const lead = url.match(/^@context\.(\w+)@/) ?? url.match(/^\$\{S\(workflow_context\)\.prop\("(\w+)"\)/);
          return lead && !assigned.has(lead[1])
            ? [{ taskId: t.id, detail: `'${taskLabel(t)}' redirects to '${lead[1]}', which only the request can set.` }]
            : [];
        });
    },
  },
  {
    id: "FLOW-S05",
    version: 1,
    title: "Session issued without checking a credential",
    severity: "critical",
    category: "security",
    why: "Signing a JWT for a user and exchanging it (jwt-bearer grant) logs them in. IBM's sample does this with only a username and says it 'must never be used as a production-ready flow'.",
    fix: "Verify a factor (password, passkey, OTP) through the Verify APIs before minting the token, and branch on the result.",
    sources: [SRC.username],
    check: (f) => {
      const all = f.tasks.map(functionSource).join("\n");
      const mints = /jwt\.sign\(/.test(all) && /jwt-bearer/.test(all);
      const verifies = /\/v[12]\.0\/(authnmethods|factors|authentication)|\/verification|IdentityProofing/.test(all) || f.tasks.some((t) => t.taskType === "IdentityProofing");
      const t = f.tasks.find((x) => /jwt\.sign\(/.test(functionSource(x)));
      return mints && !verifies && t ? [{ taskId: t.id, detail: `'${taskLabel(t)}' mints a login token, and no task verifies a factor first.` }] : [];
    },
  },
  {
    id: "FLOW-S06",
    version: 1,
    title: "Trace statement dumps a whole response or token",
    severity: "medium",
    category: "security",
    why: "Trace logs can be downloaded from the trace view. Dumping a full API response or token copies user data and credentials into them.",
    fix: "Trace only the fields you need (for example statusCode), never tokens.",
    sources: [SRC.trace],
    check: (f) =>
      f.tasks.flatMap((t) => {
        const m = functionSource(t).match(/debug:.*jsonToString\(\s*context\.(\w*(response|token|roauth|body)\w*)/i);
        return m ? [{ taskId: t.id, detail: `'${taskLabel(t)}' traces all of context.${m[1]}.` }] : [];
      }),
  },
  {
    id: "FLOW-E01",
    version: 1,
    title: "Tenant-specific ids in the model",
    severity: "low",
    category: "portability",
    why: "Theme ids, form ids and client ids differ per tenant. A flow promoted from Dev keeps pointing at Dev's objects.",
    fix: "After importing into another tenant, update these values (IBM's guides do this step by hand).",
    sources: [SRC.username],
    check: (f) => {
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const ids = new Set<string>();
      for (const t of f.tasks) {
        for (const k of ["themeId", "formId", "flowId"]) if (uuid.test(String(t.input?.[k] ?? ""))) ids.add(`${k} in '${taskLabel(t)}'`);
        for (const m of functionSource(t).matchAll(/["']?(client_?id)["']?\s*:\s*["']([0-9a-f-]{36})["']/gi)) if (uuid.test(m[2])) ids.add(`${m[1]} in '${taskLabel(t)}'`);
      }
      return ids.size ? [{ detail: `${ids.size} value(s) to update per environment: ${[...ids].slice(0, 6).join("; ")}${ids.size > 6 ? "; …" : ""}.` }] : [];
    },
  },
  {
    id: "FLOW-E02",
    version: 1,
    title: "Task type this linter doesn't know",
    severity: "low",
    category: "portability",
    why: "The linter knows the task types IBM documents in GET /v1.0/config/models/tasks. Others may be newer or custom; their inputs aren't checked.",
    fix: "Nothing to change in the flow. Review that task by hand.",
    sources: [SRC.tasks],
    check: (f) =>
      f.tasks
        .filter((t) => !(KNOWN_TASK_TYPES as readonly string[]).includes(t.taskType))
        .map((t) => ({ taskId: t.id, detail: `'${taskLabel(t)}' is a '${t.taskType}' task.` })),
  },
];

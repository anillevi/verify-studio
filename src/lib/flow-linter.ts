export type FlowNodeKind =
  | "start"
  | "form"
  | "http"
  | "decision"
  | "mfa"
  | "directory"
  | "end"
  | "other";

export interface VerifyFlowNode {
  id: string;
  label: string;
  kind: FlowNodeKind;
  description?: string;
  config?: Record<string, unknown>;
}

export interface VerifyFlowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  isErrorBranch?: boolean;
}

export interface VerifyFlowDocument {
  id: string;
  name: string;
  version?: string;
  description?: string;
  source: "live" | "sample" | "uploaded";
  nodes: VerifyFlowNode[];
  edges: VerifyFlowEdge[];
  raw?: unknown;
}

export type FlowLintSeverity = "critical" | "high" | "medium" | "low" | "pass";

export interface FlowLintFinding {
  id: string;
  ruleId: string;
  severity: FlowLintSeverity;
  nodeId?: string;
  nodeLabel?: string;
  title: string;
  summary: string;
  remediation: string;
}

export interface FlowLintReport {
  flowName: string;
  score: number;
  nodeCount: number;
  edgeCount: number;
  unreachableNodeIds: string[];
  lintedNodeIds: string[];
  counts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    pass: number;
  };
  findings: FlowLintFinding[];
}

export interface FlowDiffResult {
  addedNodes: VerifyFlowNode[];
  removedNodes: VerifyFlowNode[];
  modifiedNodes: { id: string; label: string; before: VerifyFlowNode; after: VerifyFlowNode }[];
  addedEdges: VerifyFlowEdge[];
  removedEdges: VerifyFlowEdge[];
}

const SECRET_KEY_RE =
  /(api[_-]?key|client[_-]?secret|password|passwd|secret|bearer\s+[a-z0-9._-]{8,}|sk_live_[a-z0-9]+)/i;

export const SAMPLE_VERIFY_FLOWS: VerifyFlowDocument[] = [
  {
    id: "sample-reg-buggy",
    name: "User Self-Registration + Risk Check (Dev Draft)",
    version: "1.2-dev",
    description: "Draft Verify Flow containing common security & topology bugs for linting.",
    source: "sample",
    nodes: [
      { id: "n-start", label: "Start Registration", kind: "start" },
      { id: "n-form", label: "Collect Email & Profile", kind: "form", description: "Self-service registration form" },
      {
        id: "n-crm",
        label: "Verify Partner in CRM (HTTP)",
        kind: "http",
        config: {
          url: "http://crm-internal.partner.example.com/api/v1/lookup",
          headers: { Authorization: "Bearer sk_live_9823aBcDeFgHiJkLmNoP" },
        },
      },
      { id: "n-create", label: "Create Cloud Directory User", kind: "directory" },
      { id: "n-end", label: "Issue Session & Redirect", kind: "end" },
      {
        id: "n-orphan",
        label: "Legacy Email Approval (Unused)",
        kind: "mfa",
        description: "Disconnected legacy node left behind after refactor",
      },
    ],
    edges: [
      { id: "e1", from: "n-start", to: "n-form", label: "next" },
      { id: "e2", from: "n-form", to: "n-crm", label: "submit" },
      { id: "e3", from: "n-crm", to: "n-create", label: "200 OK" },
      { id: "e4", from: "n-create", to: "n-end", label: "created" },
    ],
  },
  {
    id: "sample-reg-prod",
    name: "User Self-Registration + Risk Check (Prod Hardened)",
    version: "2.0-prod",
    description: "Production-hardened Verify Flow with TLS callout, secret vault reference, MFA enrollment, and error handling.",
    source: "sample",
    nodes: [
      { id: "n-start", label: "Start Registration", kind: "start" },
      { id: "n-form", label: "Collect Email & Profile", kind: "form", description: "Self-service registration form" },
      {
        id: "n-crm",
        label: "Verify Partner in CRM (HTTPS)",
        kind: "http",
        description: "Validated HTTPS partner lookup using Verify secret reference",
        config: {
          url: "https://crm.partner.example.com/api/v1/lookup",
          headers: { Authorization: "${secrets.CRM_API_TOKEN}" },
        },
      },
      { id: "n-mfa", label: "Enroll Passkey / Email OTP", kind: "mfa", description: "Phishing-resistant enrollment" },
      { id: "n-create", label: "Create Cloud Directory User", kind: "directory", description: "SCIM create in cloudIdentityRealm" },
      { id: "n-error", label: "Show Friendly Error Page", kind: "end", description: "Graceful fallback when CRM callout fails" },
      { id: "n-end", label: "Issue Session & Redirect", kind: "end" },
    ],
    edges: [
      { id: "e1", from: "n-start", to: "n-form", label: "next" },
      { id: "e2", from: "n-form", to: "n-crm", label: "submit" },
      { id: "e3", from: "n-crm", to: "n-mfa", label: "200 OK" },
      { id: "e3-err", from: "n-crm", to: "n-error", label: "on error / timeout", isErrorBranch: true },
      { id: "e4", from: "n-mfa", to: "n-create", label: "verified" },
      { id: "e5", from: "n-create", to: "n-end", label: "created" },
    ],
  },
  {
    id: "sample-passkey-onboard",
    name: "Passwordless Passkey Onboarding Flow",
    version: "1.0",
    description: "Adaptive step-up flow inviting eligible employees to enroll a FIDO2 Passkey.",
    source: "sample",
    nodes: [
      { id: "p-start", label: "Post-Login Trigger", kind: "start" },
      { id: "p-check", label: "Check Existing FIDO2 Factor", kind: "decision", description: "CELx check on enrolled authenticators" },
      { id: "p-enroll", label: "Prompt Passkey Registration", kind: "mfa", description: "WebAuthn platform authenticator prompt" },
      { id: "p-done", label: "Complete Sign-In", kind: "end" },
    ],
    edges: [
      { id: "pe1", from: "p-start", to: "p-check", label: "next" },
      { id: "pe2", from: "p-check", to: "p-enroll", label: "not enrolled" },
      { id: "pe3", from: "p-check", to: "p-done", label: "already enrolled" },
      { id: "pe4", from: "p-enroll", to: "p-done", label: "enrolled / skip" },
    ],
  },
];

function inferKind(raw: Record<string, unknown>, idx: number): FlowNodeKind {
  const t = String(raw.kind ?? raw.type ?? raw.taskType ?? raw.label ?? raw.name ?? "").toLowerCase();
  if (t.includes("start") || t.includes("trigger") || idx === 0) return "start";
  if (t.includes("end") || t.includes("finish") || t.includes("redirect") || t.includes("error")) return "end";
  if (t.includes("http") || t.includes("webhook") || t.includes("callout") || t.includes("rest")) return "http";
  if (t.includes("mfa") || t.includes("fido") || t.includes("otp") || t.includes("passkey")) return "mfa";
  if (t.includes("decision") || t.includes("rule") || t.includes("branch") || t.includes("check")) return "decision";
  if (t.includes("user") || t.includes("scim") || t.includes("directory")) return "directory";
  if (t.includes("form") || t.includes("page")) return "form";
  return "other";
}

export function normalizeRawFlowJson(
  raw: unknown,
  source: VerifyFlowDocument["source"] = "uploaded"
): VerifyFlowDocument {
  if (!raw || typeof raw !== "object") {
    throw new Error("Flow JSON must be an object.");
  }
  const obj = raw as Record<string, unknown>;
  const rawNodes =
    (obj.nodes as Record<string, unknown>[] | undefined) ??
    (obj.tasks as Record<string, unknown>[] | undefined) ??
    ((obj.flow as Record<string, unknown> | undefined)?.nodes as Record<string, unknown>[] | undefined) ??
    [];
  const rawEdges =
    (obj.edges as Record<string, unknown>[] | undefined) ??
    (obj.transitions as Record<string, unknown>[] | undefined) ??
    ((obj.flow as Record<string, unknown> | undefined)?.edges as Record<string, unknown>[] | undefined) ??
    [];

  if (!Array.isArray(rawNodes) || rawNodes.length === 0) {
    throw new Error("Flow JSON must contain a non-empty 'nodes' (or 'tasks') array.");
  }

  const nodes: VerifyFlowNode[] = rawNodes.map((n, idx) => ({
    id: String(n.id ?? `node-${idx}`),
    label: String(n.label ?? n.name ?? n.id ?? `Node ${idx + 1}`),
    kind: inferKind(n, idx),
    description: typeof n.description === "string" ? n.description : undefined,
    config:
      n.config && typeof n.config === "object"
        ? (n.config as Record<string, unknown>)
        : n.properties && typeof n.properties === "object"
          ? (n.properties as Record<string, unknown>)
          : undefined,
  }));

  const edges: VerifyFlowEdge[] = Array.isArray(rawEdges)
    ? rawEdges.map((e, idx) => {
        const lbl = typeof e.label === "string" ? e.label : typeof e.condition === "string" ? e.condition : undefined;
        return {
          id: String(e.id ?? `edge-${idx}`),
          from: String(e.from ?? e.source ?? ""),
          to: String(e.to ?? e.target ?? ""),
          label: lbl,
          isErrorBranch:
            Boolean(e.isErrorBranch) ||
            (lbl ? /(error|fail|catch|timeout|deny)/i.test(lbl) : false),
        };
      })
    : [];

  return {
    id: String(obj.id ?? `flow-${Date.now()}`),
    name: String(obj.name ?? "Imported Verify Flow"),
    version: typeof obj.version === "string" ? obj.version : undefined,
    description: typeof obj.description === "string" ? obj.description : undefined,
    source,
    nodes,
    edges,
    raw,
  };
}

export function lintVerifyFlow(flow: VerifyFlowDocument): FlowLintReport {
  const findings: FlowLintFinding[] = [];
  const lintedNodeIds = new Set<string>();

  // 1. Reachability BFS from start node(s)
  const startNodes = flow.nodes.filter((n) => n.kind === "start");
  const roots = startNodes.length > 0 ? startNodes : flow.nodes.slice(0, 1);
  const visited = new Set<string>();
  const queue = roots.map((r) => r.id);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const edge of flow.edges) {
      if (edge.from === cur && !visited.has(edge.to)) {
        queue.push(edge.to);
      }
    }
  }

  const unreachableNodeIds = flow.nodes
    .filter((n) => !visited.has(n.id))
    .map((n) => n.id);

  for (const nid of unreachableNodeIds) {
    const node = flow.nodes.find((n) => n.id === nid)!;
    lintedNodeIds.add(nid);
    findings.push({
      id: `unreachable-${nid}`,
      ruleId: "FLOW-004",
      severity: "medium",
      nodeId: nid,
      nodeLabel: node.label,
      title: "Unreachable / orphan flow node",
      summary: `Node '${node.label}' has no incoming path from the Start node.`,
      remediation: "Connect this node to an active transition or delete dead nodes before publishing.",
    });
  }

  // 2. Per-node static security checks
  for (const node of flow.nodes) {
    const cfgText = node.config ? JSON.stringify(node.config) : "";

    // FLOW-001: Hardcoded secret detection (ignore ${secrets...} vault references)
    if (cfgText) {
      const strippedRefs = cfgText.replace(/\$\{secrets\.[^}]+\}/g, "");
      if (SECRET_KEY_RE.test(strippedRefs)) {
        lintedNodeIds.add(node.id);
        findings.push({
          id: `secret-${node.id}`,
          ruleId: "FLOW-001",
          severity: "critical",
          nodeId: node.id,
          nodeLabel: node.label,
          title: "Hardcoded credential or API token inside flow node",
          summary: `Node '${node.label}' appears to embed a literal bearer token, API key, or secret in its configuration.`,
          remediation:
            "Replace literal credentials with IBM Verify secret references (e.g. ${secrets.MY_API_TOKEN}) and rotate the exposed credential immediately.",
        });
      }
    }

    // FLOW-003: Plaintext HTTP external URL
    const urlStr = typeof node.config?.url === "string" ? node.config.url : "";
    if (
      urlStr &&
      urlStr.toLowerCase().startsWith("http://") &&
      !urlStr.includes("localhost") &&
      !urlStr.includes("127.0.0.1")
    ) {
      lintedNodeIds.add(node.id);
      findings.push({
        id: `http-${node.id}`,
        ruleId: "FLOW-003",
        severity: "high",
        nodeId: node.id,
        nodeLabel: node.label,
        title: "Plaintext HTTP external connector URL",
        summary: `External webhook '${urlStr}' does not enforce HTTPS/TLS.`,
        remediation: "Switch the connector endpoint to HTTPS to protect user PII and tokens in transit.",
      });
    }

    // FLOW-002: External HTTP node missing error branch
    if (node.kind === "http") {
      const outgoing = flow.edges.filter((e) => e.from === node.id);
      const hasErrorEdge = outgoing.some((e) => e.isErrorBranch);
      if (!hasErrorEdge) {
        lintedNodeIds.add(node.id);
        findings.push({
          id: `err-branch-${node.id}`,
          ruleId: "FLOW-002",
          severity: "high",
          nodeId: node.id,
          nodeLabel: node.label,
          title: "HTTP callout missing error/timeout fallback branch",
          summary: `External HTTP node '${node.label}' has ${outgoing.length} outgoing edge(s) and no error/timeout branch.`,
          remediation:
            "Add an explicit error/timeout transition leading to a safe fallback or deny page so third-party outages don't hang user sign-ins.",
        });
      }
    }
  }

  // 3. Cycle detection (DFS)
  const state = new Map<string, 0 | 1 | 2>();
  let cycleFound = false;
  const dfs = (id: string) => {
    state.set(id, 1);
    for (const e of flow.edges) {
      if (e.from !== id) continue;
      const st = state.get(e.to) ?? 0;
      if (st === 1) cycleFound = true;
      else if (st === 0) dfs(e.to);
    }
    state.set(id, 2);
  };
  for (const n of flow.nodes) {
    if ((state.get(n.id) ?? 0) === 0) dfs(n.id);
  }
  if (cycleFound) {
    findings.push({
      id: "flow-cycle",
      ruleId: "FLOW-005",
      severity: "medium",
      title: "Cycle detected in flow transition graph",
      summary: "One or more edges loop back to an ancestor node; verify retry counters prevent infinite loops.",
      remediation: "Ensure every retry loop increments a bounded counter and exits cleanly on max retries.",
    });
  }

  if (findings.length === 0) {
    findings.push({
      id: "flow-pass",
      ruleId: "FLOW-PASS",
      severity: "pass",
      title: "Flow passes all static security & topology checks",
      summary: "No hardcoded secrets, insecure HTTP endpoints, missing error branches, or unreachable nodes detected.",
      remediation: "Ready for cross-environment diff review and publishing.",
    });
  }

  const penaltyMap: Record<FlowLintSeverity, number> = {
    critical: 30,
    high: 18,
    medium: 10,
    low: 4,
    pass: 0,
  };
  const penalty = findings.reduce((acc, f) => acc + penaltyMap[f.severity], 0);
  const score = Math.max(10, 100 - Math.min(90, penalty));

  return {
    flowName: flow.name,
    score,
    nodeCount: flow.nodes.length,
    edgeCount: flow.edges.length,
    unreachableNodeIds,
    lintedNodeIds: Array.from(lintedNodeIds),
    counts: {
      critical: findings.filter((f) => f.severity === "critical").length,
      high: findings.filter((f) => f.severity === "high").length,
      medium: findings.filter((f) => f.severity === "medium").length,
      low: findings.filter((f) => f.severity === "low").length,
      pass: findings.filter((f) => f.severity === "pass").length,
    },
    findings,
  };
}

export function diffFlows(
  flowA: VerifyFlowDocument,
  flowB: VerifyFlowDocument
): FlowDiffResult {
  const mapA = new Map(flowA.nodes.map((n) => [n.id, n]));
  const mapB = new Map(flowB.nodes.map((n) => [n.id, n]));

  const addedNodes = flowB.nodes.filter((n) => !mapA.has(n.id));
  const removedNodes = flowA.nodes.filter((n) => !mapB.has(n.id));
  const modifiedNodes: FlowDiffResult["modifiedNodes"] = [];

  for (const [id, nA] of mapA.entries()) {
    const nB = mapB.get(id);
    if (!nB) continue;
    if (
      nA.label !== nB.label ||
      nA.kind !== nB.kind ||
      JSON.stringify(nA.config ?? null) !== JSON.stringify(nB.config ?? null)
    ) {
      modifiedNodes.push({ id, label: nB.label, before: nA, after: nB });
    }
  }

  const edgeKey = (e: VerifyFlowEdge) => `${e.from}->${e.to}:${e.label ?? ""}`;
  const setA = new Set(flowA.edges.map(edgeKey));
  const setB = new Set(flowB.edges.map(edgeKey));

  const addedEdges = flowB.edges.filter((e) => !setA.has(edgeKey(e)));
  const removedEdges = flowA.edges.filter((e) => !setB.has(edgeKey(e)));

  return { addedNodes, removedNodes, modifiedNodes, addedEdges, removedEdges };
}

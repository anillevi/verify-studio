/**
 * Fake Flow designer API for the practice tenant (documented paths under /v1.0/config/models).
 * Publish validation reuses the linter's publish rules; error ids are SANDBOX_*, never IBM's.
 */
import { lintFlow } from "@/lib/flows/engine";
import { FlowParseError, parseFlowModel } from "@/lib/flows/parse";
import type { SandboxState } from "@/lib/server/sandbox/state";
import type { SandboxFlowModel } from "@/lib/server/sandbox/flow-lab";

type Json = Record<string, unknown>;
interface R {
  status: number;
  data: unknown;
  headers?: Record<string, string>;
}

const fail = (status: number, messageId: string, messageDescription: string): R => ({ status, data: { messageId, messageDescription } });

export function exportFile(f: SandboxFlowModel) {
  return { reference: f.reference, propertiesSchemaVersion: f.propertiesSchemaVersion, model: f.tasks };
}

function summary(f: SandboxFlowModel) {
  return {
    tags: f.tags,
    create_time: f.createTime,
    description: f.description,
    has_associations: false,
    id: f.id,
    name: f.name,
    reference: f.reference,
    status: f.status,
    tenantId: "practice-tenant",
    update_time: f.updateTime,
    version: f.version,
  };
}

/** Publish-blocking problems, shaped like ResponseWithValidationErrors. */
export function validationErrors(f: SandboxFlowModel) {
  const report = lintFlow(parseFlowModel(exportFile(f), "sandbox", f.name));
  return report.findings
    .filter((x) => x.blocksPublish)
    .map((x) => ({ messageId: `SANDBOX_${x.ruleId.replace("-", "_")}`, messageDescription: x.detail, nodeId: x.taskId ?? null, nodeName: x.taskName ?? null }));
}

/** The "model" part of a multipart/form-data body (the documented upload field). */
export function multipartField(body: string, field: string): string | undefined {
  const re = new RegExp(`name="${field}"(?:; filename="[^"]*")?\\r?\\n(?:[^\\r\\n]+\\r?\\n)*\\r?\\n([\\s\\S]*?)\\r?\\n--`, "m");
  return body.match(re)?.[1];
}

export function handleFlows(s: SandboxState, method: string, seg: string[], query: URLSearchParams, rawBody: unknown): R | null {
  if (!(seg[0] === "v1.0" && seg[1] === "config" && seg[2] === "models")) return null;
  const ref = seg[3];
  if (!ref) {
    if (method !== "GET") return null;
    const status = query.get("status");
    const flows = s.flows.filter((f) => !status || f.status === status).map(summary);
    return { status: 200, data: { count: flows.length, flows, limit: 100, page: 1, total: flows.length } };
  }
  if (ref === "tasks" && method === "GET") {
    return { status: 200, data: { types: ["Start", "ConditionPoint", "End", "Page", "Redirect", "UserForm", "Function", "CreateUser", "FetchUser"].map((t) => ({ id: `isv_${t.toLowerCase()}`, taskType: t })) } };
  }
  const flow = s.flows.find((f) => f.reference === ref);
  if (!flow) return fail(404, "SANDBOX_FLOW_NOT_FOUND", `Model '${ref}' was not found.`);
  const action = seg[4];
  if (action === "export" && method === "GET") {
    return { status: 200, data: JSON.stringify(exportFile(flow)), headers: { "content-disposition": `attachment;filename="${flow.name}.json"` } };
  }
  if (action === "publish" && method === "POST") {
    const errors = validationErrors(flow);
    if (errors.length) return { status: 400, data: { messageId: "SANDBOX_FLOW_INVALID", messageDescription: `Fix ${errors.length} issue(s) before publishing.`, errors } };
    flow.status = "published";
    flow.version += 1;
    flow.updateTime = Date.now();
    return { status: 201, data: {} };
  }
  if (action) return null;
  if (method === "GET") {
    const data: Json = summary(flow);
    if (query.get("includeModelData") === "true") data.model = { model: flow.tasks, propertiesSchemaVersion: flow.propertiesSchemaVersion, reference: flow.reference };
    if (query.get("showErrors") === "true") data.errors = validationErrors(flow);
    return { status: 200, data };
  }
  if (method === "PUT") {
    const part = typeof rawBody === "string" ? multipartField(rawBody, "model") : undefined;
    if (!part) return fail(400, "SANDBOX_FLOW_BAD_REQUEST", "Send the model as the multipart field 'model'.");
    try {
      const parsed = parseFlowModel(part, "sandbox", flow.name);
      flow.tasks = parsed.tasks;
    } catch (e) {
      return fail(400, "SANDBOX_FLOW_BAD_REQUEST", e instanceof FlowParseError ? e.message : "The model file isn't valid.");
    }
    const name = typeof rawBody === "string" ? multipartField(rawBody, "name") : undefined;
    if (name?.trim()) flow.name = name.trim();
    // Editing a published model leaves a draft until it is published again.
    flow.status = "draft";
    flow.updateTime = Date.now();
    return { status: 200, data: query.get("showErrors") === "true" ? { errors: validationErrors(flow) } : {} };
  }
  return null;
}

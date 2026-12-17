/**
 * IBM Verify Flow designer model, as documented and as exported (Phase 4.3).
 *
 * Sources (verified 2026-12-17):
 * - GET  /v1.0/config/models                      (readFlows, manageFlows): { count, flows[], limit, page, total }
 * - GET  /v1.0/config/models/{reference}?includeModelData=true&showErrors=true (readFlows, manageFlows)
 *        → FlowsDetails + { model: { model: TaskType[], propertiesSchemaVersion, reference }, errors[] }
 * - GET  /v1.0/config/models/{reference}/export   (manageFlows): the file the console imports
 * - PUT  /v1.0/config/models/{reference}          (manageFlows): multipart, field "model" = JSON file
 * - POST /v1.0/config/models/{reference}/publish  (manageFlows)
 * - GET  /v1.0/config/models/tasks                (readFlows, manageFlows): task types and their inputs
 * Exported files in IBM-Security/verify-saas-resources (MIT) have the shape
 * { reference, propertiesSchemaVersion, model: TaskType[] }.
 */

export const FLOW_DOCS = "https://docs.verify.ibm.com/verify/reference";
export const FLOW_GUIDES = "https://docs.verify.ibm.com/verify/docs";
export const IBM_FLOW_SAMPLES = "https://github.com/IBM-Security/verify-saas-resources/tree/main/flows";

/** Task types listed by GET /v1.0/config/models/tasks (docs example). Others are kept as-is. */
export const KNOWN_TASK_TYPES = [
  "Start",
  "End",
  "ConditionPoint",
  "Page",
  "Redirect",
  "UserForm",
  "Function",
  "CreateUser",
  "FetchUser",
  "IdentityProofing",
  "InitiateAccessRequestApproval",
  "AskForApproval",
  "CompleteApproval",
] as const;

export interface FlowNext {
  node?: string;
  connectionLabel?: string;
}

export interface FlowComparand {
  op: string;
  vl?: string;
}

/** BranchCondition: { type: "basic", condition: [{ "<attr>": [comparand, …] }, …] }. */
export interface FlowBranchCondition {
  type?: string;
  condition?: Array<Record<string, FlowComparand[]>>;
  reference?: string;
}

export interface FlowBranch {
  condition?: FlowBranchCondition | null;
  next?: FlowNext | null;
}

export interface FlowTask {
  id: string;
  name?: string;
  taskType: string;
  next?: FlowNext | null;
  branches?: FlowBranch[];
  input?: Record<string, unknown>;
  output?: string[];
  position?: { x: number; y: number };
  [extra: string]: unknown;
}

/** A validation error the tenant returned with showErrors=true. */
export interface FlowServerError {
  messageId?: string;
  messageDescription?: string;
  nodeId?: string | null;
  nodeName?: string | null;
}

export type FlowSource = "live" | "sandbox" | "file" | "gallery";

export interface ParsedFlow {
  reference: string;
  name: string;
  description?: string;
  status?: "draft" | "published" | string;
  version?: number;
  propertiesSchemaVersion?: number;
  tasks: FlowTask[];
  serverErrors: FlowServerError[];
  source: FlowSource;
}

/** List row from GET /v1.0/config/models (FlowsDetails). */
export interface FlowSummary {
  reference: string;
  name: string;
  description?: string;
  status?: string;
  version?: number;
  tags?: string[];
  hasAssociations?: boolean;
  updated?: number;
}

export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  /** Branch of a ConditionPoint: index, and whether it has no condition (the default path). */
  branchIndex?: number;
  isDefault?: boolean;
  condition?: string;
}

/**
 * Server side of "Run on the tenant": POST /v1.0/attributequery/preview
 * (manageAttributes). The preview computes an attribute's value for a user and
 * stores nothing; it's still a POST, so Safe Mode would normally block it.
 *
 * The user chose (2026-12-17) to allow it on live tenants without an unlock,
 * but only when the expression can't change or leak anything: every call in it
 * must be a documented pure function. Anything that calls out (hc.*, oauth.*),
 * writes (createUser, updateUser, session/cache Set), reads secrets, signs
 * tokens, or isn't in the catalogue is refused. Expressions that don't parse
 * are refused too (fail closed). Every attempt is audited.
 */
import fs from "node:fs";
import path from "node:path";
import { type AttrDatatype, DATATYPES } from "@/lib/attrfn/run";

export const PREVIEW_PATH = "/v1.0/attributequery/preview";

export { gateLivePreviewClient as gateLivePreview, type PreviewGate } from "@/lib/attrfn/gate";

export interface PreviewBody {
  user?: Record<string, unknown>;
  idsuser?: Record<string, unknown>;
  uid?: string;
  attribute: { name: string; sourceType: "static"; datatype: AttrDatatype; value: string; function: { custom: string } };
}

/** The documented PreviewInputBean. A static attribute carries the function; value is ctx.currentValue. */
export function previewBody(i: { expression: string; datatype?: string; currentValue?: string; user?: unknown; idsuser?: unknown; uid?: string }): PreviewBody {
  const datatype = (DATATYPES as string[]).includes(i.datatype ?? "") ? (i.datatype as AttrDatatype) : "string";
  const obj = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : undefined);
  return {
    ...(i.uid ? { uid: i.uid } : {}),
    ...(obj(i.user) ? { user: obj(i.user) } : {}),
    ...(obj(i.idsuser) ? { idsuser: obj(i.idsuser) } : {}),
    attribute: { name: "verify_studio_preview", sourceType: "static", datatype, value: i.currentValue ?? "", function: { custom: i.expression } },
  };
}

export interface PreviewAuditEntry {
  at: string;
  tenantId: string;
  allowed: boolean;
  messageId?: string;
  /** Length only: the expression may contain customer data. */
  expressionLength: number;
  calls: string[];
}

const AUDIT_FILE = path.join(process.cwd(), ".verify-workbench", "attrfn-preview-audit.jsonl");
const recent: PreviewAuditEntry[] = [];

export function auditPreview(e: Omit<PreviewAuditEntry, "at">): PreviewAuditEntry {
  const entry = { at: new Date().toISOString(), ...e };
  recent.push(entry);
  if (recent.length > 200) recent.splice(0, recent.length - 200);
  if (process.env.NODE_ENV !== "test" && !process.env.VITEST) {
    try {
      fs.mkdirSync(path.dirname(AUDIT_FILE), { recursive: true });
      fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + "\n", { mode: 0o600 });
    } catch {
      /* the in-memory log still has it */
    }
  }
  return entry;
}

export function recentPreviewAudit(tenantId: string): PreviewAuditEntry[] {
  return recent.filter((e) => e.tenantId === tenantId).slice(-50);
}

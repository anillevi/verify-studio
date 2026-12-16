/**
 * Server-side helpdesk audit log and two-step confirmation for MFA Rescue.
 *
 * - Every preview, refusal and executed action is recorded on the server, so
 *   the log can't be skipped by the browser. Live-tenant entries are also
 *   appended to .verify-workbench/helpdesk-audit.jsonl (git-ignored). Practice
 *   entries live in the sandbox state and reset with the scenario.
 * - An action runs only with a single-use confirmation id from a preview of
 *   the same action, issued in the last 2 minutes.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getSandboxState } from "@/lib/server/sandbox/state";
import { isSandboxTenantId } from "@/lib/server/sandbox/tenant";

export type RescueAction = "unlock_user" | "delete_factor";

export interface AuditEntry {
  at: string;
  tenantId: string;
  sandbox: boolean;
  phase: "previewed" | "refused" | "executed" | "failed";
  action: RescueAction;
  userId: string;
  userName?: string;
  factorId?: string;
  factorType?: string;
  ticket?: string;
  verification?: string;
  request?: string;
  detail?: string;
}

const MAX_MEMORY = 500;
const CONFIRM_TTL_MS = 2 * 60 * 1000;
const AUDIT_FILE = path.join(process.cwd(), ".verify-workbench", "helpdesk-audit.jsonl");

interface Pending {
  key: string;
  expires: number;
  risk: "normal" | "high";
  userName?: string;
}

const g = globalThis as unknown as {
  __vsAudit?: AuditEntry[];
  __vsPending?: Map<string, Pending>;
};
const live = (g.__vsAudit ??= []);
const pending = (g.__vsPending ??= new Map());

export function recordAudit(e: Omit<AuditEntry, "at" | "sandbox">): AuditEntry {
  const entry: AuditEntry = { at: new Date().toISOString(), sandbox: isSandboxTenantId(e.tenantId), ...e };
  if (entry.sandbox) {
    const s = getSandboxState();
    s.helpdesk.audit.push(entry);
  } else {
    live.push(entry);
    if (live.length > MAX_MEMORY) live.splice(0, live.length - MAX_MEMORY);
    if (process.env.NODE_ENV !== "test") {
      try {
        fs.mkdirSync(path.dirname(AUDIT_FILE), { recursive: true });
        fs.appendFileSync(AUDIT_FILE, JSON.stringify(entry) + "\n", { mode: 0o600 });
      } catch {
        // The in-memory log still has it; never block a rescue on disk errors.
      }
    }
  }
  return entry;
}

export function listAudit(tenantId: string): AuditEntry[] {
  const list = isSandboxTenantId(tenantId) ? getSandboxState().helpdesk.audit : live.filter((e) => e.tenantId === tenantId);
  return [...list].reverse();
}

function actionKey(tenantId: string, action: RescueAction, userId: string, factorId?: string) {
  return `${tenantId}|${action}|${userId}|${factorId ?? ""}`;
}

export function issueConfirmation(
  tenantId: string,
  action: RescueAction,
  userId: string,
  factorId: string | undefined,
  risk: "normal" | "high",
  userName?: string,
  now = Date.now()
): string {
  for (const [id, p] of pending) if (p.expires < now) pending.delete(id);
  const id = crypto.randomUUID();
  pending.set(id, { key: actionKey(tenantId, action, userId, factorId), expires: now + CONFIRM_TTL_MS, risk, userName });
  return id;
}

export type ConfirmResult = { ok: true } | { ok: false; messageId: string; message: string };

/**
 * Consume a confirmation id. High-risk actions also need the user's userName
 * typed back, so a rushed click can't remove someone's last factor.
 */
export function consumeConfirmation(
  id: string | undefined,
  tenantId: string,
  action: RescueAction,
  userId: string,
  factorId: string | undefined,
  typedUserName: string | undefined,
  now = Date.now()
): ConfirmResult {
  const p = id ? pending.get(id) : undefined;
  if (!p || p.expires < now || p.key !== actionKey(tenantId, action, userId, factorId)) {
    if (id) pending.delete(id);
    return {
      ok: false,
      messageId: "VS_CONFIRM_REQUIRED",
      message: "Preview this action first, then confirm it within 2 minutes.",
    };
  }
  if (p.risk === "high" && (typedUserName ?? "").trim().toLowerCase() !== (p.userName ?? "").toLowerCase()) {
    return {
      ok: false,
      messageId: "VS_CONFIRM_TYPED_NAME",
      message: "This is a high-risk change: type the user's username exactly to confirm.",
    };
  }
  pending.delete(id!);
  return { ok: true };
}

export function __resetHelpdeskForTests() {
  live.length = 0;
  pending.clear();
}

/**
 * Server-authoritative Read-Only Safe Mode.
 *
 * Every live tenant is READ-ONLY by default. Writes (POST/PUT/PATCH/DELETE to
 * the tenant) are only permitted while the tenant holds an explicit write unlock
 * granted through POST /api/safe-mode:
 *   - time-boxed (1 to 60 minutes), held in server memory, so a restart re-locks; or
 *   - "until locked" (minutes: "always"), an admin's standing choice for a tenant.
 *     It is stored in .verify-workbench/safe-mode.json (0600) so it survives a
 *     restart, and stays until someone locks the tenant again.
 *
 * Enforcement is central: verifyApiRequest() calls assertTenantWritable() for
 * every non-GET request, so a route cannot forget the check and a client cannot
 * bypass it by omitting a header.
 */

import fs from "node:fs";
import path from "node:path";

export const DEFAULT_UNLOCK_MINUTES = 15;
export const MAX_UNLOCK_MINUTES = 60;

export interface WriteUnlock {
  tenantId: string;
  reason: string;
  unlockedAt: number;
  /** null: unlocked until someone locks the tenant again. */
  expiresAt: number | null;
}

export interface SafeModeStatus {
  tenantId: string;
  readOnly: boolean;
  unlock?: {
    reason: string;
    unlockedAt: string;
    /** Absent for a standing unlock. */
    expiresAt?: string;
    remainingSeconds?: number;
    /** True when the tenant stays writable until it is locked again. */
    persistent: boolean;
  };
}

const store = globalThis as unknown as { __verifyStudioWriteUnlocks?: Map<string, WriteUnlock> };

const FILE = path.join(process.cwd(), ".verify-workbench", "safe-mode.json");
const usesFile = () => !(process.env.NODE_ENV === "test" || process.env.VITEST);

/** Standing unlocks survive a restart; time-boxed ones never touch disk. */
function loadStanding(map: Map<string, WriteUnlock>) {
  if (!usesFile()) return;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, "utf8")) as { unlocks?: WriteUnlock[] };
    for (const u of raw.unlocks ?? []) {
      if (u && typeof u.tenantId === "string" && u.expiresAt === null) map.set(u.tenantId, u);
    }
  } catch {
    // No file yet, or unreadable: every tenant stays read-only.
  }
}

function saveStanding(map: Map<string, WriteUnlock>) {
  if (!usesFile()) return;
  const unlocks = [...map.values()].filter((u) => u.expiresAt === null);
  fs.mkdirSync(path.dirname(FILE), { recursive: true, mode: 0o700 });
  fs.writeFileSync(FILE, JSON.stringify({ version: 1, unlocks }, null, 2) + "\n", { mode: 0o600 });
}

function unlocks(): Map<string, WriteUnlock> {
  if (!store.__verifyStudioWriteUnlocks) {
    store.__verifyStudioWriteUnlocks = new Map();
    loadStanding(store.__verifyStudioWriteUnlocks);
  }
  return store.__verifyStudioWriteUnlocks;
}

function activeUnlock(tenantId: string, now = Date.now()): WriteUnlock | null {
  const u = unlocks().get(tenantId);
  if (!u) return null;
  if (u.expiresAt !== null && u.expiresAt <= now) {
    unlocks().delete(tenantId);
    return null;
  }
  return u;
}

export function getSafeModeStatus(tenantId: string, now = Date.now()): SafeModeStatus {
  const u = activeUnlock(tenantId, now);
  if (!u) return { tenantId, readOnly: true };
  return {
    tenantId,
    readOnly: false,
    unlock: {
      reason: u.reason,
      unlockedAt: new Date(u.unlockedAt).toISOString(),
      persistent: u.expiresAt === null,
      ...(u.expiresAt === null
        ? {}
        : {
            expiresAt: new Date(u.expiresAt).toISOString(),
            remainingSeconds: Math.max(0, Math.round((u.expiresAt - now) / 1000)),
          }),
    },
  };
}

export function unlockTenantWrites(
  tenantId: string,
  reason: string,
  minutes: number | "always" = DEFAULT_UNLOCK_MINUTES,
  now = Date.now()
): SafeModeStatus {
  const trimmed = reason.trim();
  if (trimmed.length < 3) {
    throw { status: 400, messageId: "UNLOCK_REASON_REQUIRED", messageDescription: "Give a short reason for unlocking writes." };
  }
  const expiresAt =
    minutes === "always" ? null : now + Math.min(Math.max(1, Math.round(Number(minutes) || DEFAULT_UNLOCK_MINUTES)), MAX_UNLOCK_MINUTES) * 60_000;
  const wasStanding = unlocks().get(tenantId)?.expiresAt === null;
  unlocks().set(tenantId, { tenantId, reason: trimmed.slice(0, 200), unlockedAt: now, expiresAt });
  if (expiresAt === null || wasStanding) saveStanding(unlocks());
  return getSafeModeStatus(tenantId, now);
}

export function lockTenantWrites(tenantId: string): SafeModeStatus {
  const wasStanding = unlocks().get(tenantId)?.expiresAt === null;
  unlocks().delete(tenantId);
  if (wasStanding) saveStanding(unlocks());
  return getSafeModeStatus(tenantId);
}

export function isTenantWritable(tenantId: string, now = Date.now()): boolean {
  return activeUnlock(tenantId, now) !== null;
}

export function safeModeBlockedPayload() {
  return {
    status: 403,
    messageId: "SAFE_MODE_READ_ONLY",
    messageDescription:
      "Read-Only Safe Mode is active for this live tenant. Unlock writes (top bar → Read-only) with a reason before changing tenant configuration.",
  };
}

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function isWriteMethod(method: string | undefined): boolean {
  return !READ_METHODS.has((method ?? "GET").toUpperCase());
}

/** Throws a Verify-style 403 payload when a write is attempted on a locked tenant. */
export function assertTenantWritable(tenantId: string, method: string | undefined): void {
  if (isWriteMethod(method) && !isTenantWritable(tenantId)) {
    throw safeModeBlockedPayload();
  }
}

/** Test helper. */
export function __resetSafeModeForTests() {
  unlocks().clear();
}

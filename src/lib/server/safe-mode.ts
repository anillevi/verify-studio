/**
 * Server-authoritative Read-Only Safe Mode.
 *
 * Every live tenant is READ-ONLY by default. Writes (POST/PUT/PATCH/DELETE to
 * the tenant) are only permitted while the tenant holds an explicit, time-boxed
 * write unlock granted through POST /api/safe-mode. The state lives in server
 * memory only, so restarting Verify Studio re-locks everything.
 *
 * Enforcement is central: verifyApiRequest() calls assertTenantWritable() for
 * every non-GET request, so a route cannot forget the check and a client cannot
 * bypass it by omitting a header.
 */

export const DEFAULT_UNLOCK_MINUTES = 15;
export const MAX_UNLOCK_MINUTES = 60;

export interface WriteUnlock {
  tenantId: string;
  reason: string;
  unlockedAt: number;
  expiresAt: number;
}

export interface SafeModeStatus {
  tenantId: string;
  readOnly: boolean;
  unlock?: { reason: string; unlockedAt: string; expiresAt: string; remainingSeconds: number };
}

const store = globalThis as unknown as { __verifyStudioWriteUnlocks?: Map<string, WriteUnlock> };

function unlocks(): Map<string, WriteUnlock> {
  if (!store.__verifyStudioWriteUnlocks) store.__verifyStudioWriteUnlocks = new Map();
  return store.__verifyStudioWriteUnlocks;
}

function activeUnlock(tenantId: string, now = Date.now()): WriteUnlock | null {
  const u = unlocks().get(tenantId);
  if (!u) return null;
  if (u.expiresAt <= now) {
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
      expiresAt: new Date(u.expiresAt).toISOString(),
      remainingSeconds: Math.max(0, Math.round((u.expiresAt - now) / 1000)),
    },
  };
}

export function unlockTenantWrites(
  tenantId: string,
  reason: string,
  minutes = DEFAULT_UNLOCK_MINUTES,
  now = Date.now()
): SafeModeStatus {
  const trimmed = reason.trim();
  if (trimmed.length < 3) {
    throw { status: 400, messageId: "UNLOCK_REASON_REQUIRED", messageDescription: "Give a short reason for unlocking writes." };
  }
  const mins = Math.min(Math.max(1, Math.round(minutes)), MAX_UNLOCK_MINUTES);
  unlocks().set(tenantId, { tenantId, reason: trimmed.slice(0, 200), unlockedAt: now, expiresAt: now + mins * 60_000 });
  return getSafeModeStatus(tenantId, now);
}

export function lockTenantWrites(tenantId: string): SafeModeStatus {
  unlocks().delete(tenantId);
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

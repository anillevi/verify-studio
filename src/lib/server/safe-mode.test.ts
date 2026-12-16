import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetSafeModeForTests,
  assertTenantWritable,
  getSafeModeStatus,
  isTenantWritable,
  lockTenantWrites,
  MAX_UNLOCK_MINUTES,
  unlockTenantWrites,
} from "@/lib/server/safe-mode";
import { isSafeModeBlocked } from "@/lib/server/verify-client";

beforeEach(() => __resetSafeModeForTests());

describe("server-side Safe Mode", () => {
  it("is read-only by default", () => {
    expect(getSafeModeStatus("t1").readOnly).toBe(true);
    expect(isTenantWritable("t1")).toBe(false);
  });

  it("blocks writes but not reads when locked", () => {
    expect(() => assertTenantWritable("t1", "GET")).not.toThrow();
    expect(() => assertTenantWritable("t1", undefined)).not.toThrow();
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(() => assertTenantWritable("t1", m)).toThrowError();
      try {
        assertTenantWritable("t1", m);
      } catch (e) {
        expect(e).toMatchObject({ status: 403, messageId: "SAFE_MODE_READ_ONLY" });
      }
    }
  });

  it("requires a reason to unlock", () => {
    expect(() => unlockTenantWrites("t1", "  ")).toThrow();
  });

  it("unlocks only the named tenant, for a bounded time", () => {
    const now = 1_000_000;
    const s = unlockTenantWrites("t1", "CHG-1", 999, now);
    expect(s.readOnly).toBe(false);
    expect(s.unlock?.remainingSeconds).toBe(MAX_UNLOCK_MINUTES * 60);
    expect(isTenantWritable("t1", now + 1000)).toBe(true);
    expect(isTenantWritable("t2", now + 1000)).toBe(false);
  });

  it("re-locks automatically after expiry", () => {
    const now = 1_000_000;
    unlockTenantWrites("t1", "CHG-1", 5, now);
    expect(isTenantWritable("t1", now + 5 * 60_000 - 1)).toBe(true);
    expect(isTenantWritable("t1", now + 5 * 60_000)).toBe(false);
  });

  it("can be re-armed manually", () => {
    unlockTenantWrites("t1", "CHG-1", 5);
    lockTenantWrites("t1");
    expect(isTenantWritable("t1")).toBe(false);
  });
});

describe("isSafeModeBlocked (route helper)", () => {
  it("never blocks demo mode", () => {
    expect(isSafeModeBlocked("t1", true)).toBe(false);
  });
  it("blocks live tenants by default and ignores client-supplied Request headers", () => {
    const forged = new Request("http://localhost/x", { headers: { "x-verify-safe-mode": "false" } });
    expect(isSafeModeBlocked(forged, false)).toBe(true);
    expect(isSafeModeBlocked("t1", false)).toBe(true);
    expect(isSafeModeBlocked(null, false)).toBe(true);
  });
  it("allows writes after a server unlock", () => {
    unlockTenantWrites("t1", "CHG-1");
    expect(isSafeModeBlocked("t1", false)).toBe(false);
  });
});

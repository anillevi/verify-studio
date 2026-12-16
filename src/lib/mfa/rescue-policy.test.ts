import { beforeEach, describe, expect, it } from "vitest";
import { assessFactorRemoval, checkCallerVerification, factorDeletePath } from "@/lib/mfa/rescue-policy";
import {
  __resetHelpdeskForTests,
  consumeConfirmation,
  issueConfirmation,
  listAudit,
  recordAudit,
} from "@/lib/server/helpdesk-audit";
import { loadSandboxScenario } from "@/lib/server/sandbox/state";
import { gradeDrill, publicDrill, VISHING_DRILLS } from "@/lib/server/vishing-drills";

describe("factorDeletePath (documented endpoints only)", () => {
  it("maps each type to IBM's documented DELETE path", () => {
    expect(factorDeletePath("totp", "a")).toBe("/v2.0/factors/totp/a");
    expect(factorDeletePath("fido2", "b/c")).toBe("/v2.0/factors/fido2/registrations/b%2Fc");
    expect(factorDeletePath("signature", "s")).toBe("/v1.0/authnmethods/signatures/s");
    expect(factorDeletePath("questions", "q")).toBe("/v2.0/factors/questions/q");
  });
  it("refuses to guess for unknown types (the old route defaulted to totp)", () => {
    expect(factorDeletePath("other", "x")).toBeNull();
    expect(factorDeletePath("voiceprint", "x")).toBeNull();
    expect(factorDeletePath("totp", "")).toBeNull();
  });
});

describe("checkCallerVerification", () => {
  it("needs a method, a ticket and the device confirmed", () => {
    expect(checkCallerVerification(undefined).map((p) => p.field)).toEqual(["method", "ticket", "deviceConfirmed"]);
    expect(checkCallerVerification({ method: "callback", ticket: "inc-1043", deviceConfirmed: true })).toEqual([]);
    expect(checkCallerVerification({ method: "callback", ticket: "asap", deviceConfirmed: true })[0].field).toBe("ticket");
    expect(checkCallerVerification({ method: "employee-id" as never, ticket: "INC-1", deviceConfirmed: true })[0].field).toBe("method");
  });
});

describe("assessFactorRemoval", () => {
  const f = (id: string, type: "totp" | "smsotp" | "fido2" | "emailotp") => ({ id, type });
  it("flags removing the last factor", () => {
    expect(assessFactorRemoval(f("a", "totp"), [f("a", "totp")]).level).toBe("high");
  });
  it("flags leaving only fallbacks, and removing a passkey", () => {
    expect(assessFactorRemoval(f("a", "totp"), [f("a", "totp"), f("b", "smsotp")]).reasons[0]).toContain("fallback");
    expect(assessFactorRemoval(f("a", "fido2"), [f("a", "fido2"), f("b", "totp")]).level).toBe("high");
  });
  it("is normal when a strong factor remains", () => {
    expect(assessFactorRemoval(f("a", "totp"), [f("a", "totp"), f("b", "fido2")]).level).toBe("normal");
  });
});

describe("two-step confirmation", () => {
  beforeEach(() => __resetHelpdeskForTests());
  const T = "tenant-1";
  it("is single-use and bound to the exact action", () => {
    const id = issueConfirmation(T, "delete_factor", "u1", "f1", "normal");
    expect(consumeConfirmation(id, T, "delete_factor", "u1", "f2", undefined).ok).toBe(false); // other factor
    const id2 = issueConfirmation(T, "delete_factor", "u1", "f1", "normal");
    expect(consumeConfirmation(id2, T, "delete_factor", "u1", "f1", undefined).ok).toBe(true);
    expect(consumeConfirmation(id2, T, "delete_factor", "u1", "f1", undefined).ok).toBe(false); // replay
    expect(consumeConfirmation(undefined, T, "delete_factor", "u1", "f1", undefined).ok).toBe(false);
  });
  it("expires after 2 minutes", () => {
    const now = Date.now();
    const id = issueConfirmation(T, "unlock_user", "u1", undefined, "normal", undefined, now);
    expect(consumeConfirmation(id, T, "unlock_user", "u1", undefined, undefined, now + 121_000).ok).toBe(false);
  });
  it("high-risk needs the username typed (case-insensitive) and allows a retry", () => {
    const id = issueConfirmation(T, "delete_factor", "u1", "f1", "high", "Pat@x.io");
    const wrong = consumeConfirmation(id, T, "delete_factor", "u1", "f1", "pat");
    expect(wrong).toMatchObject({ ok: false, messageId: "VS_CONFIRM_TYPED_NAME" });
    expect(consumeConfirmation(id, T, "delete_factor", "u1", "f1", " pat@X.io ").ok).toBe(true);
  });
});

describe("helpdesk audit log", () => {
  beforeEach(() => {
    __resetHelpdeskForTests();
    loadSandboxScenario("passkey-only-user");
  });
  it("keeps practice entries in the sandbox and live entries per tenant, newest first", () => {
    recordAudit({ tenantId: "__demo__", phase: "previewed", action: "unlock_user", userId: "u" });
    recordAudit({ tenantId: "live-a", phase: "refused", action: "unlock_user", userId: "u1" });
    recordAudit({ tenantId: "live-a", phase: "executed", action: "unlock_user", userId: "u2" });
    recordAudit({ tenantId: "live-b", phase: "executed", action: "unlock_user", userId: "u3" });
    expect(listAudit("__demo__")).toHaveLength(1);
    expect(listAudit("__demo__")[0].sandbox).toBe(true);
    expect(listAudit("live-a").map((e) => e.userId)).toEqual(["u2", "u1"]);
    loadSandboxScenario("passkey-only-user");
    expect(listAudit("__demo__")).toHaveLength(0); // resets with the scenario
  });
});

describe("vishing drills", () => {
  it("never sends the answer to the browser", () => {
    for (const d of VISHING_DRILLS) expect(Object.keys(publicDrill(d)).sort()).toEqual(["id", "options", "title", "transcript"]);
  });
  it("a wrong answer gets a hint, not the answer", () => {
    const wrong = gradeDrill("urgent-exec", "proceed")!;
    expect(wrong.correct).toBe(false);
    expect(JSON.stringify(wrong)).not.toContain("callback");
    expect(gradeDrill("urgent-exec", "callback")!.correct).toBe(true);
    expect(gradeDrill("nope", "proceed")).toBeNull();
  });
});

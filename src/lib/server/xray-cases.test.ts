import { beforeEach, describe, expect, it } from "vitest";
import { XRAY_CASES, buildXRayCaseToken, type XRayCaseId } from "@/lib/server/xray-cases";
import { inspectTokenOrSaml } from "@/lib/server/xray-inspector";
import { applyExpectationDiagnostics } from "@/lib/server/xray-expectations";
import { mintDemoOidcTokens } from "@/lib/server/demo-crypto";
import { loadSandboxScenario, getSandboxState } from "@/lib/server/sandbox/state";
import { runChecks } from "@/lib/server/learning/checks";

async function inspect(token: string, id: XRayCaseId) {
  const ctx = XRAY_CASES[id].context;
  const r = await inspectTokenOrSaml({ input: token, demoMode: true, expectedClientId: ctx.expectedClientId, requestedScopes: ctx.requestedScopes });
  return applyExpectationDiagnostics(r, { expectedNonce: ctx.expectedNonce, expectedClaims: ctx.expectedClaims });
}
const errorIds = (r: Awaited<ReturnType<typeof inspect>>) =>
  r.diagnostics.filter((d) => d.severity === "error" || d.severity === "warning").map((d) => d.id);

describe("Token X-Ray case files", () => {
  for (const id of Object.keys(XRAY_CASES) as XRayCaseId[]) {
    it(`${id}: the broken token triggers "${XRAY_CASES[id].expectedDiagnostic}"`, async () => {
      const r = await inspect(await buildXRayCaseToken(id), id);
      expect(errorIds(r)).toContain(XRAY_CASES[id].expectedDiagnostic);
    });
  }

  it("only the unknown-kid case fails signature verification", async () => {
    for (const id of Object.keys(XRAY_CASES) as XRayCaseId[]) {
      const r = await inspect(await buildXRayCaseToken(id), id);
      expect(r.signatureVerification?.status).toBe(id === "unknown-kid" ? "invalid" : "demo-verified");
    }
  });

  it("a healthy demo token raises none of the case diagnostics", async () => {
    const { idToken } = await mintDemoOidcTokens({ nonce: "n-7f3a9c2e41" });
    const r = applyExpectationDiagnostics(
      await inspectTokenOrSaml({ input: idToken!, demoMode: true }),
      { expectedNonce: "n-7f3a9c2e41", expectedClaims: ["email"] }
    );
    const ids = errorIds(r);
    for (const c of Object.values(XRAY_CASES)) expect(ids).not.toContain(c.expectedDiagnostic);
    expect(r.diagnostics.map((d) => d.id)).toContain("nonce-match");
  });

  it("every case has exactly one correct option, and it is listed", () => {
    for (const c of Object.values(XRAY_CASES)) expect(c.options.map((o) => o.id)).toContain(c.correct);
  });
});

describe("Token X-Ray lab checks", () => {
  beforeEach(() => loadSandboxScenario("token-debugging"));

  it("needs both an inspection and the right diagnosis", () => {
    expect(runChecks("lab-xray-clock-skew")!.passed).toBe(false);
    getSandboxState().xray.diagnoses["clock-skew"] = "lifetime";
    getSandboxState().xray.inspected.push("clock-skew");
    expect(runChecks("lab-xray-clock-skew")!.results.map((r) => r.passed)).toEqual([true, false]);
    getSandboxState().xray.diagnoses["clock-skew"] = "ntp";
    expect(runChecks("lab-xray-clock-skew")!.passed).toBe(true);
  });
});

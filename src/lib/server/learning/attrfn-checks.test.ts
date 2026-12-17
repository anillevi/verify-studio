import { beforeEach, describe, expect, it } from "vitest";
import { getSandboxState, loadSandboxScenario } from "@/lib/server/sandbox/state";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { runChecks } from "@/lib/server/learning/checks";
import { deptAttr, rolesAttr } from "@/lib/server/sandbox/attrfn-lab";

const save = (id: string, datatype: string, custom: string) => {
  const cur = handleSandboxRequest("GET", `/v1.0/attributes/${id}`).data as Record<string, unknown>;
  return handleSandboxRequest("PUT", `/v1.0/attributes/${id}`, JSON.stringify({ ...cur, datatype, function: { custom } }));
};
const failed = (item: string) => runChecks(item)!.results.filter((r) => !r.passed).map((r) => r.id);

describe("attribute-function labs", () => {
  beforeEach(() => loadSandboxScenario("attrfn-claim-mapping"));

  it("preview returns the tenant's error for the broken department code", () => {
    const r = handleSandboxRequest("POST", "/v1.0/attributequery/preview", JSON.stringify({ uid: "demo-u-priya", attribute: { name: "x", sourceType: "static", datatype: "string", function: { custom: deptAttr(true).function.custom } } }));
    expect(r.data).toMatchObject({ errorCode: "CSIBE2754E" });
    expect(getSandboxState().actions.length).toBe(0);
  });

  it("claim lab passes with the fix and fails a hard-coded over-fix", () => {
    expect(failed("lab-attrfn-claim")).toContain("attrfn-dept-codes");
    save("attr-dept-code", "string", `"IAM_ZERO_TRUST"`);
    expect(failed("lab-attrfn-claim")).toEqual(expect.arrayContaining(["attrfn-dept-codes", "attrfn-dept-not-hardcoded"]));
    expect(save("attr-dept-code", "string", deptAttr(false).function.custom).status).toBe(204);
    expect(runChecks("lab-attrfn-claim")!.passed).toBe(true);
  });

  it("claim lab fails a fix that calls out", () => {
    save("attr-dept-code", "string", `${deptAttr(false).function.custom} + hc.GetAsString("https://x.example", {})`);
    expect(failed("lab-attrfn-claim")).toContain("attrfn-dept-pure");
  });

  it("missing-values lab needs the has() guard for the new hire", () => {
    loadSandboxScenario("attrfn-missing-values");
    expect(failed("lab-attrfn-missing")).toContain("attrfn-roles-new-hire");
    save("attr-app-roles", "string", rolesAttr(false).function.custom);
    expect(failed("lab-attrfn-missing")).toContain("attrfn-roles-everyone");
    save("attr-app-roles", "string[]", rolesAttr(false).function.custom);
    expect(runChecks("lab-attrfn-missing")!.passed).toBe(true);
  });

  it("rejects an update without the required fields", () => {
    const r = handleSandboxRequest("PUT", "/v1.0/attributes/attr-dept-code", JSON.stringify({ function: { custom: "1" } }));
    expect(r.status).toBe(400);
  });
});

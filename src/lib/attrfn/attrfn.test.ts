import { describe, expect, it } from "vitest";
import fixture from "./__fixtures__/live-preview.json";
import { runAttributeFunction, type AttrDatatype } from "./run";
import { EXERCISES, RECIPES } from "./recipes";
import { runCases } from "./grade";
import { gateLivePreview, previewBody } from "@/lib/server/attrfn-preview";

interface LiveCase {
  expr: string;
  datatype: AttrDatatype;
  value?: unknown;
  errorCode?: string;
  detail?: string;
  currentValue?: string;
}

/** Known differences from the live tenant (documented in run.ts / README). */
const KNOWN = new Set(["user.getManager()"]);

describe("attribute functions: conformance with a live tenant's preview", () => {
  const cases = (fixture.cases as LiveCase[]).filter((c) => !KNOWN.has(c.expr));
  const now = Date.parse("2026-12-17T12:00:00Z");
  const fails: string[] = [];
  for (const c of cases) {
    const r = runAttributeFunction({ expression: c.expr, datatype: c.datatype, user: fixture.user, idsuser: fixture.idsuser, currentValue: c.currentValue, now });
    if (/now|currentTime|genUUID|timestamp\(\)|uuid/i.test(c.expr)) continue;
    const pass = c.errorCode ? !r.ok && r.errorCode === c.errorCode : r.ok && JSON.stringify(r.value) === JSON.stringify(c.value);
    if (!pass) fails.push(`${c.expr} → ${r.ok ? JSON.stringify(r.value) : r.errorCode} (want ${c.errorCode ?? JSON.stringify(c.value)})`);
  }
  it("matches the tenant on every recorded case", () => {
    expect(fails).toEqual([]);
  });
  it("covers errors as well as values", () => {
    expect(cases.filter((c) => c.errorCode).length).toBeGreaterThan(25);
  });
});

describe("attribute functions: tenant-style errors", () => {
  it("shows the caret line for check errors", () => {
    const r = runAttributeFunction({ expression: `"a".replace("a", "b")`, datatype: "string" });
    expect(r.errorCode).toBe("CSIBE2754E");
    expect(r.message).toMatch(/undeclared reference to 'replace'/);
    expect(r.message).toMatch(/\n \| .*\^/);
  });
  it("stores numbers in a string attribute as Java doubles", () => {
    const r = runAttributeFunction({ expression: "[1,2].size()", datatype: "string" });
    expect(r).toMatchObject({ ok: true, value: "2.0", coerced: true });
  });
});

describe("recipes and exercises", () => {
  for (const r of RECIPES) {
    it(`recipe ${r.id} passes its cases`, () => {
      expect(runCases(r.expression, r.datatype, r.cases).map((c) => [c.user, c.passed, c.got])).toEqual(r.cases.map((c) => [c.user, true, expect.anything()]));
    });
  }
  for (const e of EXERCISES) {
    it(`exercise ${e.id}: solution passes, starter doesn't`, () => {
      expect(runCases(e.solution, e.datatype, e.cases).every((c) => c.passed)).toBe(true);
      expect(runCases(e.starter, e.datatype, e.cases).every((c) => c.passed)).toBe(false);
    });
  }
});

describe("live preview gate", () => {
  it("allows pure expressions", () => {
    expect(gateLivePreview(`user.name.givenName.toUpper() + string(size(user.emails))`).ok).toBe(true);
  });
  it.each([
    [`hc.GetAsJson("https://example.com")`, "network"],
    [`updateUser(user.id, {"active": false})`, "write"],
    [`user.getManager()`, "read"],
    [`foo(1)`, "not in IBM"],
  ])("refuses %s", (expr, why) => {
    const g = gateLivePreview(expr);
    expect(g.ok).toBe(false);
    expect(g.refused?.join(" ")).toContain(why);
  });
  it("refuses expressions that don't parse (fail closed)", () => {
    expect(gateLivePreview("user.name +").messageId).toBe("VS_ATTRFN_UNPARSED");
  });
  it("builds the documented PreviewInputBean", () => {
    const b = previewBody({ expression: "1", datatype: "nope", uid: "u1" });
    expect(b).toEqual({ uid: "u1", attribute: { name: "verify_studio_preview", sourceType: "static", datatype: "string", value: "", function: { custom: "1" } } });
  });
});

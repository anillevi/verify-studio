/** Test-case runner: runs an expression against sample users and grades each case. */
import { runAttributeFunction, type AttrDatatype, type RunResult } from "./run";
import { SAMPLE_USERS, type TestCase } from "./recipes";

export interface CaseResult {
  user: string;
  passed: boolean;
  expected: string;
  got: string;
  result: RunResult;
}

const show = (r: RunResult) => (r.ok ? JSON.stringify(r.value) : `error ${r.errorCode ?? r.phase}`);

export function runCases(expression: string, datatype: AttrDatatype, cases: TestCase[]): CaseResult[] {
  return cases.map((c) => {
    const result = runAttributeFunction({ expression, datatype, user: SAMPLE_USERS[c.user] });
    const expected = "value" in c.expect ? JSON.stringify(c.expect.value) : `error ${c.expect.errorCode}`;
    const passed =
      "value" in c.expect
        ? result.ok && JSON.stringify(result.value) === JSON.stringify(c.expect.value)
        : !result.ok && result.errorCode === c.expect.errorCode;
    return { user: c.user, passed, expected, got: show(result), result };
  });
}

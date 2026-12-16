/**
 * Auto-checks for the Directory filter lab. Each task passes when the learner
 * ran a /v2.0/Users filter on the practice tenant that returns exactly the
 * right users: we re-run their filter against the directory and compare sets,
 * so any correct filter passes, not just one spelling.
 */
import type { SandboxState } from "@/lib/server/sandbox/state";
import { userToScim } from "@/lib/server/sandbox/fake-verify-api";
import { matchesScimFilter, parseScimFilter } from "@/lib/directory/scim-filter";

type Check = (s: SandboxState) => { passed: boolean; detail: string };

/** Filters the learner ran on GET /v2.0/Users, newest first. */
function filtersRun(s: SandboxState): string[] {
  return s.reads
    .filter((r) => /^\/v2\.0\/Users\/?$/.test(r.path) && r.query)
    .map((r) => new URLSearchParams(r.query).get("filter") ?? "")
    .filter(Boolean)
    .reverse();
}

function resultIds(s: SandboxState, filter: string): string[] | null {
  const parsed = parseScimFilter(filter);
  if (!parsed.ok || !parsed.ast) return null;
  return s.directory.users
    .filter((u) => matchesScimFilter({ ...userToScim(u), memberOf: u.groups.map((g) => g.id) } as Record<string, unknown>, parsed.ast!))
    .map((u) => u.id)
    .sort();
}

function taskCheck(expected: (s: SandboxState) => string[], description: string, extra?: (filter: string) => string | null): Check {
  return (s) => {
    const want = expected(s).sort();
    const tried = filtersRun(s);
    for (const f of tried) {
      const got = resultIds(s, f);
      if (got && got.length === want.length && got.every((id, i) => id === want[i])) {
        const problem = extra?.(f) ?? null;
        if (!problem) return { passed: true, detail: `Your filter: ${f}` };
      }
    }
    if (tried.length === 0) return { passed: false, detail: `Run a filter in the Filter tutor that finds ${description}.` };
    return { passed: false, detail: `None of your filters returned exactly ${description}. Last one: ${tried[0]}` };
  };
}

const usesOnlyDocumented = (f: string) => {
  const p = parseScimFilter(f);
  return p.issues.some((i) => i.message.includes("standard SCIM")) ? "Use only the operators Verify documents (eq, sw, ew, ge, le)." : null;
};

export const DIRECTORY_LAB_CHECKS: Record<string, Check> = {
  "dir-external-emails": taskCheck(
    (s) => s.directory.users.filter((u) => !(u.email ?? "").toLowerCase().endsWith("@acme-corp.com")).map((u) => u.id),
    "the users whose email is not an @acme-corp.com address"
  ),
  "dir-sales-active": taskCheck(
    (s) => s.directory.users.filter((u) => u.active && (u.department ?? "").toLowerCase().startsWith("enterprise sales")).map((u) => u.id),
    "the active users in the Enterprise Sales department",
    usesOnlyDocumented
  ),
  "dir-admins-group": taskCheck(
    (s) => s.directory.users.filter((u) => u.groups.some((g) => g.displayName === "Verify-Admins")).map((u) => u.id),
    "the members of the Verify-Admins group"
  ),
};

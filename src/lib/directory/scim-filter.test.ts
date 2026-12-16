import { describe, expect, it } from "vitest";
import {
  buildScimFilter,
  formatScimFilter,
  matchesScimFilter,
  normalizeScimPage,
  parseScimFilter,
  scimAttributeValues,
} from "@/lib/directory/scim-filter";

const user = {
  userName: "Marcus.Chen",
  name: { givenName: "Marcus", familyName: "Chen" },
  emails: [{ value: "marcus.chen@acme-corp.com", type: "work" }, { value: "mc@home.example" }],
  active: true,
  "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User": { department: "Sales" },
};

describe("parseScimFilter", () => {
  it("parses IBM's documented examples", () => {
    for (const f of [
      'userName eq "bob"',
      'name.familyName eq "Marley"',
      'urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department eq "2A"',
      'emails ew "@example.com" and (phoneNumbers.mobile eq "15551212" or phoneNumbers.mobile eq "1(555)1212")',
      'userName sw "patel" and memberOf eq "g-123"',
    ]) {
      const r = parseScimFilter(f);
      expect(r.issues, f).toEqual([]);
      expect(r.ok).toBe(true);
    }
  });

  it("explains common mistakes", () => {
    expect(parseScimFilter('userName = "bob"').issues[0].message).toMatch(/expected an operator/);
    expect(parseScimFilter("userName eq bob").issues[0].message).toMatch(/double quotes/);
    expect(parseScimFilter('userName eq "bob').issues[0].message).toMatch(/Unclosed quote/);
    expect(parseScimFilter('userName eq "a" userName eq "b"').issues[0].message).toMatch(/'and' or 'or'/);
    expect(parseScimFilter('(userName eq "a"').issues[0].message).toMatch(/Missing '\)'/);
    expect(parseScimFilter("").ok).toBe(false);
  });

  it("notes, but doesn't fail, operators Verify doesn't document", () => {
    const r = parseScimFilter('userName co "chen"');
    expect(r.ok).toBe(true);
    expect(r.issues[0]).toMatchObject({ severity: "info" });
  });

  it("rejects unquoted values, as live Verify does (CSIAI0058E)", () => {
    const r = parseScimFilter("active eq true");
    expect(r.ok).toBe(false);
    expect(r.issues[0].message).toContain('active eq "true"');
  });

  it("enforces Verify's 4096-character limit", () => {
    expect(parseScimFilter(`userName eq "${"x".repeat(4100)}"`).ok).toBe(false);
  });

  it("'and' binds tighter than 'or' and round-trips", () => {
    const ast = parseScimFilter('userName eq "a" or userName eq "b" and active eq "true"').ast!;
    expect(ast).toMatchObject({ type: "logical", op: "or" });
    expect(formatScimFilter(parseScimFilter('a eq "1" and (b eq "2" or c eq "3")').ast!)).toBe('a eq "1" and (b eq "2" or c eq "3")');
  });
});

describe("matchesScimFilter", () => {
  const m = (f: string) => matchesScimFilter(user, parseScimFilter(f).ast!);
  it("matches case-insensitively, across multi-valued and extension attributes", () => {
    expect(m('userName eq "marcus.chen"')).toBe(true);
    expect(m('emails ew "@acme-corp.com"')).toBe(true);
    expect(m('emails.value sw "mc@"')).toBe(true);
    expect(m('urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department eq "sales"')).toBe(true);
    expect(m('name.familyName eq "Patel"')).toBe(false);
    expect(m('active eq "true" and title pr')).toBe(false);
    expect(m('active eq "true"')).toBe(true);
    expect(m('not (name.givenName eq "Priya")')).toBe(true);
  });
  it("reads values", () => {
    expect(scimAttributeValues(user, "emails")).toHaveLength(2);
  });
});

describe("builder and paging", () => {
  it("escapes quotes and skips empty rows", () => {
    expect(
      buildScimFilter([
        { attr: "userName", op: "eq", value: 'o"neil' },
        { attr: "title", op: "eq", value: "" },
        { attr: "title", op: "pr", value: "" },
      ])
    ).toBe('userName eq "o\\"neil" and title pr');
    expect(buildScimFilter([{ attr: "active", op: "eq", value: "true" }])).toBe('active eq "true"');
  });
  it("normalises startIndex and count as the docs say", () => {
    expect(normalizeScimPage(0, -5)).toEqual({ startIndex: 1, count: 0 });
    expect(normalizeScimPage("26", "25")).toEqual({ startIndex: 26, count: 25 });
    expect(normalizeScimPage(undefined, undefined)).toEqual({ startIndex: 1, count: 25 });
    expect(normalizeScimPage(null, "")).toEqual({ startIndex: 1, count: 25 });
    expect(normalizeScimPage(1, 5000).count).toBe(100);
  });
});

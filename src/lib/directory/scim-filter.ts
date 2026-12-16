/**
 * SCIM filter parsing and building for IBM Verify's /v2.0/Users and /v2.0/Groups.
 *
 * Grammar (RFC 7644 §3.4.2.2, the subset used here):
 *   expr   := term ( ("and" | "or") term )*        // "and" binds tighter than "or"
 *   term   := "not"? "(" expr ")" | attrPath op value | attrPath "pr"
 *   value  := "string" | number | true | false | null
 *
 * Verify's docs (getusers, 2026-12-17) list these operators: eq, sw, ew, ge, le.
 * Anything else is parsed (it's valid SCIM), but flagged "undocumented" so the
 * tutor can say so. Filters may be at most 4096 characters.
 *
 * Observed on a live tenant (2026-12-17): Verify rejects non-string compare
 * values (`active eq true` → CSIAI0058E "Compare value in filter expression is
 * not a string"); `active eq "true"` works. So unquoted values are an error here.
 */

export const DOCUMENTED_OPERATORS = ["eq", "sw", "ew", "ge", "le"] as const;
export const SCIM_OPERATORS = ["eq", "ne", "co", "sw", "ew", "gt", "ge", "lt", "le", "pr"] as const;
export type ScimOperator = (typeof SCIM_OPERATORS)[number];
export const MAX_FILTER_LENGTH = 4096;

export type ScimValue = string | number | boolean | null;

export type ScimFilterNode =
  | { type: "compare"; attr: string; op: ScimOperator; value?: ScimValue }
  | { type: "logical"; op: "and" | "or"; left: ScimFilterNode; right: ScimFilterNode }
  | { type: "not"; expr: ScimFilterNode };

export interface ScimFilterIssue {
  severity: "error" | "warning" | "info";
  message: string;
}

export interface ParsedScimFilter {
  ok: boolean;
  ast?: ScimFilterNode;
  issues: ScimFilterIssue[];
}

type Tok = { kind: "word" | "string" | "lparen" | "rparen"; text: string; pos: number };

function tokenize(input: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i];
    if (/\s/.test(c)) {
      i++;
    } else if (c === "(" || c === ")") {
      out.push({ kind: c === "(" ? "lparen" : "rparen", text: c, pos: i });
      i++;
    } else if (c === '"') {
      let j = i + 1;
      let s = "";
      while (j < input.length && input[j] !== '"') {
        if (input[j] === "\\" && j + 1 < input.length) {
          s += input[j + 1];
          j += 2;
        } else s += input[j++];
      }
      if (j >= input.length) throw new SyntaxError(`Unclosed quote starting at position ${i + 1}.`);
      out.push({ kind: "string", text: s, pos: i });
      i = j + 1;
    } else {
      let j = i;
      while (j < input.length && !/[\s()"]/.test(input[j])) j++;
      out.push({ kind: "word", text: input.slice(i, j), pos: i });
      i = j;
    }
  }
  return out;
}

class Parser {
  private i = 0;
  constructor(private toks: Tok[]) {}
  private peek() {
    return this.toks[this.i];
  }
  private next() {
    return this.toks[this.i++];
  }
  private isWord(w: string) {
    const t = this.peek();
    return t?.kind === "word" && t.text.toLowerCase() === w;
  }
  done() {
    return this.i >= this.toks.length;
  }
  parseOr(): ScimFilterNode {
    let left = this.parseAnd();
    while (this.isWord("or")) {
      this.next();
      left = { type: "logical", op: "or", left, right: this.parseAnd() };
    }
    return left;
  }
  private parseAnd(): ScimFilterNode {
    let left = this.parseTerm();
    while (this.isWord("and")) {
      this.next();
      left = { type: "logical", op: "and", left, right: this.parseTerm() };
    }
    return left;
  }
  private parseTerm(): ScimFilterNode {
    if (this.isWord("not")) {
      this.next();
      const t = this.next();
      if (t?.kind !== "lparen") throw new SyntaxError("'not' must be followed by '('.");
      const expr = this.parseOr();
      if (this.next()?.kind !== "rparen") throw new SyntaxError("Missing ')'.");
      return { type: "not", expr };
    }
    const t = this.next();
    if (!t) throw new SyntaxError("The filter ends too early: expected an attribute.");
    if (t.kind === "lparen") {
      const expr = this.parseOr();
      if (this.next()?.kind !== "rparen") throw new SyntaxError("Missing ')'.");
      return expr;
    }
    if (t.kind !== "word") throw new SyntaxError(`Expected an attribute name at position ${t.pos + 1}.`);
    const opTok = this.next();
    const op = opTok?.text.toLowerCase() as ScimOperator | undefined;
    if (!opTok || opTok.kind !== "word" || !op || !SCIM_OPERATORS.includes(op)) {
      throw new SyntaxError(
        `After "${t.text}" expected an operator (${SCIM_OPERATORS.join(", ")})${opTok ? `, got "${opTok.text}"` : ""}.`
      );
    }
    if (op === "pr") return { type: "compare", attr: t.text, op };
    const v = this.next();
    if (!v) throw new SyntaxError(`"${t.text} ${op}" needs a value.`);
    if (v.kind === "string") return { type: "compare", attr: t.text, op, value: v.text };
    if (v.kind === "word") {
      const w = v.text.toLowerCase();
      if (w === "true" || w === "false") return { type: "compare", attr: t.text, op, value: w === "true" };
      if (w === "null") return { type: "compare", attr: t.text, op, value: null };
      if (/^-?\d+(\.\d+)?$/.test(v.text)) return { type: "compare", attr: t.text, op, value: Number(v.text) };
      throw new SyntaxError(`Text values must be in double quotes: ${t.text} ${op} "${v.text}".`);
    }
    throw new SyntaxError(`"${t.text} ${op}" needs a value.`);
  }
}

function walk(n: ScimFilterNode, f: (c: Extract<ScimFilterNode, { type: "compare" }>) => void) {
  if (n.type === "compare") f(n);
  else if (n.type === "not") walk(n.expr, f);
  else {
    walk(n.left, f);
    walk(n.right, f);
  }
}

export function parseScimFilter(input: string): ParsedScimFilter {
  const issues: ScimFilterIssue[] = [];
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, issues: [{ severity: "error", message: "The filter is empty." }] };
  if (trimmed.length > MAX_FILTER_LENGTH) {
    issues.push({ severity: "error", message: `Verify accepts filters up to ${MAX_FILTER_LENGTH} characters.` });
  }
  let ast: ScimFilterNode;
  try {
    const p = new Parser(tokenize(trimmed));
    ast = p.parseOr();
    if (!p.done()) throw new SyntaxError("Unexpected text after the end of the filter. Join conditions with 'and' or 'or'.");
  } catch (err) {
    return { ok: false, issues: [...issues, { severity: "error", message: (err as Error).message }] };
  }
  const unquoted = new Set<string>();
  walk(ast, (c) => {
    if (c.op !== "pr" && typeof c.value !== "string") unquoted.add(`${c.attr} ${c.op} ${String(c.value)}`);
  });
  for (const u of unquoted) {
    const [attr, op, v] = u.split(" ");
    issues.push({
      severity: "error",
      message: `Verify compares strings only: write ${attr} ${op} "${v}" (Verify rejects ${u} with CSIAI0058E).`,
    });
  }
  const undocumented = new Set<string>();
  walk(ast, (c) => {
    if (!(DOCUMENTED_OPERATORS as readonly string[]).includes(c.op)) undocumented.add(c.op);
  });
  for (const op of undocumented) {
    issues.push({
      severity: "info",
      message: `'${op}' is standard SCIM (RFC 7644), but Verify's /v2.0/Users docs list only ${DOCUMENTED_OPERATORS.join(", ")}. Try it on your tenant before relying on it in scripts.`,
    });
  }
  return { ok: !issues.some((i) => i.severity === "error"), ast, issues };
}

/** Quote and escape a value for a SCIM filter. */
export function scimLiteral(v: ScimValue): string {
  if (typeof v === "string") return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return String(v);
}

export function formatScimFilter(n: ScimFilterNode, parentOp?: "and" | "or"): string {
  if (n.type === "compare") return n.op === "pr" ? `${n.attr} pr` : `${n.attr} ${n.op} ${scimLiteral(n.value ?? null)}`;
  if (n.type === "not") return `not (${formatScimFilter(n.expr)})`;
  const s = `${formatScimFilter(n.left, n.op)} ${n.op} ${formatScimFilter(n.right, n.op)}`;
  return parentOp === "and" && n.op === "or" ? `(${s})` : s;
}

export interface ScimCondition {
  attr: string;
  op: ScimOperator;
  value: string;
}

/** Build a filter from tutor rows joined by one logical operator. */
export function buildScimFilter(conditions: ScimCondition[], join: "and" | "or" = "and"): string {
  const parts = conditions
    .filter((c) => c.attr && (c.op === "pr" || c.value !== ""))
    .map((c) => (c.op === "pr" ? `${c.attr} pr` : `${c.attr} ${c.op} ${scimLiteral(c.value)}`));
  return parts.join(` ${join} `);
}

/**
 * Get an attribute's values from a SCIM resource. Multi-valued attributes are
 * flattened, so "emails.value" (or just "emails") returns every address.
 * A schema URN prefix ("urn:...:User:department") selects the extension object.
 */
export function scimAttributeValues(resource: Record<string, unknown>, attr: string): unknown[] {
  let root: unknown = resource;
  let path = attr;
  if (attr.startsWith("urn:")) {
    const cut = attr.lastIndexOf(":");
    root = resource[attr.slice(0, cut)];
    path = attr.slice(cut + 1);
  }
  const flat = (vs: unknown[]) => vs.flatMap((v) => (Array.isArray(v) ? v : [v]));
  let current = flat([root]);
  for (const key of path.split(".")) {
    current = flat(
      current.map((c) => {
        if (!c || typeof c !== "object") return undefined;
        const obj = c as Record<string, unknown>;
        const hit = Object.keys(obj).find((k) => k.toLowerCase() === key.toLowerCase());
        return hit === undefined ? undefined : obj[hit];
      })
    ).filter((v) => v !== undefined);
  }
  // A complex multi-valued attribute without a sub-attribute compares on its "value".
  return current.map((v) => (v && typeof v === "object" && "value" in v ? (v as { value: unknown }).value : v));
}

function compareOne(actual: unknown, op: ScimOperator, expected: ScimValue | undefined): boolean {
  if (op === "pr") return actual !== undefined && actual !== null && actual !== "";
  // Verify compares as strings, so active eq "true" matches the boolean true.
  if ((typeof actual === "boolean" || typeof actual === "number") && typeof expected === "string") actual = String(actual);
  if (typeof actual === "string" && typeof expected === "string") {
    const a = actual.toLowerCase();
    const e = expected.toLowerCase();
    switch (op) {
      case "eq": return a === e;
      case "ne": return a !== e;
      case "co": return a.includes(e);
      case "sw": return a.startsWith(e);
      case "ew": return a.endsWith(e);
      case "gt": return a > e;
      case "ge": return a >= e;
      case "lt": return a < e;
      case "le": return a <= e;
    }
  }
  if (op === "eq") return actual === expected;
  if (op === "ne") return actual !== expected;
  if (typeof actual === "number" && typeof expected === "number") {
    if (op === "gt") return actual > expected;
    if (op === "ge") return actual >= expected;
    if (op === "lt") return actual < expected;
    if (op === "le") return actual <= expected;
  }
  return false;
}

/** Evaluate a parsed filter against a SCIM resource (string comparisons are case-insensitive, as for caseExact=false). */
export function matchesScimFilter(resource: Record<string, unknown>, n: ScimFilterNode): boolean {
  if (n.type === "not") return !matchesScimFilter(resource, n.expr);
  if (n.type === "logical") {
    return n.op === "and"
      ? matchesScimFilter(resource, n.left) && matchesScimFilter(resource, n.right)
      : matchesScimFilter(resource, n.left) || matchesScimFilter(resource, n.right);
  }
  const values = scimAttributeValues(resource, n.attr);
  if (n.op === "pr") return values.some((v) => compareOne(v, "pr", undefined));
  if (n.op === "ne") return values.length === 0 || values.every((v) => compareOne(v, "ne", n.value));
  return values.some((v) => compareOne(v, n.op, n.value));
}

export interface ScimPage {
  startIndex: number;
  count: number;
}

/** Normalise paging the way Verify's docs describe: startIndex < 1 → 1, count < 0 → 0. */
export function normalizeScimPage(startIndex: unknown, count: unknown, defaultCount = 25, maxCount = 100): ScimPage {
  const absent = (v: unknown) => v === null || v === undefined || v === "";
  const s = absent(startIndex) ? 1 : Math.floor(Number(startIndex));
  const c = absent(count) ? defaultCount : Math.floor(Number(count));
  return {
    startIndex: Number.isFinite(s) && s >= 1 ? s : 1,
    count: Number.isFinite(c) ? Math.min(Math.max(c, 0), maxCount) : defaultCount,
  };
}

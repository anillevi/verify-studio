/**
 * Run an attribute function the way the tenant's preview does, and report the
 * value the attribute would get. The tenant runs the expression, then stores the
 * result as the attribute's datatype; that second step is where several
 * surprises come from (observed on a live tenant, 2026-12-17):
 *  - a number in a string attribute is Java text: "hello".size() gives "5.0";
 *  - a list in a string attribute keeps only its first item;
 *  - a map in a string attribute is Java text: {type=work, value=...};
 *  - no value (null, or getValues of a missing key) is CSIBE2742E;
 *  - a string that isn't a number in an integer attribute is CSIBE2760E;
 *  - numbers inside an integer[] value become null.
 */
import { lookup, memberNamed, type Effect } from "./catalog";
import { check } from "./check";
import { Evaluator } from "./eval";
import { callsIn, caret, Parser, type Node } from "./parse";
import type { Env } from "./builtins";
import {
  CelError, CelTimestamp, celRepr, fromJson, isList, isMap, javaString, OfflineCallError, typeOf, type CelValue,
} from "./values";

export type AttrDatatype = "string" | "boolean" | "integer" | "string[]" | "integer[]";
export const DATATYPES: AttrDatatype[] = ["string", "string[]", "integer", "integer[]", "boolean"];

export const ERR = {
  run: "CSIBE2754E",
  convert: "CSIBE2760E",
  noValue: "CSIBE2742E",
} as const;
export const ERR_TEXT: Record<string, string> = {
  [ERR.run]: "Unable to run the specified attribute function on the attribute value obtained.",
  [ERR.convert]: "Unable to convert the attribute value to the attribute data type.",
  [ERR.noValue]: "No value was found for the attribute.",
};

export interface RunInput {
  expression: string;
  datatype?: AttrDatatype;
  /** Cloud Directory user (SCIM JSON). */
  user?: unknown;
  /** Identity source credential: map of string to string[]. */
  idsuser?: unknown;
  requestContext?: unknown;
  /** The attribute's value before the function ran (ctx.currentValue). Empty means not set. */
  currentValue?: string;
  /** Responses for calls that need the tenant, keyed "hc.GetAsJson", "user.getManager"... */
  mocks?: Record<string, unknown>;
  /** Fixed "now" for tests. */
  now?: number;
}

export interface RunResult {
  ok: boolean;
  datatype: AttrDatatype;
  /** The value the attribute gets (JSON). */
  value?: unknown;
  /** The expression's own value before it was stored, written as CEL (5 vs "5.0"). */
  raw?: string;
  rawType?: string;
  errorCode?: (typeof ERR)[keyof typeof ERR];
  phase?: "syntax" | "check" | "runtime" | "convert" | "no-value" | "needs-tenant";
  /** What went wrong, in the tenant's words where we know them. */
  detail?: string;
  /** Offset of the problem in the expression. */
  at?: number;
  /** The tenant-style message, with the caret line for syntax and check errors. */
  message?: string;
  needsTenant?: string;
  /** Lines from debug(). */
  logs: string[];
  /** Calls that needed the tenant (mocked or not). */
  calls: string[];
  /** True when the stored value differs from what the expression produced (5 became "5.0"). */
  coerced?: boolean;
}

/** Stores a value as the attribute's datatype, as the tenant does. Returns an error code when it can't. */
export function storeAs(v: CelValue, dt: AttrDatatype): { value?: unknown; error?: (typeof ERR)[keyof typeof ERR] } {
  if (v === null) return { error: ERR.noValue };
  const one = (x: CelValue): { value?: unknown; error?: (typeof ERR)[keyof typeof ERR] } => {
    if (x === null) return { error: ERR.noValue };
    switch (dt) {
      case "string":
      case "string[]":
        return { value: javaString(x) };
      case "integer":
      case "integer[]":
        if (typeof x === "string") return /^[+-]?\d+$/.test(x) ? { value: Number(x) } : { error: ERR.convert };
        if (typeof x === "bigint") return { value: Number(x) };
        // Observed: a double or a bool passes through unchanged (2.7 stays 2.7).
        return typeof x === "number" || typeof x === "boolean" ? { value: x } : { value: javaString(x) };
      case "boolean":
        // Observed: Java Boolean.parseBoolean for strings ("yes" is false); numbers pass through.
        if (typeof x === "string") return { value: x.toLowerCase() === "true" };
        if (typeof x === "bigint") return { value: Number(x) };
        return typeof x === "boolean" || typeof x === "number" ? { value: x } : { value: javaString(x) };
    }
  };
  if (dt.endsWith("[]")) {
    const items = isList(v) ? v : [v];
    const out: unknown[] = [];
    for (const x of items) {
      // Observed: numbers inside an integer[] value are stored as null ([1,2,3].map(x, x * 2) gave [null, null, null]).
      if (dt === "integer[]" && (typeof x === "number" || typeof x === "bigint")) { out.push(null); continue; }
      const r = one(x);
      if (r.error) return r;
      out.push(r.value);
    }
    return { value: out };
  }
  if (isList(v)) return v.length ? one(v[0]) : { error: ERR.noValue };
  return one(v);
}

function contextMap(currentValue: string | undefined): CelValue {
  const m = new Map<string, CelValue>();
  if (currentValue !== undefined && currentValue !== "") m.set("currentValue", currentValue);
  return m;
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function parseExpression(src: string): { ast?: Node; error?: CelError } {
  try {
    return { ast: Parser.parse(src) };
  } catch (e) {
    if (e instanceof CelError) return { error: e };
    throw e;
  }
}

export function runAttributeFunction(input: RunInput): RunResult {
  const datatype = input.datatype ?? "string";
  const src = input.expression;
  const base = { datatype, logs: [] as string[], calls: [] as string[] };
  const located = (phase: "syntax" | "check", detail: string, at: number): RunResult => {
    const c = caret(src, at);
    return {
      ...base, ok: false, phase, errorCode: ERR.run, detail, at,
      message: `${ERR_TEXT[ERR.run]}\n\nERROR: <input>:1:${c.col}: ${detail}\n | ${src}\n | ${c.line}`,
    };
  };
  const parsed = parseExpression(src);
  if (!parsed.ast) return located("syntax", parsed.error?.message ?? "Syntax error", parsed.error?.offset ?? 0);
  const issues = check(parsed.ast);
  if (issues.length) return located("check", issues[0].message, issues[0].at);

  const env: Env = { mocks: input.mocks ?? {}, logs: base.logs, store: new Map(), calls: base.calls };
  const vars = new Map<string, CelValue>([
    ["user", fromJson(input.user ?? {})],
    ["idsuser", fromJson(input.idsuser ?? {})],
    ["requestContext", fromJson(input.requestContext ?? {})],
    ["ctx", contextMap(input.currentValue)],
    ["now", new CelTimestamp(input.now ?? Date.now())],
  ]);
  let v: CelValue;
  try {
    v = new Evaluator(vars, env).run(parsed.ast);
  } catch (e) {
    if (e instanceof OfflineCallError) return { ...base, ok: false, phase: "needs-tenant", needsTenant: e.fn, detail: e.message };
    const detail = e instanceof Error ? e.message : String(e);
    return { ...base, ok: false, phase: "runtime", errorCode: ERR.run, detail, message: `${ERR_TEXT[ERR.run]}\n\n${detail}` };
  }
  const raw = celRepr(v);
  const rawType = typeOf(v);
  const stored = storeAs(v, datatype);
  if (stored.error) {
    return {
      ...base, ok: false, raw, rawType, errorCode: stored.error, phase: stored.error === ERR.noValue ? "no-value" : "convert",
      detail: ERR_TEXT[stored.error], message: ERR_TEXT[stored.error],
    };
  }
  const plain = isMap(v) || isList(v) ? undefined : typeof v === "bigint" ? Number(v) : v;
  return { ...base, ok: true, value: stored.value, raw, rawType, coerced: plain === undefined ? undefined : !sameJson(plain, stored.value) };
}

export interface CallInfo {
  name: string;
  at: number;
  effect: Effect | "unknown";
}

/** Every call in an expression, with its effect from the catalogue. */
export function callEffects(ast: Node): CallInfo[] {
  return callsIn(ast).map(({ name, at }) => {
    const [ns0, fn] = name.includes(".") && !name.startsWith(".") ? name.split(".") : ["", name.replace(/^\./, "")];
    // user.getManager() is a member call on a variable, not a namespace.
    const onVar = ["user", "idsuser", "requestContext", "ctx"].includes(ns0);
    const ns = onVar ? "" : ns0;
    const docs = ns ? lookup(fn, ns) : memberNamed(fn);
    const macro = ["all", "exists", "exists_one", "map", "filter", "has"].includes(fn);
    // Member calls on values (.Post on hc.Opts(...)) take the strongest effect any function of that name has.
    const nsDocs = !ns && name.startsWith(".") ? ["hc", "session", "cache"].flatMap((n) => lookup(fn, n)) : [];
    const all = [...docs, ...nsDocs];
    const rank: (Effect | "unknown")[] = ["pure", "read", "network", "state", "secret", "sign", "write"];
    const effect = macro ? "pure" : all.length ? all.map((d) => d.effect).sort((a, b) => rank.indexOf(b) - rank.indexOf(a))[0] : "unknown";
    return { name: onVar ? `.${fn}` : name, at, effect };
  });
}

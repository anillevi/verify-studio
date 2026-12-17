/**
 * Tree-walking evaluator for IBM Verify attribute functions. Follows CEL's
 * runtime rules where they show on a tenant: int and double don't mix in
 * arithmetic, int division truncates, && and || absorb an error when the other
 * side decides the result, and a missing key is an error ("no such key: x").
 * A step budget stops runaway expressions in the browser.
 */
import { callMember, callStore, GLOBALS, TENANT_GLOBALS, tenantCall, type Env } from "./builtins";
import type { Node } from "./parse";
import {
  CelBytes, CelDuration, CelError, CelTimestamp, CelType, celEquals, isList, isMap, isNum, OfflineCallError, typeOf, type CelMap, type CelValue,
} from "./values";

const MAX_STEPS = 200_000;
const MAX_ITEMS = 100_000;
const INT_MIN = -(BigInt(2) ** BigInt(63));
const INT_MAX = BigInt(2) ** BigInt(63) - BigInt(1);
const TYPE_NAMES = new Set(["int", "uint", "double", "string", "bool", "bytes", "list", "map", "null_type", "type"]);

const rt = (m: string) => new CelError(m, "runtime");
const noOverload = (op: string, a: CelValue, b?: CelValue) =>
  rt(`no such overload: ${b === undefined ? `${op}(${typeOf(a)})` : `${typeOf(a)} ${op} ${typeOf(b)}`}`);

function checkInt(v: bigint): bigint {
  if (v < INT_MIN || v > INT_MAX) throw rt("integer overflow");
  return v;
}

function arith(op: string, a: CelValue, b: CelValue): CelValue {
  if (typeof a === "bigint" && typeof b === "bigint") {
    switch (op) {
      case "+": return checkInt(a + b);
      case "-": return checkInt(a - b);
      case "*": return checkInt(a * b);
      case "/": if (b === BigInt(0)) throw rt("division by zero"); return checkInt(a / b);
      case "%": if (b === BigInt(0)) throw rt("modulus by zero"); return a % b;
    }
  }
  if (typeof a === "number" && typeof b === "number" && op !== "%") {
    return op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : a / b;
  }
  if (op === "+") {
    if (typeof a === "string" && typeof b === "string") return a + b;
    if (isList(a) && isList(b)) return [...a, ...b];
    if (a instanceof CelBytes && b instanceof CelBytes) return new CelBytes(Uint8Array.from([...a.bytes, ...b.bytes]));
    if (a instanceof CelTimestamp && b instanceof CelDuration) return new CelTimestamp(a.ms + b.ns / 1e6);
    if (a instanceof CelDuration && b instanceof CelTimestamp) return new CelTimestamp(b.ms + a.ns / 1e6);
    if (a instanceof CelDuration && b instanceof CelDuration) return new CelDuration(a.ns + b.ns);
  }
  if (op === "-") {
    if (a instanceof CelTimestamp && b instanceof CelTimestamp) return new CelDuration((a.ms - b.ms) * 1e6);
    if (a instanceof CelTimestamp && b instanceof CelDuration) return new CelTimestamp(a.ms - b.ns / 1e6);
    if (a instanceof CelDuration && b instanceof CelDuration) return new CelDuration(a.ns - b.ns);
  }
  throw noOverload(op, a, b);
}

function compare(op: string, a: CelValue, b: CelValue): boolean {
  let c: number;
  if (isNum(a) && isNum(b)) c = Number(a) < Number(b) ? -1 : Number(a) > Number(b) ? 1 : 0;
  else if (typeof a === "string" && typeof b === "string") c = a < b ? -1 : a > b ? 1 : 0;
  else if (typeof a === "boolean" && typeof b === "boolean") c = Number(a) - Number(b);
  else if (a instanceof CelTimestamp && b instanceof CelTimestamp) c = Math.sign(a.ms - b.ms);
  else if (a instanceof CelDuration && b instanceof CelDuration) c = Math.sign(a.ns - b.ns);
  else throw noOverload(op, a, b);
  return op === "<" ? c < 0 : op === "<=" ? c <= 0 : op === ">" ? c > 0 : c >= 0;
}

function select(x: CelValue, f: string): CelValue {
  if (isMap(x)) {
    if (!x.has(f)) throw rt(`no such key: ${f}`);
    return x.get(f) as CelValue;
  }
  throw rt(`type '${typeOf(x)}' does not support field selection`);
}

function index(x: CelValue, i: CelValue): CelValue {
  if (isList(x)) {
    if (!isNum(i) || (typeof i === "number" && !Number.isInteger(i))) throw rt(`unsupported index type '${typeOf(i)}' in list`);
    const n = Number(i);
    if (n < 0 || n >= x.length) throw rt(`index out of bounds: ${n}`);
    return x[n];
  }
  if (isMap(x)) {
    const k = typeof i === "string" ? i : String(i);
    if (!x.has(k)) throw rt(`no such key: ${k}`);
    return x.get(k) as CelValue;
  }
  throw rt(`no such overload: ${typeOf(x)}[${typeOf(i)}]`);
}

export class Evaluator {
  private steps = 0;
  constructor(private readonly vars: Map<string, CelValue>, private readonly env: Env) {}

  run(n: Node): CelValue {
    return this.ev(n, new Map());
  }

  private ev(n: Node, scope: Map<string, CelValue>): CelValue {
    if (++this.steps > MAX_STEPS) throw rt("evaluation took too many steps");
    switch (n.k) {
      case "lit":
        return n.t === "bytes" ? new CelBytes(n.v as Uint8Array) : (n.v as CelValue);
      case "id":
        if (scope.has(n.name)) return scope.get(n.name) as CelValue;
        if (this.vars.has(n.name)) return this.vars.get(n.name) as CelValue;
        if (TYPE_NAMES.has(n.name)) return new CelType(n.name);
        throw rt(`undeclared reference to '${n.name}'`);
      case "list":
        return n.items.map((x) => this.ev(x, scope));
      case "map": {
        const m: CelMap = new Map();
        for (const [k, v] of n.entries) {
          const key = this.ev(k, scope);
          if (typeof key !== "string" && typeof key !== "bigint" && typeof key !== "boolean") throw rt(`unsupported key type: ${typeOf(key)}`);
          m.set(String(key), this.ev(v, scope));
        }
        return m;
      }
      case "un": {
        const v = this.ev(n.x, scope);
        if (n.op === "!") {
          if (typeof v !== "boolean") throw noOverload("!", v);
          return !v;
        }
        if (typeof v === "bigint") return checkInt(-v);
        if (typeof v === "number") return -v;
        if (v instanceof CelDuration) return new CelDuration(-v.ns);
        throw noOverload("-", v);
      }
      case "cond": {
        const c = this.ev(n.c, scope);
        if (typeof c !== "boolean") throw rt(`no such overload: ${typeOf(c)} ? _ : _`);
        return this.ev(c ? n.a : n.b, scope);
      }
      case "bin":
        return this.binary(n, scope);
      case "sel":
        return select(this.ev(n.x, scope), n.f);
      case "idx":
        return index(this.ev(n.x, scope), this.ev(n.i, scope));
      case "call":
        return this.call(n, scope);
    }
  }

  /** && and || are commutative in CEL: an error on one side is absorbed when the other side decides. */
  private logical(n: Extract<Node, { k: "bin" }>, scope: Map<string, CelValue>): CelValue {
    const decide = n.op === "||";
    const side = (x: Node): { v?: boolean; e?: unknown } => {
      try {
        const v = this.ev(x, scope);
        if (typeof v !== "boolean") return { e: noOverload(n.op, v) };
        return { v };
      } catch (e) {
        if (e instanceof OfflineCallError) throw e;
        return { e };
      }
    };
    const l = side(n.l);
    if (l.v === decide) return decide;
    const r = side(n.r);
    if (r.v === decide) return decide;
    if (l.e) throw l.e;
    if (r.e) throw r.e;
    return !decide;
  }

  private binary(n: Extract<Node, { k: "bin" }>, scope: Map<string, CelValue>): CelValue {
    if (n.op === "&&" || n.op === "||") return this.logical(n, scope);
    const a = this.ev(n.l, scope);
    const b = this.ev(n.r, scope);
    switch (n.op) {
      case "==": return celEquals(a, b);
      case "!=": return !celEquals(a, b);
      case "<": case "<=": case ">": case ">=": return compare(n.op, a, b);
      case "in":
        if (isList(b)) return b.some((x) => celEquals(a, x));
        if (isMap(b)) return b.has(String(a));
        throw noOverload("in", a, b);
      default: return arith(n.op, a, b);
    }
  }

  private comprehension(n: Extract<Node, { k: "call" }>, scope: Map<string, CelValue>): CelValue {
    const recv = this.ev(n.target as Node, scope);
    const items: CelValue[] = isList(recv) ? recv : isMap(recv) ? [...recv.keys()] : (() => { throw rt(`no such overload: ${typeOf(recv)}.${n.fn}()`); })();
    if (items.length > MAX_ITEMS) throw rt("list too large");
    const v = (n.args[0] as Extract<Node, { k: "id" }>).name;
    const inner = new Map(scope);
    const test = (x: CelValue, e: Node): boolean => {
      inner.set(v, x);
      const r = this.ev(e, inner);
      if (typeof r !== "boolean") throw rt(`${n.fn}() predicate must be a bool, got ${typeOf(r)}`);
      return r;
    };
    const body = n.args[1];
    switch (n.fn) {
      case "all": {
        let err: unknown;
        for (const x of items) { try { if (!test(x, body)) return false; } catch (e) { if (e instanceof OfflineCallError) throw e; err ??= e; } }
        if (err) throw err;
        return true;
      }
      case "exists": {
        let err: unknown;
        for (const x of items) { try { if (test(x, body)) return true; } catch (e) { if (e instanceof OfflineCallError) throw e; err ??= e; } }
        if (err) throw err;
        return false;
      }
      case "exists_one":
        return items.filter((x) => test(x, body)).length === 1;
      case "filter":
        return items.filter((x) => test(x, body));
      default: {
        // map(x, e) or map(x, p, e)
        const [pred, expr] = n.args.length === 3 ? [n.args[1], n.args[2]] : [undefined, n.args[1]];
        const out: CelValue[] = [];
        for (const x of items) {
          if (pred && !test(x, pred)) continue;
          inner.set(v, x);
          out.push(this.ev(expr, inner));
        }
        return out;
      }
    }
  }

  private call(n: Extract<Node, { k: "call" }>, scope: Map<string, CelValue>): CelValue {
    const t = n.target;
    if (!t && n.fn === "has" && n.args.length === 1 && n.args[0].k === "sel") {
      const obj = this.ev(n.args[0].x, scope);
      if (!isMap(obj)) throw rt(`invalid type for field selection: ${typeOf(obj)}`);
      return obj.has(n.args[0].f);
    }
    if (t && ["all", "exists", "exists_one", "map", "filter"].includes(n.fn) && n.args[0]?.k === "id") return this.comprehension(n, scope);
    const viaHcOpts = t?.k === "call" && t.target?.k === "id" && t.target.name === "hc" && t.fn === "Opts";
    if (viaHcOpts || (t?.k === "id" && !scope.has(t.name) && !this.vars.has(t.name) && ["hc", "session", "cache", "secrets", "risk", "app", "oauth", "jwt"].includes(t.name))) {
      const ns = viaHcOpts ? "hc" : (t as Extract<Node, { k: "id" }>).name;
      n.args.forEach((a) => this.ev(a, scope));
      if (!viaHcOpts && ns === "hc" && n.fn === "Opts") return new Map([["__hcOpts", true]]);
      if (ns === "session" || ns === "cache") return callStore(ns, n.fn, n.args.map((a) => this.ev(a, scope)), this.env);
      return tenantCall(`${ns}.${n.fn}`, this.env);
    }
    const args = n.args.map((a) => this.ev(a, scope));
    if (!t) {
      if (TENANT_GLOBALS.has(n.fn)) return tenantCall(n.fn, this.env);
      const f = GLOBALS[n.fn];
      if (!f) throw rt(`undeclared reference to '${n.fn}'`);
      return f(args, this.env);
    }
    return callMember(n.fn, this.ev(t, scope), args, this.env);
  }
}

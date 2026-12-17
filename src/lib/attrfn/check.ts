/**
 * Static check, as the tenant does before it runs a function (cel-go "check"):
 * undeclared functions and variables, no matching overload for literal types,
 * and field selection on a non-map. Variables (user, idsuser, ...) are dyn, so
 * most mistakes on them only show up when the function runs.
 * Messages match the tenant's text ("undeclared reference to 'x' (in container '')").
 */
import { FUNCTIONS, MACROS, NAMESPACES, type Sig, type T } from "./catalog";
import type { Node } from "./parse";

export interface CheckIssue {
  message: string;
  at: number;
}

const VARS: Record<string, T> = { user: "dyn", idsuser: "dyn", requestContext: "dyn", ctx: "dyn", now: "timestamp" };
/** Type names usable as values (type(x) == string). */
const TYPE_IDENTS = new Set(["int", "uint", "double", "string", "bool", "bytes", "list", "map", "null_type", "type"]);
/** Member functions the tenant declares but that fail at run time (see eval.ts). */
const DECLARED_RUNTIME_ONLY = new Set(["get"]);

const fmt = (t: T): string => (t === "list" ? "list(dyn)" : t === "map" ? "map(dyn, dyn)" : t === "timestamp" ? "google.protobuf.Timestamp" : t === "duration" ? "google.protobuf.Duration" : t === "null" ? "null_type" : t);
const fits = (arg: T, p: T) => p === "dyn" || arg === "dyn" || arg === p || (arg === "null" && (p === "map" || p === "list"));

function matchSigs(sigs: Sig[], recv: T | undefined, args: T[]): Sig[] {
  return sigs.filter((s) => (recv === undefined ? !s.recv : !!s.recv && fits(recv, s.recv)) && s.args.length === args.length && s.args.every((p, i) => fits(args[i], p)));
}

const NUM: T[] = ["int", "uint", "double"];
function binResult(op: string, l: T, r: T): T | "bad" {
  const dyn = l === "dyn" || r === "dyn";
  switch (op) {
    case "&&":
    case "||":
      return (l === "bool" || l === "dyn") && (r === "bool" || r === "dyn") ? "bool" : "bad";
    case "==":
    case "!=":
      return dyn || l === r || l === "null" || r === "null" ? "bool" : "bad";
    case "<":
    case "<=":
    case ">":
    case ">=":
      return dyn || (l === r && ["int", "uint", "double", "string", "bytes", "bool", "timestamp", "duration"].includes(l)) ? "bool" : "bad";
    case "in":
      return dyn || r === "list" || r === "map" ? "bool" : "bad";
    case "+":
      if (dyn) return l === "dyn" ? (r === "duration" ? "dyn" : r) : l;
      if (l === r && [...NUM, "string", "list", "bytes", "duration"].includes(l)) return l;
      if ((l === "timestamp" && r === "duration") || (l === "duration" && r === "timestamp")) return "timestamp";
      return "bad";
    case "-":
      if (dyn) return "dyn";
      if (l === r && [...NUM, "duration"].includes(l)) return l;
      if (l === "timestamp" && r === "timestamp") return "duration";
      if (l === "timestamp" && r === "duration") return "timestamp";
      return "bad";
    case "*":
    case "/":
      return dyn ? (l === "dyn" ? r : l) : l === r && NUM.includes(l) ? l : "bad";
    case "%":
      return dyn ? "dyn" : l === r && (l === "int" || l === "uint") ? l : "bad";
  }
  return "dyn";
}

const opName = (op: string) => (op === "in" ? "@in" : `_${op}_`);

export function check(root: Node): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const bad = (message: string, at: number) => issues.push({ message, at });

  const infer = (n: Node, scope: Set<string>): T => {
    switch (n.k) {
      case "lit":
        return n.t === "null" ? "null" : (n.t as T);
      case "id":
        if (scope.has(n.name)) return "dyn";
        if (n.name in VARS) return VARS[n.name];
        if (TYPE_IDENTS.has(n.name)) return "type";
        bad(`undeclared reference to '${n.name}' (in container '')`, n.at);
        return "dyn";
      case "list":
        n.items.forEach((x) => infer(x, scope));
        return "list";
      case "map":
        n.entries.forEach(([a, b]) => { infer(a, scope); infer(b, scope); });
        return "map";
      case "un": {
        const t = infer(n.x, scope);
        if (n.op === "!" && t !== "bool" && t !== "dyn") bad(`found no matching overload for '!_' applied to '(${fmt(t)})'`, n.at);
        if (n.op === "-" && !["int", "double", "duration", "dyn"].includes(t)) bad(`found no matching overload for '-_' applied to '(${fmt(t)})'`, n.at);
        return n.op === "!" ? "bool" : t;
      }
      case "bin": {
        const l = infer(n.l, scope);
        const r = infer(n.r, scope);
        const t = binResult(n.op, l, r);
        if (t === "bad") {
          bad(`found no matching overload for '${opName(n.op)}' applied to '(${fmt(l)}, ${fmt(r)})'`, n.at);
          return "dyn";
        }
        return t;
      }
      case "cond": {
        const c = infer(n.c, scope);
        if (c !== "bool" && c !== "dyn") bad(`found no matching overload for '_?_:_' applied to '(${fmt(c)}, …)'`, n.at);
        const a = infer(n.a, scope);
        const b = infer(n.b, scope);
        return a === b ? a : "dyn";
      }
      case "sel": {
        const t = infer(n.x, scope);
        if (!["dyn", "map", "null"].includes(t)) bad(`type '${fmt(t)}' does not support field selection`, n.at);
        return "dyn";
      }
      case "idx": {
        const t = infer(n.x, scope);
        const i = infer(n.i, scope);
        if (!["dyn", "map", "list"].includes(t) || (t === "list" && !["int", "uint", "dyn"].includes(i))) {
          bad(`found no matching overload for '_[_]' applied to '(${fmt(t)}, ${fmt(i)})'`, n.at);
        }
        return "dyn";
      }
      case "call":
        return inferCall(n, scope);
    }
  };

  const inferCall = (n: Extract<Node, { k: "call" }>, scope: Set<string>): T => {
    // Macros: has(x.f), x.all(v, p), x.exists(v, p), x.exists_one(v, p), x.map(v, [p,] e), x.filter(v, p).
    if (!n.target && n.fn === "has" && n.args.length === 1) {
      if (n.args[0].k !== "sel") bad("invalid argument to has() macro", n.at);
      else infer(n.args[0].x, scope);
      return "bool";
    }
    if (n.target && (MACROS as readonly string[]).includes(n.fn) && n.fn !== "has") {
      const recv = infer(n.target, scope);
      const v = n.args[0];
      const arity = n.fn === "map" ? [2, 3] : [2];
      if (!arity.includes(n.args.length) || v?.k !== "id") {
        bad(`${n.fn}() macro expects an identifier and ${n.fn === "map" ? "one or two expressions" : "an expression"}`, n.at);
        return "dyn";
      }
      if (!["dyn", "list", "map"].includes(recv)) bad(`found no matching overload for '${n.fn}' applied to '${fmt(recv)}'`, n.at);
      const inner = new Set(scope).add(v.name);
      n.args.slice(1).forEach((a) => infer(a, inner));
      return n.fn === "map" || n.fn === "filter" ? "list" : "bool";
    }
    // Namespaced functions: hc.GetAsJson(...), session.Get(...).
    if (n.target?.k === "id" && NAMESPACES.has(n.target.name) && !scope.has(n.target.name)) {
      const ns = n.target.name;
      const args = n.args.map((a) => infer(a, scope));
      const sigs = FUNCTIONS.filter((f) => f.ns === ns && f.name === n.fn).flatMap((f) => f.sigs);
      if (!sigs.length) {
        bad(`undeclared reference to '${ns}.${n.fn}' (in container '')`, n.at);
        return "dyn";
      }
      const ok = matchSigs(sigs, undefined, args);
      if (!ok.length) bad(`found no matching overload for '${ns}.${n.fn}' applied to '(${args.map(fmt).join(", ")})'`, n.at);
      return ok.length === 1 ? ok[0].ret : "dyn";
    }
    const recv = n.target ? infer(n.target, scope) : undefined;
    const args = n.args.map((a) => infer(a, scope));
    if (n.target && DECLARED_RUNTIME_ONLY.has(n.fn)) return "dyn";
    // Results of hc.Opts(...) and similar return an object with the hc methods.
    if (n.target?.k === "call" && n.target.target?.k === "id" && n.target.target.name === "hc") {
      const hcSigs = FUNCTIONS.filter((f) => f.ns === "hc" && f.name === n.fn).flatMap((f) => f.sigs);
      if (hcSigs.length) return "dyn";
    }
    const sigs = FUNCTIONS.filter((f) => !f.ns && f.name === n.fn).flatMap((f) => f.sigs);
    if (!sigs.length) {
      bad(`undeclared reference to '${n.fn}' (in container '')`, n.at);
      return "dyn";
    }
    const ok = matchSigs(sigs, recv, args);
    if (!ok.length) {
      const shown = `${recv ? `${fmt(recv)}.` : ""}(${args.map(fmt).join(", ")})`;
      bad(`found no matching overload for '${n.fn}' applied to '${shown}'`, n.at);
      return "dyn";
    }
    const rets = [...new Set(ok.map((s) => s.ret))];
    return rets.length === 1 ? rets[0] : "dyn";
  };

  infer(root, new Set());
  return issues;
}

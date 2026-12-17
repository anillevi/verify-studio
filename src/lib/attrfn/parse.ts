/**
 * Lexer and parser for IBM Verify attribute functions: Google CEL
 * (github.com/google/cel-spec, langdef.md) as extended by IBM. Single-line
 * expressions only. No eval, no Function(): the AST is walked by eval.ts.
 * Offsets are 0-based; messages use 1-based columns like the tenant
 * ("ERROR: <input>:1:19: ...").
 */
import { CelError } from "./values";

export type Node =
  | { k: "lit"; v: unknown; t: "null" | "bool" | "int" | "uint" | "double" | "string" | "bytes"; at: number }
  | { k: "id"; name: string; at: number }
  | { k: "list"; items: Node[]; at: number }
  | { k: "map"; entries: [Node, Node][]; at: number }
  | { k: "un"; op: "!" | "-"; x: Node; at: number }
  | { k: "bin"; op: string; l: Node; r: Node; at: number }
  | { k: "cond"; c: Node; a: Node; b: Node; at: number }
  | { k: "sel"; x: Node; f: string; at: number }
  | { k: "idx"; x: Node; i: Node; at: number }
  /** Global call (`f(a)`) or member call (`x.f(a)`). `at` is the "(" offset, as the tenant reports it. */
  | { k: "call"; fn: string; target?: Node; args: Node[]; at: number };

interface Tok {
  t: "num" | "str" | "bytes" | "id" | "op" | "eof";
  v: string;
  at: number;
  /** Numeric literal kind. */
  n?: "int" | "uint" | "double";
}

const OPS = ["==", "!=", "<=", ">=", "&&", "||", "<", ">", "+", "-", "*", "/", "%", "!", "?", ":", ".", ",", "(", ")", "[", "]", "{", "}"];
const RESERVED = new Set(["as", "break", "const", "continue", "else", "for", "function", "if", "import", "let", "loop", "package", "namespace", "return", "var", "void", "while"]);

export const syntaxError = (msg: string, at: number) => new CelError(`Syntax error: ${msg}`, "syntax", at);

function unescape(body: string, raw: boolean, at: number): string {
  if (raw) return body;
  return body.replace(/\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|x[0-9a-fA-F]{2}|[0-7]{3}|.)/g, (_, e: string) => {
    const c = e[0];
    if (c === "u" || c === "U" || c === "x") return String.fromCodePoint(parseInt(e.slice(1), 16));
    if (/[0-7]/.test(c)) return String.fromCodePoint(parseInt(e, 8));
    const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v", a: "\x07", "\\": "\\", "'": "'", '"': '"', "`": "`", "?": "?" };
    if (c in map) return map[c];
    throw syntaxError(`invalid escape sequence '\\${c}'`, at);
  });
}

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    const at = i;
    // String and bytes literals, with optional r/b prefixes and triple quotes.
    const pre = /^([rRbB]{0,2})(['"])/.exec(src.slice(i, i + 3));
    if (pre && (pre[1] === "" || /^[rRbB]+$/.test(pre[1])) && (pre[1].length === 0 || !/[A-Za-z0-9_]/.test(src[i - 1] ?? ""))) {
      const flags = pre[1].toLowerCase();
      const q = pre[2];
      i += pre[1].length;
      const triple = src.startsWith(q.repeat(3), i);
      const close = triple ? q.repeat(3) : q;
      i += close.length;
      let body = "";
      while (true) {
        if (i >= src.length || (!triple && src[i] === "\n")) throw syntaxError("token recognition error: unterminated string", at);
        if (src.startsWith(close, i)) break;
        if (src[i] === "\\" && !flags.includes("r")) { body += src.slice(i, i + 2); i += 2; continue; }
        body += src[i++];
      }
      i += close.length;
      out.push({ t: flags.includes("b") ? "bytes" : "str", v: unescape(body, flags.includes("r"), at), at });
      continue;
    }
    const num = /^(0x[0-9a-fA-F]+[uU]?|\d+\.\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|\d+[eE][+-]?\d+|\d+[uU]?)/.exec(src.slice(i));
    if (num && (/\d/.test(ch) || (ch === "." && /\d/.test(src[i + 1] ?? "")))) {
      const s = num[1];
      const n = /[uU]$/.test(s) ? "uint" : /^0x/i.test(s) ? "int" : /[.eE]/.test(s) ? "double" : "int";
      out.push({ t: "num", v: s.replace(/[uU]$/, ""), at, n });
      i += s.length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) { out.push({ t: "id", v: id[0], at }); i += id[0].length; continue; }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) {
      out.push({ t: "op", v: op, at });
      i += op.length;
      continue;
    }
    if (ch === "=") throw syntaxError("token recognition error at: '='", at);
    throw syntaxError(`token recognition error at: '${ch}'`, at);
  }
  out.push({ t: "eof", v: "<EOF>", at: src.length });
  return out;
}

/** Recursive descent over the CEL grammar (langdef.md "Syntax"). */
export class Parser {
  private p = 0;
  private depth = 0;
  constructor(private readonly toks: Tok[]) {}

  static parse(src: string): Node {
    if (!src.trim()) throw syntaxError("mismatched input '<EOF>'", 0);
    const ps = new Parser(tokenize(src));
    const n = ps.expr();
    const t = ps.peek();
    if (t.t !== "eof") throw syntaxError(`extraneous input '${t.v}' expecting <EOF>`, t.at);
    return n;
  }

  private peek(o = 0): Tok { return this.toks[Math.min(this.p + o, this.toks.length - 1)]; }
  private next(): Tok { return this.toks[this.p++]; }
  private isOp(v: string): boolean { const t = this.peek(); return t.t === "op" && t.v === v; }
  private eat(v: string): Tok {
    const t = this.peek();
    if (t.t !== "op" || t.v !== v) throw syntaxError(`mismatched input '${t.v}' expecting '${v}'`, t.at);
    return this.next();
  }

  expr(): Node {
    if (++this.depth > 120) throw syntaxError("expression nested too deeply", this.peek().at);
    const c = this.or();
    let out = c;
    if (this.isOp("?")) {
      const q = this.next();
      const a = this.or();
      this.eat(":");
      const b = this.expr();
      out = { k: "cond", c, a, b, at: q.at };
    }
    this.depth--;
    return out;
  }
  private bin(sub: () => Node, ops: string[]): Node {
    let l = sub();
    while (this.peek().t === "op" && ops.includes(this.peek().v)) {
      const o = this.next();
      l = { k: "bin", op: o.v, l, r: sub(), at: o.at };
    }
    return l;
  }
  private or = (): Node => this.bin(this.and, ["||"]);
  private and = (): Node => this.bin(this.rel, ["&&"]);
  private rel = (): Node => {
    let l = this.add();
    while ((this.peek().t === "op" && ["<", "<=", ">", ">=", "==", "!="].includes(this.peek().v)) || (this.peek().t === "id" && this.peek().v === "in")) {
      const o = this.next();
      l = { k: "bin", op: o.v, l, r: this.add(), at: o.at };
    }
    return l;
  };
  private add = (): Node => this.bin(this.mul, ["+", "-"]);
  private mul = (): Node => this.bin(this.unary, ["*", "/", "%"]);
  private unary = (): Node => {
    if (this.isOp("!") || this.isOp("-")) {
      const o = this.next();
      const x = this.unary();
      if (o.v === "-" && x.k === "lit" && (x.t === "int" || x.t === "double") && x.at === o.at + 1) {
        return { ...x, v: x.t === "int" ? -(x.v as bigint) : -(x.v as number), at: o.at };
      }
      return { k: "un", op: o.v as "!" | "-", x, at: o.at };
    }
    return this.member();
  };
  private args(close: string): Node[] {
    const out: Node[] = [];
    if (!this.isOp(close)) {
      do {
        if (this.isOp(close)) break; // trailing comma
        out.push(this.expr());
      } while (this.isOp(",") && this.next());
    }
    this.eat(close);
    return out;
  }
  private member(): Node {
    let x = this.primary();
    for (;;) {
      if (this.isOp(".")) {
        const dot = this.next();
        const id = this.peek();
        if (id.t !== "id") throw syntaxError(`mismatched input '${id.v}' expecting IDENTIFIER`, id.at);
        this.next();
        if (this.isOp("(")) {
          const lp = this.next();
          x = { k: "call", fn: id.v, target: x, args: this.args(")"), at: lp.at };
        } else x = { k: "sel", x, f: id.v, at: dot.at };
      } else if (this.isOp("[")) {
        const lb = this.next();
        const i = this.expr();
        this.eat("]");
        x = { k: "idx", x, i, at: lb.at };
      } else return x;
    }
  }
  private primary(): Node {
    const t = this.peek();
    if (t.t === "num") {
      this.next();
      if (t.n === "double") return { k: "lit", t: "double", v: Number(t.v), at: t.at };
      const big = BigInt(t.v);
      if (t.n === "int" && big > BigInt("9223372036854775807")) throw syntaxError("invalid int literal", t.at);
      return { k: "lit", t: t.n === "uint" ? "uint" : "int", v: big, at: t.at };
    }
    if (t.t === "str") { this.next(); return { k: "lit", t: "string", v: t.v, at: t.at }; }
    if (t.t === "bytes") { this.next(); return { k: "lit", t: "bytes", v: new TextEncoder().encode(t.v), at: t.at }; }
    if (t.t === "id") {
      this.next();
      if (t.v === "true" || t.v === "false") return { k: "lit", t: "bool", v: t.v === "true", at: t.at };
      if (t.v === "null") return { k: "lit", t: "null", v: null, at: t.at };
      if (RESERVED.has(t.v) || t.v === "in") throw syntaxError(`reserved identifier: ${t.v}`, t.at);
      if (this.isOp("(")) {
        const lp = this.next();
        return { k: "call", fn: t.v, args: this.args(")"), at: lp.at };
      }
      return { k: "id", name: t.v, at: t.at };
    }
    if (t.t === "op" && t.v === ".") {
      // Leading-dot identifier (".user") resolves from the root container.
      this.next();
      const id = this.next();
      if (id.t !== "id") throw syntaxError(`mismatched input '${id.v}' expecting IDENTIFIER`, id.at);
      return { k: "id", name: id.v, at: t.at };
    }
    if (t.t === "op" && t.v === "(") {
      this.next();
      const e = this.expr();
      this.eat(")");
      return e;
    }
    if (t.t === "op" && t.v === "[") { this.next(); return { k: "list", items: this.args("]"), at: t.at }; }
    if (t.t === "op" && t.v === "{") {
      this.next();
      const entries: [Node, Node][] = [];
      while (!this.isOp("}")) {
        const key = this.expr();
        this.eat(":");
        entries.push([key, this.expr()]);
        if (!this.isOp(",")) break;
        this.next();
      }
      this.eat("}");
      return { k: "map", entries, at: t.at };
    }
    throw syntaxError(
      `mismatched input '${t.v}' expecting {'[', '{', '(', '.', '-', '!', 'true', 'false', 'null', NUM_FLOAT, NUM_INT, NUM_UINT, STRING, BYTES, IDENTIFIER}`,
      t.at
    );
  }
}

/** Every call in the tree, as "fn" or "target.fn" when the target is a plain identifier (hc.Get). */
export function callsIn(n: Node, out: { name: string; at: number }[] = []): { name: string; at: number }[] {
  const walk = (x: Node | undefined) => x && callsIn(x, out);
  switch (n.k) {
    case "call":
      out.push({ name: n.target?.k === "id" ? `${n.target.name}.${n.fn}` : n.target ? `.${n.fn}` : n.fn, at: n.at });
      walk(n.target);
      n.args.forEach(walk);
      break;
    case "list": n.items.forEach(walk); break;
    case "map": n.entries.forEach(([a, b]) => { walk(a); walk(b); }); break;
    case "un": walk(n.x); break;
    case "bin": walk(n.l); walk(n.r); break;
    case "cond": walk(n.c); walk(n.a); walk(n.b); break;
    case "sel": walk(n.x); break;
    case "idx": walk(n.x); walk(n.i); break;
  }
  return out;
}

/** 1-based column and a caret line, like the tenant's error output. */
export function caret(src: string, at: number): { col: number; line: string } {
  return { col: at + 1, line: `${".".repeat(Math.max(0, at))}^` };
}

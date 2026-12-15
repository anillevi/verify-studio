// Safe, zero-eval recursive-descent CELx expression parser & evaluator for IBM Security Verify

type TokenType =
  | "NUMBER"
  | "STRING"
  | "IDENT"
  | "OP"
  | "PUNCT"
  | "EOF";

interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

type AstNode =
  | { kind: "literal"; value: unknown }
  | { kind: "ident"; name: string }
  | { kind: "list"; items: AstNode[] }
  | { kind: "map"; entries: { key: AstNode; value: AstNode }[] }
  | { kind: "unary"; op: "!" | "-"; expr: AstNode }
  | { kind: "binary"; op: string; left: AstNode; right: AstNode }
  | { kind: "ternary"; cond: AstNode; thenExpr: AstNode; elseExpr: AstNode }
  | { kind: "member"; object: AstNode; prop: string }
  | { kind: "index"; object: AstNode; index: AstNode }
  | { kind: "call"; callee: AstNode; args: AstNode[] };

export interface CelxEvalResult {
  ok: boolean;
  value?: unknown;
  valueType?: string;
  error?: string;
  durationMs: number;
}

export interface CelxRecipe {
  id: string;
  title: string;
  category: "OIDC Claims" | "SAML Assertions" | "Access Policy" | "Transform";
  description: string;
  expression: string;
}

export const VERIFY_CELX_RECIPES: CelxRecipe[] = [
  {
    id: "app-role-filter",
    title: "Extract APP_* groups for OIDC roles claim",
    category: "OIDC Claims",
    description: "Filters groupIds starting with 'APP_' and strips the prefix into lowercase roles.",
    expression: `groupIds.filter(g, g.startsWith("APP_")).map(g, g.replace("APP_", "").lowerAscii())`,
  },
  {
    id: "email-domain",
    title: "Extract corporate email domain",
    category: "OIDC Claims",
    description: "Splits the Cloud Directory email attribute on '@' and returns the lowercase domain.",
    expression: `idsuser.get("email").contains("@") ? idsuser.get("email").split("@")[1].lowerAscii() : "unknown"`,
  },
  {
    id: "mfa-stepup-policy",
    title: "Conditional MFA step-up for privileged admins",
    category: "Access Policy",
    description: "Returns true when user belongs to an admin group or authenticates from outside corporate subnet.",
    expression: `groupIds.exists(g, g.lowerAscii().contains("admin")) || !ctx.ipAddress.startsWith("10.")`,
  },
  {
    id: "display-name-fallback",
    title: "Format full name with email fallback",
    category: "SAML Assertions",
    description: "Builds 'Given Family' if present, falling back cleanly to preferred_username.",
    expression: `has(user.givenName) && has(user.familyName) ? user.givenName + " " + user.familyName : user.userName`,
  },
  {
    id: "is-external-partner",
    title: "Classify external partner vs internal employee",
    category: "OIDC Claims",
    description: "Checks userCategory or email domain to emit a clean 'partner' or 'employee' tier claim.",
    expression: `user.userCategory == "external" || !idsuser.get("email").endsWith("@acme-corp.com") ? "partner" : "employee"`,
  },
  {
    id: "saml-groups-csv",
    title: "Join Cloud Directory groups as comma-separated string",
    category: "SAML Assertions",
    description: "Formats group memberships as a single CSV string for legacy SAML SPs.",
    expression: `groupIds.size() > 0 ? groupIds.join(",") : "unassigned"`,
  },
];

const TWO_CHAR_OPS = new Set(["==", "!=", "<=", ">=", "&&", "||"]);
const ONE_CHAR_OPS = new Set(["+", "-", "*", "/", "%", "<", ">", "!", "?", ":"]);
const PUNCT_CHARS = new Set(["(", ")", "[", "]", "{", "}", ",", "."]);

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i++;
      let str = "";
      while (i < src.length && src[i] !== quote) {
        if (src[i] === "\\" && i + 1 < src.length) {
          const next = src[i + 1];
          str += next === "n" ? "\n" : next === "t" ? "\t" : next;
          i += 2;
        } else {
          str += src[i++];
        }
      }
      if (i >= src.length) {
        throw new Error(`Unterminated string literal at position ${start}`);
      }
      i++; // closing quote
      tokens.push({ type: "STRING", value: str, pos: start });
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch)) {
      const start = i;
      while (i < src.length && /[0-9.]/.test(src[i])) i++;
      tokens.push({ type: "NUMBER", value: src.slice(start, i), pos: start });
      continue;
    }

    // Identifier / keyword
    if (/[a-zA-Z_$]/.test(ch)) {
      const start = i;
      while (i < src.length && /[a-zA-Z0-9_$]/.test(src[i])) i++;
      const word = src.slice(start, i);
      if (word === "in") {
        tokens.push({ type: "OP", value: "in", pos: start });
      } else {
        tokens.push({ type: "IDENT", value: word, pos: start });
      }
      continue;
    }

    // Two-char operator
    const two = src.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: "OP", value: two, pos: i });
      i += 2;
      continue;
    }

    if (ONE_CHAR_OPS.has(ch)) {
      tokens.push({ type: "OP", value: ch, pos: i });
      i++;
      continue;
    }

    if (PUNCT_CHARS.has(ch)) {
      tokens.push({ type: "PUNCT", value: ch, pos: i });
      i++;
      continue;
    }

    throw new Error(`Unexpected character '${ch}' at position ${i}`);
  }

  tokens.push({ type: "EOF", value: "", pos: src.length });
  return tokens;
}

class Parser {
  private pos = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  private match(type: TokenType, value?: string): boolean {
    const t = this.peek();
    if (t.type !== type) return false;
    if (value !== undefined && t.value !== value) return false;
    this.pos++;
    return true;
  }

  private expect(type: TokenType, value?: string): Token {
    const t = this.peek();
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      throw new Error(
        `Expected ${value ?? type} but got '${t.value || t.type}' at position ${t.pos}`
      );
    }
    return this.consume();
  }

  parseExpression(): AstNode {
    const node = this.parseTernary();
    if (this.peek().type !== "EOF") {
      throw new Error(`Unexpected token '${this.peek().value}' at position ${this.peek().pos}`);
    }
    return node;
  }

  private parseTernary(): AstNode {
    const cond = this.parseOr();
    if (this.match("OP", "?")) {
      const thenExpr = this.parseTernary();
      this.expect("OP", ":");
      const elseExpr = this.parseTernary();
      return { kind: "ternary", cond, thenExpr, elseExpr };
    }
    return cond;
  }

  private parseOr(): AstNode {
    let left = this.parseAnd();
    while (this.match("OP", "||")) {
      left = { kind: "binary", op: "||", left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): AstNode {
    let left = this.parseEquality();
    while (this.match("OP", "&&")) {
      left = { kind: "binary", op: "&&", left, right: this.parseEquality() };
    }
    return left;
  }

  private parseEquality(): AstNode {
    let left = this.parseRelational();
    while (this.peek().type === "OP" && (this.peek().value === "==" || this.peek().value === "!=")) {
      const op = this.consume().value;
      left = { kind: "binary", op, left, right: this.parseRelational() };
    }
    return left;
  }

  private parseRelational(): AstNode {
    let left = this.parseAdditive();
    while (
      this.peek().type === "OP" &&
      ["<", "<=", ">", ">=", "in"].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      left = { kind: "binary", op, left, right: this.parseAdditive() };
    }
    return left;
  }

  private parseAdditive(): AstNode {
    let left = this.parseMultiplicative();
    while (this.peek().type === "OP" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.consume().value;
      left = { kind: "binary", op, left, right: this.parseMultiplicative() };
    }
    return left;
  }

  private parseMultiplicative(): AstNode {
    let left = this.parseUnary();
    while (
      this.peek().type === "OP" &&
      ["*", "/", "%"].includes(this.peek().value)
    ) {
      const op = this.consume().value;
      left = { kind: "binary", op, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): AstNode {
    if (this.match("OP", "!")) {
      return { kind: "unary", op: "!", expr: this.parseUnary() };
    }
    if (this.match("OP", "-")) {
      return { kind: "unary", op: "-", expr: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): AstNode {
    let expr = this.parsePrimary();
    while (true) {
      if (this.match("PUNCT", ".")) {
        const prop = this.expect("IDENT").value;
        expr = { kind: "member", object: expr, prop };
      } else if (this.match("PUNCT", "[")) {
        const index = this.parseTernary();
        this.expect("PUNCT", "]");
        expr = { kind: "index", object: expr, index };
      } else if (this.match("PUNCT", "(")) {
        const args: AstNode[] = [];
        if (!this.match("PUNCT", ")")) {
          do {
            args.push(this.parseTernary());
          } while (this.match("PUNCT", ","));
          this.expect("PUNCT", ")");
        }
        expr = { kind: "call", callee: expr, args };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): AstNode {
    const t = this.peek();
    if (t.type === "NUMBER") {
      this.consume();
      return { kind: "literal", value: Number(t.value) };
    }
    if (t.type === "STRING") {
      this.consume();
      return { kind: "literal", value: t.value };
    }
    if (t.type === "IDENT") {
      this.consume();
      if (t.value === "true") return { kind: "literal", value: true };
      if (t.value === "false") return { kind: "literal", value: false };
      if (t.value === "null") return { kind: "literal", value: null };
      return { kind: "ident", name: t.value };
    }
    if (this.match("PUNCT", "(")) {
      const inner = this.parseTernary();
      this.expect("PUNCT", ")");
      return inner;
    }
    if (this.match("PUNCT", "[")) {
      const items: AstNode[] = [];
      if (!this.match("PUNCT", "]")) {
        do {
          items.push(this.parseTernary());
        } while (this.match("PUNCT", ","));
        this.expect("PUNCT", "]");
      }
      return { kind: "list", items };
    }
    if (this.match("PUNCT", "{")) {
      const entries: { key: AstNode; value: AstNode }[] = [];
      if (!this.match("PUNCT", "}")) {
        do {
          const key = this.parseTernary();
          this.expect("OP", ":");
          const value = this.parseTernary();
          entries.push({ key, value });
        } while (this.match("PUNCT", ","));
        this.expect("PUNCT", "}");
      }
      return { kind: "map", entries };
    }
    throw new Error(`Unexpected token '${t.value || t.type}' at position ${t.pos}`);
  }
}

function evalNode(node: AstNode, env: Record<string, unknown>, depth = 0): unknown {
  if (depth > 64) throw new Error("Maximum expression nesting depth exceeded.");

  switch (node.kind) {
    case "literal":
      return node.value;

    case "ident": {
      if (Object.prototype.hasOwnProperty.call(env, node.name)) {
        return env[node.name];
      }
      const userObj = env.user as Record<string, unknown> | undefined;
      if (userObj && Object.prototype.hasOwnProperty.call(userObj, node.name)) {
        return userObj[node.name];
      }
      return undefined;
    }

    case "list":
      return node.items.map((item) => evalNode(item, env, depth + 1));

    case "map": {
      const out: Record<string, unknown> = {};
      for (const e of node.entries) {
        out[String(evalNode(e.key, env, depth + 1))] = evalNode(e.value, env, depth + 1);
      }
      return out;
    }

    case "unary": {
      const v = evalNode(node.expr, env, depth + 1);
      if (node.op === "!") return !v;
      return -Number(v);
    }

    case "ternary": {
      const c = evalNode(node.cond, env, depth + 1);
      return c
        ? evalNode(node.thenExpr, env, depth + 1)
        : evalNode(node.elseExpr, env, depth + 1);
    }

    case "binary": {
      if (node.op === "&&") {
        const l = evalNode(node.left, env, depth + 1);
        return l ? Boolean(evalNode(node.right, env, depth + 1)) : false;
      }
      if (node.op === "||") {
        const l = evalNode(node.left, env, depth + 1);
        return l ? true : Boolean(evalNode(node.right, env, depth + 1));
      }
      const l = evalNode(node.left, env, depth + 1);
      const r = evalNode(node.right, env, depth + 1);
      switch (node.op) {
        case "==":
          return l === r;
        case "!=":
          return l !== r;
        case "<":
          return Number(l) < Number(r);
        case "<=":
          return Number(l) <= Number(r);
        case ">":
          return Number(l) > Number(r);
        case ">=":
          return Number(l) >= Number(r);
        case "in":
          if (Array.isArray(r)) return r.includes(l);
          if (typeof r === "string") return r.includes(String(l));
          if (r && typeof r === "object") {
            return Object.prototype.hasOwnProperty.call(r, String(l));
          }
          return false;
        case "+":
          if (Array.isArray(l) && Array.isArray(r)) return [...l, ...r];
          if (typeof l === "string" || typeof r === "string") {
            return String(l ?? "") + String(r ?? "");
          }
          return Number(l) + Number(r);
        case "-":
          return Number(l) - Number(r);
        case "*":
          return Number(l) * Number(r);
        case "/":
          return Number(r) === 0 ? null : Number(l) / Number(r);
        case "%":
          return Number(l) % Number(r);
        default:
          throw new Error(`Unsupported operator '${node.op}'`);
      }
    }

    case "member": {
      const obj = evalNode(node.object, env, depth + 1);
      if (obj === null || obj === undefined || typeof obj !== "object") return undefined;
      return (obj as Record<string, unknown>)[node.prop];
    }

    case "index": {
      const obj = evalNode(node.object, env, depth + 1);
      const idx = evalNode(node.index, env, depth + 1);
      if (Array.isArray(obj)) return obj[Number(idx)];
      if (obj && typeof obj === "object") {
        return (obj as Record<string, unknown>)[String(idx)];
      }
      return undefined;
    }

    case "call": {
      // Built-in global macros/functions: has(), size(), string(), int(), bool()
      if (node.callee.kind === "ident") {
        const fn = node.callee.name;
        if (fn === "has") {
          if (node.args.length !== 1) throw new Error("has() expects exactly 1 argument.");
          const val = evalNode(node.args[0], env, depth + 1);
          return val !== undefined && val !== null && val !== "";
        }
        const evaluatedArgs = node.args.map((a) => evalNode(a, env, depth + 1));
        if (fn === "size") {
          const v = evaluatedArgs[0];
          if (typeof v === "string" || Array.isArray(v)) return v.length;
          if (v && typeof v === "object") return Object.keys(v).length;
          return 0;
        }
        if (fn === "string") return String(evaluatedArgs[0] ?? "");
        if (fn === "int") return Math.trunc(Number(evaluatedArgs[0]));
        if (fn === "double") return Number(evaluatedArgs[0]);
        if (fn === "bool") return Boolean(evaluatedArgs[0]);
        throw new Error(`Unknown function '${fn}()'`);
      }

      // Method calls: receiver.method(args...)
      if (node.callee.kind === "member") {
        const method = node.callee.prop;

        // Special Verify helper: idsuser.get("attr") / idsuser.getValue("attr")
        if (
          node.callee.object.kind === "ident" &&
          node.callee.object.name === "idsuser" &&
          (method === "get" || method === "getValue")
        ) {
          const key = String(evalNode(node.args[0], env, depth + 1) ?? "");
          const userObj = (env.user as Record<string, unknown> | undefined) ?? {};
          const val =
            userObj[key] !== undefined
              ? userObj[key]
              : env[key] !== undefined
                ? env[key]
                : "";
          return val ?? "";
        }

        const receiver = evalNode(node.callee.object, env, depth + 1);

        // List comprehension macros: filter(x, expr), map(x, expr), exists(x, expr), all(x, expr)
        if (
          Array.isArray(receiver) &&
          ["filter", "map", "exists", "all"].includes(method)
        ) {
          if (node.args.length !== 2 || node.args[0].kind !== "ident") {
            throw new Error(`${method}() expects (identifier, expression)`);
          }
          const iterVar = node.args[0].name;
          const bodyAst = node.args[1];
          if (method === "filter") {
            return receiver.filter((item) =>
              Boolean(evalNode(bodyAst, { ...env, [iterVar]: item }, depth + 1))
            );
          }
          if (method === "map") {
            return receiver.map((item) =>
              evalNode(bodyAst, { ...env, [iterVar]: item }, depth + 1)
            );
          }
          if (method === "exists") {
            return receiver.some((item) =>
              Boolean(evalNode(bodyAst, { ...env, [iterVar]: item }, depth + 1))
            );
          }
          if (method === "all") {
            return receiver.every((item) =>
              Boolean(evalNode(bodyAst, { ...env, [iterVar]: item }, depth + 1))
            );
          }
        }

        const args = node.args.map((a) => evalNode(a, env, depth + 1));

        if (typeof receiver === "string") {
          switch (method) {
            case "contains":
              return receiver.includes(String(args[0] ?? ""));
            case "startsWith":
              return receiver.startsWith(String(args[0] ?? ""));
            case "endsWith":
              return receiver.endsWith(String(args[0] ?? ""));
            case "matches":
              return new RegExp(String(args[0] ?? "")).test(receiver);
            case "lowerAscii":
            case "toLowerCase":
              return receiver.toLowerCase();
            case "upperAscii":
            case "toUpperCase":
              return receiver.toUpperCase();
            case "trim":
              return receiver.trim();
            case "size":
              return receiver.length;
            case "split":
              return receiver.split(String(args[0] ?? ","));
            case "replace":
              return receiver.split(String(args[0] ?? "")).join(String(args[1] ?? ""));
            case "substring":
              return args.length >= 2
                ? receiver.substring(Number(args[0]), Number(args[1]))
                : receiver.substring(Number(args[0]));
            default:
              throw new Error(`Unsupported string method '.${method}()'`);
          }
        }

        if (Array.isArray(receiver)) {
          switch (method) {
            case "size":
              return receiver.length;
            case "contains":
              return receiver.includes(args[0]);
            case "join":
              return receiver.map(String).join(String(args[0] ?? ","));
            default:
              throw new Error(`Unsupported list method '.${method}()'`);
          }
        }

        if (receiver && typeof receiver === "object") {
          if (method === "size") return Object.keys(receiver).length;
          if (method === "get") {
            return (receiver as Record<string, unknown>)[String(args[0] ?? "")];
          }
        }

        throw new Error(`Cannot invoke '.${method}()' on value of type ${typeof receiver}`);
      }

      throw new Error("Invalid function call target.");
    }
  }
}

export function evaluateCelx(
  expression: string,
  context: Record<string, unknown>
): CelxEvalResult {
  const started = performance.now();
  const src = expression.trim();
  if (!src) {
    return { ok: false, error: "Enter a CELx expression to evaluate.", durationMs: 0 };
  }

  try {
    const tokens = tokenize(src);
    const ast = new Parser(tokens).parseExpression();
    const value = evalNode(ast, context);
    const valueType = Array.isArray(value)
      ? "list"
      : value === null
        ? "null"
        : typeof value;

    return {
      ok: true,
      value,
      valueType,
      durationMs: Math.max(0.1, Number((performance.now() - started).toFixed(2))),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "CELx evaluation error.",
      durationMs: Math.max(0.1, Number((performance.now() - started).toFixed(2))),
    };
  }
}

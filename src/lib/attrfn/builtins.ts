/**
 * Implementations of IBM's documented functions for the offline engine.
 * Functions that need the tenant (HTTP, other users, secrets, signing) use a
 * mock response when the learner gives one, and otherwise stop with
 * OfflineCallError so the playground can say "run this on the tenant".
 */
import { hmacSha1, sha256, sha512 } from "./hash";
import { formatTime, parseDuration, parseTimestamp, TIME_GETTERS } from "./time";
import {
  base64ToBytes, bytesToBase64, CelBytes, CelDuration, CelError, CelTimestamp, CelType, celRepr, fromJson, isList, isMap, OfflineCallError,
  toJson, typeOf, type CelMap, type CelValue,
} from "./values";

export interface Env {
  mocks: Record<string, unknown>;
  logs: string[];
  /** Session and cache store for this run only. */
  store: Map<string, CelValue>;
  /** Tenant-backed calls this run needed (mocked or not). */
  calls: string[];
}

const rt = (msg: string) => new CelError(msg, "runtime");
const IBM_EXT = "urn:ietf:params:scim:schemas:extension:ibm:2.0:User";
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (s: string) => bytesToBase64(enc.encode(s));
const unb64 = (s: string) => {
  try { return dec.decode(base64ToBytes(s)); } catch { throw rt("illegal base64 data"); }
};
const toUrl = (b: string) => b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromUrl = (s: string) => { const t = s.replace(/-/g, "+").replace(/_/g, "/"); return t + "=".repeat((4 - (t.length % 4)) % 4); };
const hexOf = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) => {
  if (!/^(?:[0-9a-fA-F]{2})*$/.test(h)) throw rt("invalid hex string");
  return Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
};
const regex = (r: string, flags = "") => {
  try { return new RegExp(r, flags); } catch (e) { throw rt(`error parsing regexp: ${(e as Error).message}`); }
};

/** Go's json.Marshal: map keys sorted, no spaces. */
export function goJson(v: CelValue): string {
  if (v instanceof Map) return `{${[...v.keys()].sort().map((k) => `${JSON.stringify(k)}:${goJson(v.get(k) as CelValue)}`).join(",")}}`;
  if (Array.isArray(v)) return `[${v.map(goJson).join(",")}]`;
  return JSON.stringify(toJson(v));
}

const str = (v: CelValue, fn: string): string => {
  if (typeof v !== "string") throw rt(`no such overload: ${fn}(${typeOf(v)})`);
  return v;
};
const int = (v: CelValue, fn: string): number => {
  if (typeof v !== "bigint") throw rt(`no such overload: ${fn}(${typeOf(v)})`);
  return Number(v);
};

function convertInt(v: CelValue, unsigned: boolean): bigint {
  const name = unsigned ? "uint" : "int";
  let out: bigint;
  if (typeof v === "bigint") out = v;
  else if (typeof v === "number") {
    if (!Number.isFinite(v)) throw rt(`${name} overflow`);
    out = BigInt(Math.trunc(v));
  } else if (typeof v === "string") {
    if (!/^[+-]?\d+$/.test(v)) throw rt(`type conversion error from 'string' to '${name}'`);
    out = BigInt(v);
  } else if (v instanceof CelTimestamp && !unsigned) out = BigInt(Math.floor(v.ms / 1000));
  else throw rt(`type conversion error from '${typeOf(v)}' to '${name}'`);
  if (unsigned && out < BigInt(0)) throw rt("uint overflow");
  return out;
}

/** Global functions. */
export const GLOBALS: Record<string, (a: CelValue[], env: Env) => CelValue> = {
  size: ([x]) => (typeof x === "string" ? BigInt([...x].length) : isList(x) ? BigInt(x.length) : isMap(x) ? BigInt(x.size) : x instanceof CelBytes ? BigInt(x.bytes.length) : (() => { throw rt(`no such overload: size(${typeOf(x)})`); })()),
  stringToJson: ([x]) => {
    try { return fromJson(JSON.parse(str(x, "stringToJson"))); } catch (e) { if (e instanceof CelError) throw e; throw rt("invalid JSON"); }
  },
  jsonToString: ([x]) => goJson(x),
  joinStrings: ([l, sep]) => {
    if (!isList(l)) throw rt("joinStrings expects a list");
    return l.map((x) => (typeof x === "string" ? x : celRepr(x))).join(str(sep, "joinStrings"));
  },
  jsonToFormURLEncoded: ([m, doEnc]) => {
    if (!isMap(m)) throw rt("jsonToFormURLEncoded expects a map");
    const keys = [...m.keys()].sort();
    const val = (x: CelValue) => (typeof x === "string" ? x : celRepr(x));
    if (doEnc === true) {
      const p = new URLSearchParams();
      keys.forEach((k) => p.append(k, val(m.get(k) as CelValue)));
      return p.toString();
    }
    return keys.map((k) => `${k}=${val(m.get(k) as CelValue)}`).join("&");
  },
  has: ([m, k]) => isMap(m) && m.has(str(k, "has")),
  sha256: ([x]) => sha256(str(x, "sha256")),
  sha512: ([x]) => sha512(str(x, "sha512")),
  hmacSha1: ([x, k]) => hmacSha1(str(x, "hmacSha1"), str(k, "hmacSha1")),
  base64ToHex: ([x]) => hexOf(base64ToBytes(str(x, "base64ToHex"))),
  hexToBase64: ([x]) => bytesToBase64(fromHex(str(x, "hexToBase64"))),
  base64URLEncodedToHex: ([x]) => hexOf(base64ToBytes(fromUrl(str(x, "base64URLEncodedToHex")))),
  hexToBase64URLEncoded: ([x]) => toUrl(bytesToBase64(fromHex(str(x, "hexToBase64URLEncoded")))),
  encodeURI: ([x]) => encodeURI(str(x, "encodeURI")),
  decodeURI: ([x]) => { try { return decodeURI(str(x, "decodeURI")); } catch { throw rt("invalid URI escape"); } },
  encodeURIComponent: ([x]) => encodeURIComponent(str(x, "encodeURIComponent")),
  decodeURIComponent: ([x]) => { try { return decodeURIComponent(str(x, "decodeURIComponent")); } catch { throw rt("invalid URI escape"); } },
  genUUID: () => globalThis.crypto.randomUUID(),
  timestamp: ([x]) => (typeof x === "bigint" ? new CelTimestamp(Number(x) * 1000) : x instanceof CelTimestamp ? x : parseTimestamp(str(x, "timestamp"))),
  duration: ([x]) => (x instanceof CelDuration ? x : parseDuration(str(x, "duration"))),
  formatTime: ([t, layout]) => {
    if (!(t instanceof CelTimestamp)) throw rt("formatTime expects a timestamp");
    return formatTime(t, str(layout, "formatTime"));
  },
  int: ([x]) => convertInt(x, false),
  uint: ([x]) => convertInt(x, true),
  double: ([x]) => {
    if (typeof x === "number") return x;
    if (typeof x === "bigint") return Number(x);
    if (typeof x === "string" && x.trim() !== "" && !Number.isNaN(Number(x))) return Number(x);
    throw rt(`type conversion error from '${typeOf(x)}' to 'double'`);
  },
  string: ([x]) => {
    if (typeof x === "string") return x;
    if (typeof x === "boolean") return String(x);
    if (typeof x === "bigint") return x.toString();
    if (typeof x === "number") return String(x);
    if (x instanceof CelBytes) return dec.decode(x.bytes);
    if (x instanceof CelTimestamp || x instanceof CelDuration) return String(toJson(x));
    throw rt(`type conversion error from '${typeOf(x)}' to 'string'`);
  },
  bool: ([x]) => {
    if (typeof x === "boolean") return x;
    const v = str(x, "bool");
    if (["1", "t", "T", "true", "TRUE", "True"].includes(v)) return true;
    if (["0", "f", "F", "false", "FALSE", "False"].includes(v)) return false;
    throw rt("type conversion error from 'string' to 'bool'");
  },
  bytes: ([x]) => (x instanceof CelBytes ? x : new CelBytes(enc.encode(str(x, "bytes")))),
  type: ([x]) => new CelType(typeOf(x)),
  dyn: ([x]) => x,
  debug: ([v, log], env) => {
    env.logs.push(String(typeof log === "string" ? log : celRepr(log)).replaceAll("$value", typeof v === "string" ? v : celRepr(v)));
    return v;
  },
};

const STRING_METHODS: Record<string, (s: string, a: CelValue[]) => CelValue> = {
  contains: (s, [x]) => s.includes(str(x, "contains")),
  startsWith: (s, [x]) => s.startsWith(str(x, "startsWith")),
  endsWith: (s, [x]) => s.endsWith(str(x, "endsWith")),
  matches: (s, [x]) => regex(str(x, "matches"), "u").test(s),
  toUpper: (s) => s.toUpperCase(),
  toLower: (s) => s.toLowerCase(),
  base64Encode: (s) => b64(s),
  base64Decode: (s) => unb64(s),
  base64URLEncode: (s) => toUrl(b64(s)),
  base64URLDecode: (s) => unb64(fromUrl(s)),
  size: (s) => BigInt([...s].length),
  substring: (s, [b, e]) => {
    const cp = [...s];
    const [i, j] = [int(b, "substring"), int(e, "substring")];
    if (i < 0 || j > cp.length || i > j) throw rt(`index out of range: ${i < 0 || i > cp.length ? i : j}`);
    return cp.slice(i, j).join("");
  },
  split: (s, [d]) => (str(d, "split") === "" ? [...s] : s.split(d as string)),
  replaceAll: (s, [o, n]) => s.split(str(o, "replaceAll")).join(str(n, "replaceAll")),
  matchAndReplaceAll: (s, [r, n]) => s.replace(regex(str(r, "matchAndReplaceAll"), "gu"), () => str(n, "matchAndReplaceAll")),
  indexOf: (s, [x]) => BigInt(s.indexOf(str(x, "indexOf"))),
  lastIndexOf: (s, [x]) => BigInt(s.lastIndexOf(str(x, "lastIndexOf"))),
};

const copy = (m: CelMap) => new Map(m);
const MAP_METHODS: Record<string, (m: CelMap, a: CelValue[], env: Env) => CelValue> = {
  size: (m) => BigInt(m.size),
  put: (m, [k, v]) => copy(m).set(str(k, "put"), v),
  putAll: (m, [o]) => { if (!isMap(o)) throw rt("putAll expects a map"); const c = copy(m); o.forEach((v, k) => c.set(k, v)); return c; },
  remove: (m, [k]) => { const c = copy(m); c.delete(str(k, "remove")); return c; },
  removeAll: (m, [l]) => { if (!isList(l)) throw rt("removeAll expects a list"); const c = copy(m); l.forEach((k) => c.delete(String(k))); return c; },
  /** idsuser and requestContext: first value, or "". */
  getValue: (m, [k]) => { const v = m.get(str(k, "getValue")); return v === undefined || v === null ? "" : isList(v) ? (v[0] ?? "") : v; },
  /** All values, or no value (the tenant then reports "No value was found"). */
  getValues: (m, [k]) => { const v = m.get(str(k, "getValues")); return v === undefined ? null : isList(v) ? v : [v]; },
  getCustomValues: (m, [k]) => customValues(m, str(k, "getCustomValues")),
  getCustomValue: (m, [k]) => customValues(m, str(k, "getCustomValue"))[0] ?? "",
  get: () => { throw rt("No such function in 'genericContext' - get, overload -"); },
};

function customValues(user: CelMap, name: string): CelValue[] {
  const ext = user.get(IBM_EXT);
  const attrs = isMap(ext) ? ext.get("customAttributes") : undefined;
  const hit = isList(attrs) ? attrs.find((a) => isMap(a) && a.get("name") === name) : undefined;
  const vals = isMap(hit) ? hit.get("values") : undefined;
  return isList(vals) ? vals : [];
}

/** Member calls on values: "x".toUpper(), [..].flatten(), ts.getHours(), user.getCustomValue(). */
export function callMember(fn: string, recv: CelValue, args: CelValue[], env: Env): CelValue {
  if (typeof recv === "string" && fn in STRING_METHODS) return STRING_METHODS[fn](recv, args);
  if (isList(recv) && fn === "size") return BigInt(recv.length);
  if (isList(recv) && fn === "flatten") return recv.flatMap((x) => (isList(x) ? x : [x]));
  if (recv instanceof CelTimestamp && fn in TIME_GETTERS) return BigInt(TIME_GETTERS[fn](new Date(recv.ms)));
  if (isMap(recv) && fn in MAP_METHODS) return MAP_METHODS[fn](recv, args, env);
  if (isMap(recv) && TENANT_USER_FNS.has(fn)) return tenantCall(`user.${fn}`, env);
  throw rt(`no such overload: ${typeOf(recv)}.${fn}(${args.map(typeOf).join(", ")})`);
}

const TENANT_USER_FNS = new Set(["getManager", "getRoles", "getFIDO2Registrations", "getFIDO2RegistrationByID", "getDynamicGroups"]);
/** Global functions that need the tenant. */
export const TENANT_GLOBALS = new Set(["findUsers", "findUser", "getUser", "createUser", "updateUser"]);

/** A call that needs the tenant: use the learner's mock response or stop. */
export function tenantCall(name: string, env: Env): CelValue {
  env.calls.push(name);
  if (Object.prototype.hasOwnProperty.call(env.mocks, name)) return fromJson(env.mocks[name]);
  throw new OfflineCallError(name);
}

const ok = (extra: Record<string, CelValue> = {}): CelValue => new Map([["result", new Map<string, CelValue>([["isSuccessful", true], ...Object.entries(extra)])]]);
const cacheErr = (msg: string): CelValue => new Map([["error", new Map<string, CelValue>([["messageId", "CSIBU2000E"], ["messageDescription", msg]])]]);

/** session.* and cache.*, simulated per run with IBM's documented result shapes. */
export function callStore(ns: "session" | "cache", fn: string, args: CelValue[], env: Env): CelValue {
  const key = String(args[0] ?? "");
  env.calls.push(`${ns}.${fn}`);
  if (key.length > 16) return cacheErr("The length of the key provided exceeds the character limit of [16].");
  const k = `${ns}:${key}`;
  switch (fn) {
    case "Set": env.store.set(k, args[1] ?? null); return ok();
    case "Exists": return ok({ value: String(env.store.has(k)) });
    case "Delete": env.store.delete(k); return ok();
    case "Get":
    case "GetAndDelete": {
      if (!env.store.has(k)) {
        return new Map([["result", new Map<string, CelValue>([["errorID", "CSIBU2040E"], ["errorMessage", `Failed to get a value from the cache with the key [${key}].`], ["isSuccessful", false]])]]);
      }
      const v = env.store.get(k) as CelValue;
      if (fn === "GetAndDelete") env.store.delete(k);
      return ok({ value: v });
    }
  }
  throw rt(`no such function: ${ns}.${fn}`);
}

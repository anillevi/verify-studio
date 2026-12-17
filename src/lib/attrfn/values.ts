/**
 * Values in IBM Verify attribute functions (Google CEL extended). Ints are bigint
 * and doubles are number, because CEL treats them as different types: on a live
 * tenant `1 == 1.0` is an error, and `"hello".size()` saved into a string
 * attribute comes out as "5.0". Maps are JS Maps (no prototype keys).
 */

export class CelTimestamp {
  constructor(readonly ms: number) {}
}
export class CelDuration {
  /** Nanoseconds. */
  constructor(readonly ns: number) {}
}
export class CelBytes {
  constructor(readonly bytes: Uint8Array) {}
}

/** A type value, as returned by type() and named by int, string, list... */
export class CelType {
  constructor(readonly name: string) {}
}

export type CelMap = Map<string, CelValue>;
export type CelValue =
  | null
  | boolean
  | bigint
  | number
  | string
  | CelValue[]
  | CelMap
  | CelTimestamp
  | CelDuration
  | CelBytes
  | CelType;

export type CelTypeName =
  | "null_type"
  | "bool"
  | "int"
  | "double"
  | "string"
  | "list"
  | "map"
  | "google.protobuf.Timestamp"
  | "google.protobuf.Duration"
  | "bytes"
  | "type";

/** Raised for errors that the tenant reports as CSIBE2754E. */
export class CelError extends Error {
  constructor(
    message: string,
    readonly kind: "syntax" | "check" | "runtime",
    /** 0-based offset into the source, for check and syntax errors. */
    readonly offset?: number
  ) {
    super(message);
  }
}

/** A call the offline engine can't make (HTTP, other users, secrets...). */
export class OfflineCallError extends Error {
  constructor(readonly fn: string) {
    super(`${fn} needs the tenant. Run it on the tenant, or add a mock response for ${fn}.`);
  }
}

export const isMap = (v: unknown): v is CelMap => v instanceof Map;
export const isList = (v: unknown): v is CelValue[] => Array.isArray(v);

/** CEL type name, as `type()` returns it on the tenant. */
export function typeOf(v: CelValue): CelTypeName {
  if (v === null) return "null_type";
  if (typeof v === "boolean") return "bool";
  if (typeof v === "bigint") return "int";
  if (typeof v === "number") return "double";
  if (typeof v === "string") return "string";
  if (Array.isArray(v)) return "list";
  if (v instanceof Map) return "map";
  if (v instanceof CelTimestamp) return "google.protobuf.Timestamp";
  if (v instanceof CelDuration) return "google.protobuf.Duration";
  if (v instanceof CelType) return "type";
  return "bytes";
}

/** JSON (the user object, idsuser, mock responses) to CEL. JSON numbers are doubles, as in cel-go. */
export function fromJson(v: unknown): CelValue {
  if (v === null || v === undefined) return null;
  if (typeof v === "boolean" || typeof v === "string" || typeof v === "bigint") return v;
  if (typeof v === "number") return v;
  if (Array.isArray(v)) return v.map(fromJson);
  if (v instanceof Map || v instanceof CelTimestamp || v instanceof CelDuration || v instanceof CelBytes) return v as CelValue;
  if (typeof v === "object") {
    const m: CelMap = new Map();
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) m.set(k, fromJson(x));
    return m;
  }
  return String(v);
}

/** CEL to plain JSON for display and API bodies. Ints become numbers. */
export function toJson(v: CelValue): unknown {
  if (typeof v === "bigint") return Number(v);
  if (Array.isArray(v)) return v.map(toJson);
  if (v instanceof Map) return Object.fromEntries([...v].map(([k, x]) => [k, toJson(x)]));
  if (v instanceof CelTimestamp) return formatRfc3339(v.ms);
  if (v instanceof CelDuration) return formatDurationSeconds(v.ns);
  if (v instanceof CelBytes) return bytesToBase64(v.bytes);
  if (v instanceof CelType) return v.name;
  return v;
}

/** How the value is written in CEL, for the "raw value" panel. */
export function celRepr(v: CelValue): string {
  if (v === null) return "null";
  if (typeof v === "string") return JSON.stringify(v);
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "number") return Number.isInteger(v) ? v.toFixed(1) : String(v);
  if (typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.map(celRepr).join(", ")}]`;
  if (v instanceof Map) return `{${[...v].map(([k, x]) => `${JSON.stringify(k)}: ${celRepr(x)}`).join(", ")}}`;
  if (v instanceof CelTimestamp) return `timestamp("${formatRfc3339(v.ms)}")`;
  if (v instanceof CelDuration) return `duration("${formatDurationSeconds(v.ns)}")`;
  if (v instanceof CelType) return v.name;
  return `b"${new TextDecoder().decode(v.bytes)}"`;
}

/** Java's Double.toString, which the tenant uses when it turns a number into a string attribute. */
export function javaDouble(n: number): string {
  if (Number.isNaN(n)) return "NaN";
  if (!Number.isFinite(n)) return n > 0 ? "Infinity" : "-Infinity";
  const a = Math.abs(n);
  if (n === 0 || (a >= 1e-3 && a < 1e7)) {
    const s = String(n);
    return s.includes(".") || s.includes("e") ? s : `${s}.0`;
  }
  const [mant, exp] = n.toExponential().split("e");
  return `${mant.includes(".") ? mant : `${mant}.0`}E${Number(exp)}`;
}

/** The text the tenant stores for a value (Java toString semantics: {k=v}, [a, b], 5.0). */
export function javaString(v: CelValue): string {
  if (v === null) return "null";
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return String(v);
  if (typeof v === "bigint") return javaDouble(Number(v));
  if (typeof v === "number") return javaDouble(v);
  if (Array.isArray(v)) return `[${v.map(javaString).join(", ")}]`;
  if (v instanceof Map) return `{${[...v].map(([k, x]) => `${k}=${javaString(x)}`).join(", ")}}`;
  if (v instanceof CelTimestamp) return formatRfc3339(v.ms);
  if (v instanceof CelDuration) return javaDouble(v.ns);
  if (v instanceof CelType) return v.name;
  return bytesToBase64(v.bytes);
}

/** Runtime equality: numbers compare across int and double; other mixed types are unequal. */
export function celEquals(a: CelValue, b: CelValue): boolean {
  if (isNum(a) && isNum(b)) return Number(a) === Number(b);
  if (typeOf(a) !== typeOf(b)) return false;
  if (Array.isArray(a)) return a.length === (b as CelValue[]).length && a.every((x, i) => celEquals(x, (b as CelValue[])[i]));
  if (a instanceof Map) {
    const m = b as CelMap;
    return a.size === m.size && [...a].every(([k, x]) => m.has(k) && celEquals(x, m.get(k) as CelValue));
  }
  if (a instanceof CelTimestamp) return a.ms === (b as CelTimestamp).ms;
  if (a instanceof CelDuration) return a.ns === (b as CelDuration).ns;
  if (a instanceof CelBytes) return bytesToBase64(a.bytes) === bytesToBase64((b as CelBytes).bytes);
  if (a instanceof CelType) return a.name === (b as CelType).name;
  return a === b;
}

export const isNum = (v: unknown): v is bigint | number => typeof v === "bigint" || typeof v === "number";

export function formatRfc3339(ms: number): string {
  const iso = new Date(ms).toISOString();
  return ms % 1000 === 0 ? iso.replace(".000Z", "Z") : iso;
}

/** A duration as cel-go prints it: seconds with an "s" suffix ("5400s", "60.1s"). */
export function formatDurationSeconds(ns: number): string {
  const s = ns / 1e9;
  return `${Number.isInteger(s) ? s : Number(s.toFixed(9))}s`;
}

export function bytesToBase64(b: Uint8Array): string {
  let bin = "";
  b.forEach((x) => (bin += String.fromCharCode(x)));
  return btoa(bin);
}

export function base64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

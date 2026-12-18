/**
 * Minimal JSON Schema check for MCP tool arguments and results. It covers the subset
 * the tool catalogue uses (type, required, additionalProperties: false, minimum/maximum,
 * minLength/maxLength), so no dependency is needed. MCP 2025-11-25 says bad input is a
 * Tool Execution Error (isError: true) with feedback the model can act on.
 */
import type { JsonSchema } from "@/lib/mcp/tools";

function typeOf(v: unknown): string {
  if (Array.isArray(v)) return "array";
  if (v === null) return "null";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

function fits(expected: JsonSchema["type"], actual: string): boolean {
  return expected === actual || (expected === "number" && actual === "integer");
}

export function validateJson(value: unknown, schema: JsonSchema, at = ""): string[] {
  const where = at || "arguments";
  const t = typeOf(value);
  if (!fits(schema.type, t)) return [`${where} must be ${schema.type === "integer" ? "a whole number" : `a ${schema.type}`}, not ${t}.`];
  const errs: string[] = [];
  if (schema.type === "object" && value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    for (const k of schema.required ?? []) if (o[k] === undefined) errs.push(`${at ? `${at}.` : ""}${k} is required.`);
    for (const [k, v] of Object.entries(o)) {
      const sub = schema.properties?.[k];
      if (!sub) {
        if (schema.additionalProperties === false) {
          const known = Object.keys(schema.properties ?? {});
          errs.push(`Unknown argument '${k}'.${known.length ? ` Allowed: ${known.join(", ")}.` : " This tool takes no arguments."}`);
        }
        continue;
      }
      if (v === undefined) continue;
      errs.push(...validateJson(v, sub, at ? `${at}.${k}` : k));
    }
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) errs.push(`${where} must be at least ${schema.minimum}.`);
    if (schema.maximum !== undefined && value > schema.maximum) errs.push(`${where} must be at most ${schema.maximum}.`);
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.trim().length < schema.minLength) errs.push(`${where} must not be empty.`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errs.push(`${where} is longer than ${schema.maxLength} characters.`);
  }
  return errs;
}

/** Plain-English reading of a parsed SCIM filter, for the filter tutor. */
import type { ScimFilterNode } from "@/lib/directory/scim-filter";
import { scimLiteral } from "@/lib/directory/scim-filter";

const OP_WORDS: Record<string, string> = {
  eq: "is",
  ne: "is not",
  co: "contains",
  sw: "starts with",
  ew: "ends with",
  gt: "is after",
  ge: "is at least",
  lt: "is before",
  le: "is at most",
};

function attrName(attr: string): string {
  if (attr.startsWith("urn:")) return attr.slice(attr.lastIndexOf(":") + 1);
  return attr;
}

export function describeScimFilter(n: ScimFilterNode, parent?: "and" | "or"): string {
  if (n.type === "compare") {
    if (n.op === "pr") return `${attrName(n.attr)} has a value`;
    return `${attrName(n.attr)} ${OP_WORDS[n.op]} ${scimLiteral(n.value ?? null)}`;
  }
  if (n.type === "not") return `NOT (${describeScimFilter(n.expr)})`;
  const word = n.op === "and" ? "AND" : "OR";
  const s = `${describeScimFilter(n.left, n.op)} ${word} ${describeScimFilter(n.right, n.op)}`;
  return parent === "and" && n.op === "or" ? `(${s})` : s;
}

/**
 * Which expressions may run on a live tenant's preview: pure functions only.
 * Shared by the server route (enforced) and the UI (explains before you click).
 */
import { callEffects, parseExpression } from "./run";

export const MAX_EXPRESSION = 4000;

export interface PreviewGate {
  ok: boolean;
  messageId?: string;
  message?: string;
  /** The calls that were refused. */
  refused?: string[];
}

/** Live-tenant gate. The practice tenant skips it (its preview is the offline engine). */
export function gateLivePreviewClient(expression: string): PreviewGate {
  if (expression.length > MAX_EXPRESSION) return { ok: false, messageId: "VS_ATTRFN_TOO_LONG", message: `Keep expressions under ${MAX_EXPRESSION} characters.` };
  const parsed = parseExpression(expression);
  if (!parsed.ast) {
    return { ok: false, messageId: "VS_ATTRFN_UNPARSED", message: "Fix the syntax error first. Only expressions that can be checked are sent to a live tenant." };
  }
  const refused = callEffects(parsed.ast).filter((c) => c.effect !== "pure").map((c) => `${c.name} (${c.effect === "unknown" ? "not in IBM's function list" : c.effect})`);
  if (refused.length) {
    return {
      ok: false,
      messageId: "VS_ATTRFN_NOT_READ_ONLY",
      message: "Only pure functions run on a live tenant from here. Calls out, writes, secrets, signing and other users' data are refused.",
      refused: [...new Set(refused)],
    };
  }
  return { ok: true };
}


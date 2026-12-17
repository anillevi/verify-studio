/** Shared by the Flow Linter routes. */

/** Documented: GET /v1.0/config/models (readFlows or manageFlows). */
export const FLOW_LIST_PATH = "/v1.0/config/models";

interface VerifyErr {
  status?: number;
  messageId?: string;
  messageDescription?: string;
}

/** A tenant without the Flow designer feature answers 403 "not subscribed to this feature" (seen live). */
export function flowErrorBody(e: unknown) {
  const err = (e ?? {}) as VerifyErr;
  const text = String(err.messageDescription ?? e);
  const notSubscribed = /not subscribed/i.test(text);
  return {
    status: err.status ?? 500,
    body: {
      messageId: err.messageId ?? "VS_FLOWS_ERROR",
      messageDescription: text,
      hint: notSubscribed
        ? "Flow designer isn't enabled on this tenant. You can still lint an exported file, or practise on the practice tenant."
        : err.status === 403
          ? "The API client needs readFlows (or manageFlows)."
          : undefined,
      notSubscribed,
    },
  };
}

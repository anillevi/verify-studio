import { describe, expect, it } from "vitest";
import { redactEventData } from "./redact";
import { explainEvent, groupEvents } from "./explain";
import { buildEventQuery, describeCall } from "./query";
import { parseQuotedList, quotedList } from "./catalog";
import { getSandboxState, loadSandboxScenario } from "@/lib/server/sandbox/state";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { runChecks } from "@/lib/server/learning/checks";
import { LAB_ANSWER } from "@/lib/server/sandbox/events-lab";

type J = Record<string, unknown>;
const JWT = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4eHh4eHgifQ.c2lnbmF0dXJlc2lnbmF0dXJl";

describe("event redaction", () => {
  it("drops tokens, hashes and session ids, and masks JWTs in values", () => {
    const r = redactEventData({ id_token: JWT, at_hash: "h", sessionid: "s", client_name: "app", nested: { samlassertion: "<x/>", note: `bearer ${JWT}` } });
    expect(r.data).toEqual({ client_name: "app", nested: { note: "bearer (token hidden by Verify Studio)" } });
    expect(r.removed).toEqual(["(token in a value)", "at_hash", "id_token", "samlassertion", "sessionid"]);
    expect(JSON.stringify(r.data)).not.toMatch(/eyJ/);
  });
});

describe("explaining events", () => {
  it("management: who did what, from performedby_type", () => {
    const e = explainEvent({ id: "1", event_type: "management", time: 1, data: { resource: "entitlement", action: "revoked", result: "success", performedby_type: "api", performedby_clientname: "hr-sync", entitlementname: "CRM" } });
    expect(e.summary).toBe('An API client (hr-sync) revoked entitlement "CRM".');
    expect(e.meaning).toContain("Entitlement: granted, revoked");
    expect(e.actor).toEqual({ type: "api", name: "hr-sync" });
  });
  it("sso failure: cause and IBM message id; UNKNOWN user is ignored", () => {
    const e = explainEvent({ event_type: "sso", data: { subtype: "oidc", result: "failure", username: "UNKNOWN", applicationname: "Portal", cause: "CSIAQ0155E The requested OAuth 2.0 Client could not be authenticated." } });
    expect(e.summary).toBe("A user was sent to Portal over oidc and it failed. Cause: CSIAQ0155E The requested OAuth 2.0 Client could not be authenticated.");
    expect(e.messageId).toBe("CSIAQ0155E");
  });
  it("token and authentication events read naturally and never carry the token", () => {
    const t = explainEvent({ event_type: "token", data: { action: "issued", token_type: "access_token id_token", client_name: "WebUI", grant_type: "authorization_code", id_token: JWT } });
    expect(t.summary).toBe("Access_token + id_token issued to WebUI (authorization_code).");
    expect(t.hidden).toContain("id_token");
    const a = explainEvent({ event_type: "authentication", data: { subtype: "user_password", action: "login", result: "success", username: "u@x" } });
    expect(a.summary).toBe("u@x signed in with Cloud Directory or LDAP pass-through password.");
    expect(groupEvents([t, a, t]).map((g) => g.count)).toEqual([2, 1]);
  });
});

describe("events query", () => {
  it("quotes lists the way IBM documents, and warns when resource can't apply", () => {
    expect(quotedList(["management", "bad value", "sso"])).toBe('"management","sso"');
    expect(parseQuotedList('\\"management\\",\\"sso\\"')).toEqual(["management", "sso"]);
    const { qs, warnings } = buildEventQuery({ types: ["sso"], resources: ["entitlement"], filterValues: [], fromMs: 1, toMs: 2, size: 99999, sortOrder: "desc" });
    expect(qs.get("event_type")).toBe('"sso"');
    expect(qs.get("size")).toBe("1000");
    expect(warnings).toHaveLength(1);
    expect(describeCall(qs)).toBe('GET /v1.0/events?from=1&to=2&size=1000&sort_order=desc&event_type="sso"&resource="entitlement"');
  });
});

describe("who-removed-access lab", () => {
  const failed = () => runChecks("lab-who-removed-access")!.results.filter((r) => !r.passed).map((r) => r.id).sort();
  const events = (qs: string) => (((handleSandboxRequest("GET", `/v1.0/events?${qs}`, "").data as J).response as J).events as J).events as J[];
  it("default types hide token noise; management + entitlement finds the change", () => {
    loadSandboxScenario("who-removed-access");
    expect(failed()).toEqual(["ev-actor", "ev-change", "ev-filtered"]);
    const now = Date.now();
    const def = events(`from=${now - 48 * 3600e3}&to=${now}`).filter((e) => String(e.id).startsWith("evt-lab-"));
    expect(def.some((e) => e.event_type === "token")).toBe(false);
    const hit = events(`from=${now - 48 * 3600e3}&to=${now}&event_type=${encodeURIComponent('"management"')}&resource=${encodeURIComponent('"entitlement"')}`);
    expect(hit.filter((e) => String(e.id).startsWith("evt-lab-")).map((e) => e.id)).toEqual(["evt-lab-revoke"]);
    expect(failed()).toEqual(["ev-actor", "ev-change"]);
    const ex = explainEvent(hit.find((e) => e.id === "evt-lab-revoke")!);
    expect(ex.actor?.type).toBe("api");
    getSandboxState().eventsLab.answers = { actor: "admin-elena", change: LAB_ANSWER.change };
    expect(failed()).toEqual(["ev-actor"]);
    getSandboxState().eventsLab.answers = { ...LAB_ANSWER };
    expect(failed()).toEqual([]);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/verify-client", () => ({
  verifyApiRequest: vi.fn(async (_t: string, _p: string, init?: { method?: string }) => ({ data: init?.method === "PUT" ? {} : { name: "vs-learn-x", sourceType: "static", datatype: "string" } })),
}));
vi.mock("@/lib/server/safe-mode", () => ({ isTenantWritable: () => writable, safeModeBlockedPayload: () => ({ status: 423, messageId: "VS_SAFE_MODE", messageDescription: "locked" }) }));
let writable = true;

import { POST } from "@/app/api/verify/attribute-functions/save/route";
import { __resetLearningSessionsForTests, startSession, updateSession } from "@/lib/server/learning/session";
import { verifyApiRequest } from "@/lib/server/verify-client";

const save = (id: string, expression = 'user.name.givenName.toUpper()') =>
  POST(new Request("http://x/api", { method: "POST", body: JSON.stringify({ tenantId: "live-t", id, expression, datatype: "string" }) }));

describe("attribute-functions/save on a live tenant", () => {
  beforeEach(() => {
    __resetLearningSessionsForTests();
    writable = true;
    vi.mocked(verifyApiRequest).mockClear();
    const s = startSession({ itemId: "lab-attrfn-claim", tenantId: "live-t", tenantLabel: "Live" });
    updateSession(s.id, (x) => void x.seeded.push({ kind: "attribute", id: "lab-attr", name: "vs-learn-lab-attrfn-claim-1", role: "dept" }));
  });

  it("refuses attributes no open lab planted, without calling the tenant", async () => {
    const r = await save("real-attr");
    expect(r.status).toBe(403);
    expect((await r.json()).messageId).toBe("VS_ATTRFN_LIVE_SAVE_DISABLED");
    expect(verifyApiRequest).not.toHaveBeenCalled();
  });

  it("refuses expressions that call out, and saves when writes are unlocked", async () => {
    expect((await save("lab-attr", 'hc.GetAsJson("https://x.example", {})')).status).toBe(422);
    writable = false;
    expect((await save("lab-attr")).status).toBe(423);
    writable = true;
    const ok = await save("lab-attr");
    expect(ok.status).toBe(200);
    expect(vi.mocked(verifyApiRequest).mock.calls.map((c) => c[2]?.method ?? "GET")).toEqual(["GET", "PUT"]);
  });
});

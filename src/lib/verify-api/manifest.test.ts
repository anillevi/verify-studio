import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { buildPath, endpointLabel, listEndpoints, VERIFY_API } from "@/lib/verify-api/manifest";

describe("Verify API manifest", () => {
  it("has well-formed entries", () => {
    for (const e of listEndpoints()) {
      expect(e.path.startsWith("/")).toBe(true);
      expect(e.docUrl.startsWith("https://docs.verify.ibm.com/")).toBe(true);
      if (e.status === "verified") expect(e.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("ids match their keys", () => {
    for (const [k, v] of Object.entries(VERIFY_API)) expect(v.id).toBe(k);
  });

  it("builds paths with encoded params", () => {
    expect(buildPath("appGrantDelete", { gid: "a/b" })).toBe("/v1.0/appgrants/a%2Fb");
    expect(() => buildPath("appGrantDelete")).toThrow();
    expect(endpointLabel("accessPoliciesList")).toBe("GET /v5.0/policyvault/accesspolicy");
  });

  it("source code no longer references known-wrong Verify paths", () => {
    const wrong = ["/v5.0/policy/auth", "/v1.0/functions\"", "/v1.0/endpoint/default/grants"];
    const root = path.resolve(__dirname, "../..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, f.name);
        if (f.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f.name) && !f.name.endsWith(".test.ts")) {
          const s = fs.readFileSync(p, "utf8");
          for (const w of wrong) if (s.includes(w)) offenders.push(`${path.relative(root, p)}: ${w}`);
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});

import { explainCall } from "./manifest";

describe("explainCall", () => {
  it("matches templated paths, labels, full URLs and query strings", () => {
    expect(explainCall("DELETE /v1.0/applications/abc-123")?.id).toBe("applicationDelete");
    expect(explainCall("GET", "/v1.0/applications?limit=100")?.id).toBe("applicationsList");
    expect(explainCall("GET https://t.verify.ibm.com/v2.0/Users?count=5")?.id).toBe("scimUsers");
    expect(explainCall("DELETE /v1.0/appgrants/g1")?.id).toBe("appGrantDelete");
  });

  it("returns undefined for calls outside the manifest", () => {
    expect(explainCall("GET /v9.9/nothing")).toBeUndefined();
    expect(explainCall("garbage")).toBeUndefined();
    expect(explainCall("POST /v1.0/applications/abc")).toBeUndefined();
  });
});

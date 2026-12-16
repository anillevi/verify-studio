import { expect, test } from "@playwright/test";

/**
 * Security regression tests against the running local server.
 * These never mutate a live tenant: write attempts use non-existent ids and
 * are expected to be rejected before reaching IBM Verify.
 */

test.describe("local API guard", () => {
  test("a malicious website cannot call the local API (CSRF)", async ({ page, request }) => {
    // Simulate a third-party page: serve HTML from a different origin and try to POST.
    await page.route("https://evil.example/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html><body>evil</body></html>" })
    );
    await page.goto("https://evil.example/");
    const result = await page.evaluate(async () => {
      const out: Record<string, string> = {};
      // 1) JSON POST → requires CORS preflight → blocked by the browser or guard.
      try {
        const r = await fetch("http://127.0.0.1:10100/api/tenants", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: "pwned", tenantUrl: "acme.verify.ibm.com", clientId: "x", clientSecret: "y" }),
        });
        out.json = String(r.status);
      } catch (e) {
        out.json = "blocked:" + (e as Error).name;
      }
      // 2) "simple" text/plain POST → no preflight; must be rejected by the guard (415/403).
      try {
        const r = await fetch("http://127.0.0.1:10100/api/safe-mode", {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain" },
          body: JSON.stringify({ tenantId: "x", action: "unlock", reason: "pwn" }),
        });
        out.simple = r.type; // opaque — status hidden from attacker
      } catch (e) {
        out.simple = "blocked:" + (e as Error).name;
      }
      return out;
    });
    expect(result.json).not.toBe("201");
    // Verify server-side that no tenant called "pwned" was created.
    const list = await request.get("/api/tenants");
    const body = await list.json();
    expect(JSON.stringify(body)).not.toContain("pwned");
  });

  test("cross-origin requests are rejected by the server", async ({ request }) => {
    const res = await request.post("/api/tenants", {
      headers: { Origin: "https://evil.example", "Sec-Fetch-Site": "cross-site" },
      data: { label: "x" },
    });
    expect(res.status()).toBe(403);
  });

  test("non-browser writes need the local token", async ({ request }) => {
    const res = await request.post("/api/mcp", {
      headers: { Origin: "" },
      data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect([401, 403]).toContain(res.status());
  });

  test("tenant URLs outside IBM Verify are refused", async ({ request }) => {
    const res = await request.post("/api/verify/test-connection", {
      headers: { Origin: "http://127.0.0.1:10100" },
      data: { tenantUrl: "https://evil.example.com", clientId: "a", clientSecret: "b" },
    });
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.error.messageId).toBe("TENANT_URL_NOT_ALLOWED");
  });
});

test.describe("server-side Safe Mode", () => {
  test("live tenants are read-only and a forged header cannot bypass it", async ({ request }) => {
    const tenants = (await (await request.get("/api/tenants")).json()).tenants as { id: string }[];
    test.skip(tenants.length === 0, "No live tenant configured");
    const tid = tenants[0].id;
    const status = await (await request.get(`/api/safe-mode?tenantId=${tid}`)).json();
    test.skip(status.readOnly === false, "Tenant currently unlocked by a user");
    const variants: Record<string, string>[] = [{}, { "x-verify-safe-mode": "false" }];
    for (const headers of variants) {
      const res = await request.delete(`/api/verify/applications/does-not-exist-e2e?tenantId=${tid}`, {
        headers: { Origin: "http://127.0.0.1:10100", ...headers },
      });
      expect(res.status()).toBe(403);
      expect((await res.json()).messageId).toBe("SAFE_MODE_READ_ONLY");
    }
  });

  test("Demo Mode is never blocked", async ({ request }) => {
    const res = await request.delete("/api/verify/applications/nope?tenantId=__demo__&demoMode=true", {
      headers: { Origin: "http://127.0.0.1:10100" },
    });
    expect(res.status()).not.toBe(403);
  });
});

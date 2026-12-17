import { beforeEach, describe, expect, it } from "vitest";
import { loadSandboxScenario } from "@/lib/server/sandbox/state";
import { handleSandboxRequest } from "@/lib/server/sandbox/fake-verify-api";
import { runChecks } from "@/lib/server/learning/checks";
import { BROKEN_LOGIN, LOGIN_PAGE, MASTER_LOGIN, multipartFilePart, PARTNER_THEME, STYLE_PAGE, TEAM_BRANDING } from "@/lib/server/sandbox/themes";
import { readZip } from "@/lib/themes/zip";
import { multipartFile } from "@/lib/server/themes";

const put = (theme: string, p: string, text: string) => {
  const mp = multipartFile(p.split("/").pop()!, text);
  return handleSandboxRequest("PUT", `/v1.0/branding/themes/${theme}/${p}`, mp.body);
};
const get = (theme: string, p: string) => handleSandboxRequest("GET", `/v1.0/branding/themes/${theme}/${p}`);
const failed = (item: string) => runChecks(item)!.results.filter((r) => !r.passed).map((r) => r.id);

describe("practice-tenant themes", () => {
  beforeEach(() => loadSandboxScenario("healthy"));

  it("lists, serves files and falls back to master", () => {
    const list = handleSandboxRequest("GET", "/v1.0/branding/themes").data as { themeRegistrations: { id: string }[] };
    expect(list.themeRegistrations.map((t) => t.id)).toEqual(["default", PARTNER_THEME]);
    expect(get("default", LOGIN_PAGE).data).toBe(MASTER_LOGIN);
    expect(get("nope", LOGIN_PAGE).status).toBe(404);
    expect(handleSandboxRequest("GET", `/v1.0/branding/themes/default?customized_only=true`).status).toBe(404);
  });

  it("saves via multipart 'file' (CSS with -- custom properties survives) and refuses master", async () => {
    const css = ":root{--brand:#0f62fe}\n--not-a-boundary\n";
    expect(put("default", STYLE_PAGE, css).status).toBe(204);
    expect(get("default", STYLE_PAGE).data).toBe(css);
    expect(put("master", STYLE_PAGE, css).status).toBe(403);
    const zip = handleSandboxRequest("GET", `/v1.0/branding/themes/default?customized_only=true`).data as Uint8Array;
    expect((await readZip(zip)).map((e) => e.path)).toEqual([`templates/${STYLE_PAGE}`]);
    expect(handleSandboxRequest("DELETE", `/v1.0/branding/themes/default/${STYLE_PAGE}`).status).toBe(204);
    expect(get("default", STYLE_PAGE).data).not.toBe(css);
  });

  it("multipart parser needs the field", () => {
    expect(multipartFilePart("--b\r\nContent-Disposition: form-data; name=\"other\"\r\n\r\nx\r\n--b--")).toBeUndefined();
  });
});

describe("branding labs", () => {
  it("contrast lab: passes a darker brand, fails deleting the rule", () => {
    loadSandboxScenario("theme-contrast");
    expect(failed("lab-theme-contrast")).toEqual(expect.arrayContaining(["theme-contrast-passes", "theme-contrast-saved"]));
    put(PARTNER_THEME, STYLE_PAGE, "/* removed */");
    expect(failed("lab-theme-contrast")).toEqual(["theme-contrast-kept-brand"]);
    put(PARTNER_THEME, STYLE_PAGE, ".login-main button { background-color: #0f62fe; color: #ffffff; }");
    expect(runChecks("lab-theme-contrast")!.passed).toBe(true);
  });

  it("login lab: needs widget gone, IBM bits back and the team line kept", () => {
    loadSandboxScenario("theme-broken-login");
    expect(failed("lab-theme-login")).toEqual(expect.arrayContaining(["theme-login-no-third-party", "theme-login-works", "theme-login-saved"]));
    put("default", LOGIN_PAGE, MASTER_LOGIN);
    expect(failed("lab-theme-login")).toEqual(["theme-login-not-reset"]);
    const half = BROKEN_LOGIN.replace(/\s*<!-- ChatAssist[\s\S]*?<\/script>/, "");
    put("default", LOGIN_PAGE, half);
    expect(failed("lab-theme-login")).toEqual(["theme-login-works"]);
    const fixed = MASTER_LOGIN.replace("        @PAGE_FOOTER@", `        ${TEAM_BRANDING}\n        @PAGE_FOOTER@`);
    put("default", LOGIN_PAGE, fixed);
    expect(runChecks("lab-theme-login")!.passed).toBe(true);
  });
});

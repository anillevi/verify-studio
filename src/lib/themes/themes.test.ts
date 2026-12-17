import { describe, expect, it } from "vitest";
import { crc32, readZip, writeZip, ZipError } from "./zip";
import { fromEntries, parseLabels, singleFile, templateKey, STYLE_FILE } from "./package";
import { contrastRatio, parseColor } from "./contrast";
import { lintTheme } from "./engine";
import { THEME_RULES } from "./rules";
import { applyBrand, BRAND_PRESETS, buildPreviewDoc, PREVIEW_CSP } from "@/lib/theme-studio";
import { MASTER_LOGIN } from "./sample-pages";

const LOGIN = "authentication/login/cloud_directory/user_login/default/cloud_directory_login.html";
const enc = new TextEncoder();
const ids = (text: string, path = LOGIN) => lintTheme(singleFile(path, text)).findings.map((f) => f.ruleId);

describe("zip", () => {
  it("round-trips stored entries and checks CRCs", async () => {
    const z = writeZip([{ path: "templates/a.css", bytes: enc.encode("body{}") }]);
    const out = await readZip(z);
    expect(out.map((e) => e.path)).toEqual(["templates/a.css"]);
    expect(new TextDecoder().decode(out[0].bytes)).toBe("body{}");
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
  });
  it("refuses traversal and junk", async () => {
    await expect(readZip(writeZip([{ path: "../evil", bytes: enc.encode("x") }]))).rejects.toBeInstanceOf(ZipError);
    await expect(readZip(enc.encode("not a zip"))).rejects.toBeInstanceOf(ZipError);
  });
});

describe("package", () => {
  it("maps locale folders to template keys", () => {
    expect(templateKey(LOGIN)).toEqual({ key: LOGIN.replace("/default/", "/{locale}/"), locale: "default" });
    expect(templateKey(STYLE_FILE).locale).toBe("default");
  });
  it("flags stray entries", () => {
    const p = fromEntries([
      { path: "templates/" + STYLE_FILE, bytes: enc.encode("") },
      { path: "__MACOSX/._x", bytes: enc.encode("") },
      { path: "theme/templates/x.css", bytes: enc.encode("") },
    ]);
    expect(p.files).toHaveLength(1);
    expect(p.stray).toHaveLength(2);
  });
  it("parses $KEY$=value labels", () => {
    expect(parseLabels("$A$=one\n# c\n$B_C$=two=2").get("B_C")).toBe("two=2");
  });
});

describe("contrast", () => {
  it("matches WCAG reference values", () => {
    expect(contrastRatio("#000", "#fff")).toBe(21);
    expect(contrastRatio("#fff", "#0f62fe")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#fff", "#7fb3ff")).toBeLessThan(4.5);
    expect(parseColor("rgb(255, 0, 0)")).toEqual([255, 0, 0]);
  });
});

describe("rules", () => {
  it("every rule has a source, fix and unique id", () => {
    const seen = new Set<string>();
    for (const r of THEME_RULES) {
      expect(r.sources.length, r.id).toBeGreaterThan(0);
      expect(r.fix.length, r.id).toBeGreaterThan(10);
      expect(seen.has(r.id), r.id).toBe(false);
      seen.add(r.id);
    }
  });
  it("an IBM-shaped login page raises nothing", () => {
    expect(ids(MASTER_LOGIN)).toEqual([]);
  });
  it("catches the broken-login mistakes", () => {
    const bad = MASTER_LOGIN.replace(`content="@ERROR_MESSAGE@"`, `content=""`)
      .replace(`<script type="text/javascript" src="/authsvc/mtfim/sps/static/v1/basicldapuser_login.js"></script>`, "")
      .replace("</body>", `<script src="https://cdn.example/x.js"></script><iframe src="https://x"></iframe><img src="a.png"></body>`)
      .replace('action=""', 'action="https://evil.example/c"')
      .replace("$LOGIN_BUTTON$", "$LOGIN_BUTON$")
      .replace("initial-scale=1.0", "initial-scale=1.0, user-scalable=no");
    expect(new Set(ids(bad))).toEqual(new Set(["THEME-R01", "THEME-R02", "THEME-R03", "THEME-S01", "THEME-S02", "THEME-S04", "THEME-A03", "THEME-A04"]));
    const r = lintTheme(singleFile(LOGIN, bad));
    expect(r.score).toBeLessThanOrEqual(69);
    expect(r.ready).toBe(false);
  });
  it("flags a lost lang only where IBM's page has one", () => {
    const consent = "authentication/consent/default/consent_collection.html";
    expect(ids("<html><body></body></html>", consent)).toContain("THEME-A02");
    expect(ids('<html lang="en"><body></body></html>', consent)).not.toContain("THEME-A02");
    expect(ids(MASTER_LOGIN)).not.toContain("THEME-A02");
  });
  it("pinned scripts and tenant forms pass", () => {
    const ok = MASTER_LOGIN.replace("</body>", `<script src="https://cdn.example/x.js" integrity="sha384-abc"></script></body>`);
    expect(ids(ok)).toEqual([]);
  });
  it("checks CSS contrast and focus outlines", () => {
    expect(ids(".login-main button{background-color:#7fb3ff;color:#fff}", STYLE_FILE)).toEqual(["THEME-A01"]);
    expect(ids(".login-main button{background-color:#0f62fe;color:#fff}", STYLE_FILE)).toEqual([]);
    expect(ids("button:focus{outline:none}", STYLE_FILE)).toEqual(["THEME-A05"]);
    expect(ids("button:focus{outline:none;box-shadow:0 0 0 2px #0f62fe}", STYLE_FILE)).toEqual([]);
  });
  it("flags wrong paths and locales", () => {
    expect(ids("x", "common/styles.css")).toEqual(["THEME-P02"]);
    expect(ids(MASTER_LOGIN, LOGIN.replace("/default/", "/en-US/"))).toEqual(["THEME-P03"]);
  });
});

describe("brand helper and preview", () => {
  it("replaces its own block and keeps the rest", () => {
    const once = applyBrand("/* mine */\n.x{}", BRAND_PRESETS[0].tokens);
    const twice = applyBrand(once, BRAND_PRESETS[1].tokens);
    expect(twice).toContain(".x{}");
    expect(twice.match(/Verify Studio brand: start/g)).toHaveLength(1);
    expect(twice).toContain(BRAND_PRESETS[1].tokens.primary);
    expect(ids(twice, STYLE_FILE)).toEqual([]);
  });
  it("every preset passes AA", () => {
    for (const p of BRAND_PRESETS) expect(ids(applyBrand("", p.tokens), STYLE_FILE), p.id).toEqual([]);
  });
  it("strips everything that could run or load, and adds the CSP first", () => {
    const doc = buildPreviewDoc({
      html: `<html><head><link rel="stylesheet" href="https://x/a.css"><meta http-equiv="refresh" content="0;url=https://x"></head><body onload="x()"><script>alert(1)</script><script src="https://x/y.js"></script><iframe src="https://x"></iframe><img src="https://x/t.png" alt="t"><button onclick="go()">$LOGIN_BUTTON$</button>@ERROR_MESSAGE@</body></html>`,
      css: "</style><script>alert(2)</script>",
      labels: "$LOGIN_BUTTON$=Sign in",
      error: "<b>bad</b>",
    });
    expect(doc).not.toMatch(/<script|<iframe|<link|onload|onclick|https:\/\/x\/t\.png|http-equiv="refresh"/i);
    expect(doc).toContain(`content="${PREVIEW_CSP}"`);
    expect(doc.indexOf("Content-Security-Policy")).toBeLessThan(doc.indexOf("<style>"));
    expect(doc).toContain("Sign in");
    expect(doc).toContain("&lt;b&gt;bad");
    expect(PREVIEW_CSP).toContain("default-src 'none'");
    expect(PREVIEW_CSP).not.toContain("script-src");
  });
});

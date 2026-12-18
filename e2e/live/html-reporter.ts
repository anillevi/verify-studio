/**
 * Playwright reporter: one self-contained HTML file listing every module, test and
 * Verify call (method, URL, status, timing, request/response headers and bodies).
 * Calls come from the "verify-calls" attachment added by e2e/live/fixtures.ts; they are
 * already masked by the server (src/lib/server/call-log.ts). No dependencies.
 *
 * Output: VS_LIVE_REPORT (default live-report/index.html).
 */
import fs from "node:fs";
import path from "node:path";
import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

interface Call {
  seq: number;
  at: string;
  method: string;
  url: string;
  status: number;
  ms: number;
  requestHeaders: Record<string, string>;
  requestBody?: string;
  responseHeaders: Record<string, string>;
  responseBody?: string;
  error?: string;
}

interface Row {
  module: string;
  file: string;
  title: string;
  status: TestResult["status"];
  ms: number;
  error?: string;
  calls: Call[];
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");

function headersTable(h: Record<string, string>) {
  const rows = Object.entries(h)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`)
    .join("");
  return rows ? `<table class="hdr">${rows}</table>` : `<p class="muted">none</p>`;
}

function body(b?: string) {
  return b ? `<pre>${esc(b)}</pre>` : `<p class="muted">no body</p>`;
}

function statusClass(n: number) {
  if (n === 0) return "s-err";
  if (n < 300) return "s-ok";
  if (n < 400) return "s-redir";
  if (n < 500) return "s-warn";
  return "s-err";
}

export default class LiveHtmlReporter implements Reporter {
  private rows: Row[] = [];
  private started = Date.now();

  onTestEnd(test: TestCase, result: TestResult) {
    const att = result.attachments.find((a) => a.name === "verify-calls");
    let calls: Call[] = [];
    if (att?.body) {
      try {
        calls = JSON.parse(att.body.toString("utf8")) as Call[];
      } catch {
        /* ignore */
      }
    }
    const titles = test.titlePath().filter(Boolean);
    // titlePath: ["", project, file, describe..., title]
    const file = path.basename(test.location.file);
    const describe = titles.slice(3, -1).join(" › ");
    this.rows.push({
      module: describe || file,
      file,
      title: test.title,
      status: result.status,
      ms: result.duration,
      error: result.errors.map((e) => stripAnsi(e.message ?? String(e.value ?? ""))).join("\n\n") || undefined,
      calls,
    });
  }

  async onEnd(result: FullResult) {
    const out = process.env.VS_LIVE_REPORT || path.join("live-report", "index.html");
    fs.mkdirSync(path.dirname(out), { recursive: true });

    const tenant = process.env.VS_LIVE_TENANT ?? "";
    const total = this.rows.length;
    const by = (s: string) => this.rows.filter((r) => r.status === s).length;
    const allCalls = this.rows.flatMap((r) => r.calls);
    const writes = allCalls.filter((c) => c.method !== "GET" && c.method !== "HEAD").length;

    const modules = new Map<string, Row[]>();
    for (const r of this.rows) modules.set(r.module, [...(modules.get(r.module) ?? []), r]);

    const moduleHtml = [...modules.entries()]
      .map(([mod, rows], mi) => {
        const failed = rows.some((r) => r.status === "failed" || r.status === "timedOut");
        const tests = rows
          .map((r, ti) => {
            const callsHtml = r.calls
              .map(
                (c) => `
<details class="call">
  <summary><span class="m m-${esc(c.method)}">${esc(c.method)}</span> <span class="${statusClass(c.status)}">${c.status || "ERR"}</span> <code>${esc(c.url)}</code> <span class="muted">${c.ms} ms · #${c.seq}</span></summary>
  ${c.error ? `<p class="s-err">${esc(c.error)}</p>` : ""}
  <div class="grid">
    <section><h5>Request headers</h5>${headersTable(c.requestHeaders)}<h5>Request body</h5>${body(c.requestBody)}</section>
    <section><h5>Response headers</h5>${headersTable(c.responseHeaders)}<h5>Response body</h5>${body(c.responseBody)}</section>
  </div>
</details>`
              )
              .join("");
            return `
<details class="test t-${r.status}" ${r.status !== "passed" && r.status !== "skipped" ? "open" : ""} id="m${mi}t${ti}">
  <summary><span class="badge b-${r.status}">${esc(r.status)}</span> ${esc(r.title)} <span class="muted">${(r.ms / 1000).toFixed(1)} s · ${r.calls.length} call${r.calls.length === 1 ? "" : "s"}</span></summary>
  ${r.error ? `<pre class="err">${esc(r.error)}</pre>` : ""}
  ${callsHtml || `<p class="muted">No Verify calls.</p>`}
</details>`;
          })
          .join("");
        const nCalls = rows.reduce((n, r) => n + r.calls.length, 0);
        return `
<details class="module" ${failed ? "open" : ""}>
  <summary><h3>${esc(mod)}</h3> <span class="muted">${rows.length} test${rows.length === 1 ? "" : "s"} · ${nCalls} calls · ${esc(rows[0].file)}</span> ${failed ? '<span class="badge b-failed">has failures</span>' : ""}</summary>
  ${tests}
</details>`;
      })
      .join("");

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Verify Studio live test report</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#161616;--mut:#6f6f6f;--bd:#e0e0e0;--card:#f4f4f4}
@media (prefers-color-scheme:dark){:root{--bg:#161616;--fg:#f4f4f4;--mut:#a8a8a8;--bd:#393939;--card:#262626}}
body{font:14px/1.45 system-ui,-apple-system,"IBM Plex Sans",sans-serif;background:var(--bg);color:var(--fg);margin:0;padding:24px;max-width:1400px}
h1{margin:0 0 4px;font-size:22px} h3{display:inline;font-size:16px;margin:0} h5{margin:10px 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--mut)}
.muted{color:var(--mut);font-size:12px} code{font:12px ui-monospace,Menlo,monospace;word-break:break-all}
.summary{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}.summary div{background:var(--card);border:1px solid var(--bd);border-radius:8px;padding:10px 14px}
.summary b{display:block;font-size:20px}
details{border:1px solid var(--bd);border-radius:8px;margin:8px 0;padding:6px 10px;background:var(--bg)}
details.module{background:var(--card)} details.call{margin:6px 0 6px 12px}
summary{cursor:pointer} .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px} @media (max-width:900px){.grid{grid-template-columns:1fr}}
pre{background:var(--card);border:1px solid var(--bd);border-radius:6px;padding:8px;overflow:auto;max-height:420px;font:12px ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-word}
pre.err{border-color:#da1e28;color:#da1e28}
table.hdr{border-collapse:collapse;width:100%;font:12px ui-monospace,Menlo,monospace}table.hdr th{text-align:left;vertical-align:top;padding:2px 8px 2px 0;white-space:nowrap;color:var(--mut);font-weight:500}table.hdr td{word-break:break-all;padding:2px 0}
.badge{border-radius:10px;padding:1px 8px;font-size:12px;font-weight:600}.b-passed{background:#24a148;color:#fff}.b-failed,.b-timedOut,.b-interrupted{background:#da1e28;color:#fff}.b-skipped{background:#8d8d8d;color:#fff}
.m{font:600 12px ui-monospace,Menlo,monospace;padding:1px 6px;border-radius:4px;background:#0f62fe;color:#fff}.m-POST{background:#8a3ffc}.m-PUT,.m-PATCH{background:#b28600}.m-DELETE{background:#da1e28}
.s-ok{color:#24a148;font-weight:600}.s-redir{color:#0f62fe;font-weight:600}.s-warn{color:#b28600;font-weight:600}.s-err{color:#da1e28;font-weight:600}
.note{background:var(--card);border-left:4px solid #0f62fe;padding:8px 12px;border-radius:4px}
</style></head><body>
<h1>Verify Studio live test report</h1>
<p class="muted">Tenant <b>${esc(tenant)}</b> · ${esc(new Date(this.started).toLocaleString())} · ${((Date.now() - this.started) / 1000).toFixed(0)} s · overall <b>${esc(result.status)}</b></p>
<div class="summary">
  <div><b>${total}</b>tests</div><div><b>${by("passed")}</b>passed</div><div><b>${by("failed") + by("timedOut")}</b>failed</div><div><b>${by("skipped")}</b>skipped</div>
  <div><b>${allCalls.length}</b>Verify calls</div><div><b>${writes}</b>writes</div><div><b>${modules.size}</b>modules</div>
</div>
<p class="note">Every call Verify Studio made to the tenant during each test, captured on the server. Authorization headers, cookies, client secrets, tokens, passwords and anything shaped like a JWT are replaced with «masked» before they are stored, so this file holds no credentials. Bodies over 64 KB are cut.</p>
${moduleHtml}
</body></html>`;
    fs.writeFileSync(out, html);
    console.log(`\nLive report: ${path.resolve(out)}  (${total} tests, ${allCalls.length} Verify calls)`);
  }
}

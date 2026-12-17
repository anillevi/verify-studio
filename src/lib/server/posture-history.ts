/**
 * Posture history: one small summary per scan, so the page can show a trend
 * and what changed since last time. Sandbox scans live in sandbox state; live
 * scans are appended to .verify-workbench/posture-history.jsonl (git-ignored,
 * 0600). Only rule ids, resource ids/names and counts are kept, no tenant data.
 */
import fs from "node:fs";
import path from "node:path";
import { getSandboxState } from "@/lib/server/sandbox/state";
import type { PostureReport } from "@/lib/posture/types";

export interface PostureHistoryEntry {
  tenantId: string;
  scannedAt: string;
  score: number;
  grade: PostureReport["grade"];
  counts: PostureReport["counts"];
  /** "RULE:resourceId" → resource name. */
  findings: Record<string, string>;
  /** ruleId → version, so a change caused by a rule update can be told apart. */
  ruleVersions: Record<string, number>;
}

export interface PostureDiff {
  previousScannedAt: string;
  scoreDelta: number;
  fixed: { key: string; name: string }[];
  added: { key: string; name: string }[];
  rulesChanged: string[];
}

const FILE = path.join(process.cwd(), ".verify-workbench", "posture-history.jsonl");
const MAX = 50;
const live: PostureHistoryEntry[] = [];
let loaded = false;

function loadLive() {
  if (loaded) return;
  loaded = true;
  try {
    for (const line of fs.readFileSync(FILE, "utf8").split("\n")) if (line.trim()) live.push(JSON.parse(line));
  } catch {
    // no history yet
  }
}

export function summarize(tenantId: string, r: PostureReport): PostureHistoryEntry {
  return {
    tenantId,
    scannedAt: r.scannedAt,
    score: r.score,
    grade: r.grade,
    counts: r.counts,
    findings: Object.fromEntries(r.findings.map((f) => [f.key, f.resourceName])),
    ruleVersions: Object.fromEntries(r.rules.map((s) => [s.ruleId, s.version])),
  };
}

export function diffEntries(prev: PostureHistoryEntry, next: PostureHistoryEntry): PostureDiff {
  const fixed = Object.keys(prev.findings).filter((k) => !(k in next.findings)).map((key) => ({ key, name: prev.findings[key] }));
  const added = Object.keys(next.findings).filter((k) => !(k in prev.findings)).map((key) => ({ key, name: next.findings[key] }));
  const rulesChanged = Object.keys(next.ruleVersions).filter((id) => prev.ruleVersions[id] !== undefined && prev.ruleVersions[id] !== next.ruleVersions[id]);
  return { previousScannedAt: prev.scannedAt, scoreDelta: next.score - prev.score, fixed, added, rulesChanged };
}

export function listHistory(tenantId: string, sandbox: boolean): PostureHistoryEntry[] {
  if (sandbox) return getSandboxState().posture.history;
  loadLive();
  return live.filter((e) => e.tenantId === tenantId);
}

/** Record a scan and return the diff against the previous one for this tenant. */
export function recordScan(tenantId: string, sandbox: boolean, r: PostureReport): PostureDiff | null {
  const entry = summarize(tenantId, r);
  const list = listHistory(tenantId, sandbox);
  const prev = list[list.length - 1];
  if (sandbox) {
    const h = getSandboxState().posture.history;
    h.push(entry);
    if (h.length > MAX) h.splice(0, h.length - MAX);
  } else {
    live.push(entry);
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.appendFileSync(FILE, JSON.stringify(entry) + "\n", { mode: 0o600 });
    } catch {
      // history is best-effort
    }
  }
  return prev ? diffEntries(prev, entry) : null;
}

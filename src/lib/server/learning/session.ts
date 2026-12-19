/**
 * Live learning sessions: one record per mission/lab run on a real tenant.
 *
 * A session remembers what the run created on the tenant (ids and names only)
 * so cleanup can't be skipped by a closed tab, plus the evidence the checks
 * grade (cases opened, answers given). It never holds secrets, tokens or
 * personal data. Stored in .verify-workbench/learning-sessions.json (0600).
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

/** A resource the run created on the tenant. `kind` matches a teardown handler. */
export interface SeededResource {
  kind: string;
  id: string;
  name: string;
  /** Role inside the lab, for example "marcus" or "broken-app". */
  role?: string;
  /** Created by the learner during the run (not by Start). Cleanup may delete it without the vs-learn- prefix. */
  learnerCreated?: boolean;
}

export interface LearningSession {
  id: string;
  itemId: string;
  tenantId: string;
  /** Tenant label at start, for display only. */
  tenantLabel: string;
  startedAt: string;
  /** Set when the learner finished or abandoned the run. */
  endedAt?: string;
  passedAt?: string;
  seeded: SeededResource[];
  /** Resource ids that existed before the run, per kind (for "created since start" checks). */
  baseline: Record<string, string[]>;
  /** Free-form evidence the checks grade, keyed by check area. */
  evidence: Record<string, string[] | Record<string, string>>;
}

const FILE = path.join(process.cwd(), ".verify-workbench", "learning-sessions.json");
const usesFile = () => !(process.env.NODE_ENV === "test" || process.env.VITEST);
const MAX_ENDED = 50;

const store = globalThis as unknown as { __verifyStudioLearningSessions?: Map<string, LearningSession> };

function load(map: Map<string, LearningSession>) {
  if (!usesFile()) return;
  try {
    const raw = JSON.parse(fs.readFileSync(FILE, "utf8")) as { sessions?: LearningSession[] };
    for (const s of raw.sessions ?? []) if (s && typeof s.id === "string") map.set(s.id, s);
  } catch {
    // No file yet: no sessions.
  }
}

function save() {
  if (!usesFile()) return;
  const all = [...sessions().values()];
  const open = all.filter((s) => !s.endedAt);
  const ended = all.filter((s) => s.endedAt).sort((a, b) => String(b.endedAt).localeCompare(String(a.endedAt)));
  fs.mkdirSync(path.dirname(FILE), { recursive: true, mode: 0o700 });
  fs.writeFileSync(FILE, JSON.stringify({ version: 1, sessions: [...open, ...ended.slice(0, MAX_ENDED)] }, null, 2) + "\n", {
    mode: 0o600,
  });
}

function sessions(): Map<string, LearningSession> {
  if (!store.__verifyStudioLearningSessions) {
    store.__verifyStudioLearningSessions = new Map();
    load(store.__verifyStudioLearningSessions);
  }
  return store.__verifyStudioLearningSessions;
}

/** The open (not ended) session for this item on this tenant, if any. */
export function getOpenSession(itemId: string, tenantId: string): LearningSession | undefined {
  return [...sessions().values()].find((s) => s.itemId === itemId && s.tenantId === tenantId && !s.endedAt);
}

export function getSession(id: string): LearningSession | undefined {
  return sessions().get(id);
}

/** Open sessions on a tenant (any item): used by write gates and the Leftovers view. */
export function listOpenSessions(tenantId?: string): LearningSession[] {
  return [...sessions().values()].filter((s) => !s.endedAt && (!tenantId || s.tenantId === tenantId));
}

/** Sessions that ended but kept resources on the tenant. */
export function listLeftoverSessions(tenantId?: string): LearningSession[] {
  return [...sessions().values()].filter((s) => s.endedAt && s.seeded.length > 0 && (!tenantId || s.tenantId === tenantId));
}

/** Starts a fresh session. An open one for the same item and tenant is ended first (its seeded resources stay listed). */
export function startSession(input: { itemId: string; tenantId: string; tenantLabel: string; now?: Date }): LearningSession {
  const prev = getOpenSession(input.itemId, input.tenantId);
  if (prev) prev.endedAt = (input.now ?? new Date()).toISOString();
  const s: LearningSession = {
    id: randomUUID(),
    itemId: input.itemId,
    tenantId: input.tenantId,
    tenantLabel: input.tenantLabel,
    startedAt: (input.now ?? new Date()).toISOString(),
    seeded: [],
    baseline: {},
    evidence: {},
  };
  sessions().set(s.id, s);
  save();
  return s;
}

export function updateSession(id: string, fn: (s: LearningSession) => void): LearningSession | undefined {
  const s = sessions().get(id);
  if (!s) return undefined;
  fn(s);
  save();
  return s;
}

/** Adds a value to a list of evidence on every open session of this tenant. */
export function recordLiveEvidence(tenantId: string, area: string, value: string) {
  addEvidence(listOpenSessions(tenantId), area, value);
}

/**
 * Evidence that isn't tied to a tenant (built-in case files and drills): added to
 * every open live session whose item grades this area.
 */
export function recordLiveEvidenceAnyTenant(area: string, value: string) {
  addEvidence(listOpenSessions(), area, value);
}

function addEvidence(open: LearningSession[], area: string, value: string) {
  let changed = false;
  for (const s of open) {
    const list = Array.isArray(s.evidence[area]) ? (s.evidence[area] as string[]) : [];
    if (!list.includes(value)) {
      s.evidence[area] = [...list, value];
      changed = true;
    }
  }
  if (changed) save();
}

/** Records an answer (key → value) on every open session, any tenant (case files, drills). */
export function recordLiveAnswerAnyTenant(area: string, key: string, value: string) {
  recordAnswer(listOpenSessions(), area, key, value);
}

/** Records an answer (key → value) on every open session of this tenant. */
export function recordLiveAnswer(tenantId: string, area: string, key: string, value: string) {
  recordAnswer(listOpenSessions(tenantId), area, key, value);
}

function recordAnswer(open: LearningSession[], area: string, key: string, value: string) {
  for (const s of open) {
    const map = s.evidence[area] && !Array.isArray(s.evidence[area]) ? (s.evidence[area] as Record<string, string>) : {};
    s.evidence[area] = { ...map, [key]: value };
  }
  if (open.length) save();
}

/** Evidence list for an area (empty when none). */
export function evidenceList(s: LearningSession, area: string): string[] {
  return Array.isArray(s.evidence[area]) ? (s.evidence[area] as string[]) : [];
}

/** Evidence answers for an area (empty when none). */
export function evidenceAnswers(s: LearningSession, area: string): Record<string, string> {
  const v = s.evidence[area];
  return v && !Array.isArray(v) ? (v as Record<string, string>) : {};
}

/** Ends a session. `kept` lists the seeded resources the learner chose to keep. */
export function endSession(id: string, kept: SeededResource[], now = new Date()): LearningSession | undefined {
  return updateSession(id, (s) => {
    s.endedAt ??= now.toISOString();
    s.seeded = kept;
  });
}

/** True when the id belongs to a resource an open session on this tenant created. */
export function isLabOwnedResource(tenantId: string, kind: string, id: string): boolean {
  return listOpenSessions(tenantId).some((s) => s.seeded.some((r) => r.kind === kind && r.id === id));
}

export function __resetLearningSessionsForTests() {
  store.__verifyStudioLearningSessions = new Map();
}

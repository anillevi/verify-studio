import crypto from "crypto";
import type { LiveOidcRunResult } from "@/lib/types";

export interface PendingOidcSession {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
  appName: string;
  clientId: string;
  clientSecret?: string;
  scopes: string[];
  redirectUri: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint?: string;
  createdAtMs: number;
}

const SESSION_TTL_MS = 10 * 60 * 1000;

const globalXrayStore = globalThis as unknown as {
  __verifyStudioXrayPending?: Map<string, PendingOidcSession>;
  __verifyStudioXrayResults?: Map<string, { result: LiveOidcRunResult; createdAtMs: number }>;
};

function getPendingMap(): Map<string, PendingOidcSession> {
  if (!globalXrayStore.__verifyStudioXrayPending) {
    globalXrayStore.__verifyStudioXrayPending = new Map();
  }
  return globalXrayStore.__verifyStudioXrayPending;
}

function getResultsMap(): Map<string, { result: LiveOidcRunResult; createdAtMs: number }> {
  if (!globalXrayStore.__verifyStudioXrayResults) {
    globalXrayStore.__verifyStudioXrayResults = new Map();
  }
  return globalXrayStore.__verifyStudioXrayResults;
}

function pruneExpired() {
  const now = Date.now();
  for (const [k, v] of getPendingMap()) {
    if (now - v.createdAtMs > SESSION_TTL_MS) getPendingMap().delete(k);
  }
  for (const [k, v] of getResultsMap()) {
    if (now - v.createdAtMs > SESSION_TTL_MS) getResultsMap().delete(k);
  }
}

export function generatePkceBundle() {
  const codeVerifier = crypto.randomBytes(48).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const state = crypto.randomBytes(24).toString("base64url");
  const nonce = crypto.randomBytes(24).toString("base64url");
  return { codeVerifier, codeChallenge, state, nonce };
}

export function savePendingOidcSession(session: PendingOidcSession): void {
  pruneExpired();
  getPendingMap().set(session.state, session);
}

export function consumePendingOidcSession(state: string): PendingOidcSession | null {
  pruneExpired();
  const found = getPendingMap().get(state) ?? null;
  if (found) getPendingMap().delete(state);
  return found;
}

export function saveCompletedRunResult(runId: string, result: LiveOidcRunResult): void {
  pruneExpired();
  getResultsMap().set(runId, { result, createdAtMs: Date.now() });
}

export function getCompletedRunResult(runId: string): LiveOidcRunResult | null {
  pruneExpired();
  return getResultsMap().get(runId)?.result ?? null;
}

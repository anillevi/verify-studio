/**
 * Posture feeds from the Phase 7 modules: identity sources (7.2), account lifecycle and
 * certification (7.3) and data privacy (7.4). Each module's own review produces the findings;
 * this file turns them into one shape the posture rules read. Info-level findings are not
 * posture problems and are dropped.
 */
export type FeedId = "idsources" | "lifecycle" | "privacy";

export interface FeedFinding {
  /** The module's finding id, e.g. IDS-SECRET-READABLE; it is also the posture rule id. */
  id: string;
  severity: "high" | "medium" | "low";
  resourceId: string;
  resourceName: string;
  title: string;
  detail: string;
}

export interface FeedState {
  accessible: boolean;
  /** Why the feed couldn't be read (shown on skipped rules). */
  reason?: string;
  findings: FeedFinding[];
}

export type PostureFeeds = Record<FeedId, FeedState>;

interface ModuleFinding {
  id: string;
  severity: string;
  title: string;
  detail: string;
}

/** Convert one module's findings. `ref` picks the resource id field and `names` maps it to a name. */
export function toFeed<F extends ModuleFinding>(findings: F[], ref: (f: F) => string | undefined, names: Map<string, string>): FeedState {
  return {
    accessible: true,
    findings: findings
      .filter((f): f is F & { severity: FeedFinding["severity"] } => f.severity === "high" || f.severity === "medium" || f.severity === "low")
      .map((f) => {
        const id = ref(f);
        return {
          id: f.id,
          severity: f.severity,
          resourceId: id ?? "tenant",
          resourceName: id ? names.get(id) ?? id : "Tenant",
          title: f.title,
          detail: f.detail,
        };
      }),
  };
}

export const unreadableFeed = (reason: string): FeedState => ({ accessible: false, reason, findings: [] });

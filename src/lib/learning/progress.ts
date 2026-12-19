/**
 * Learner progress, stored only in this browser (localStorage). Nothing is
 * sent anywhere. Includes a small SM-2 style review queue: concepts behind
 * missed quiz questions come back for review on a growing schedule.
 */

export interface ItemProgress {
  status: "started" | "completed";
  startedAt: string;
  completedAt?: string;
  /** Highest hint tier revealed: 0 none, 1 nudge, 2 pointer, 3 solution. */
  hintsUsed: number;
  quizScore?: number;
  /** Passed on a real tenant (separate from the practice pass). */
  liveCompletedAt?: string;
  /** Label of the tenant it was passed on (display only, never an id). */
  liveTenantLabel?: string;
}

export interface ReviewCard {
  conceptId: string;
  /** SM-2 easiness factor. */
  ease: number;
  intervalDays: number;
  repetitions: number;
  dueAt: string;
}

export interface LearningProgress {
  version: 1;
  items: Record<string, ItemProgress>;
  reviews: Record<string, ReviewCard>;
}

export const PROGRESS_STORAGE_KEY = "verify-studio:learning-progress";

export function emptyProgress(): LearningProgress {
  return { version: 1, items: {}, reviews: {} };
}

export function parseProgress(raw: string | null | undefined): LearningProgress {
  if (!raw) return emptyProgress();
  try {
    const p = JSON.parse(raw) as Partial<LearningProgress>;
    if (p.version !== 1 || typeof p.items !== "object" || typeof p.reviews !== "object") {
      return emptyProgress();
    }
    return { version: 1, items: p.items ?? {}, reviews: p.reviews ?? {} };
  } catch {
    return emptyProgress();
  }
}

export function markStarted(p: LearningProgress, itemId: string, now = new Date()): LearningProgress {
  const prev = p.items[itemId];
  if (prev?.status === "completed") return p;
  return {
    ...p,
    items: {
      ...p.items,
      [itemId]: {
        status: "started",
        startedAt: prev?.startedAt ?? now.toISOString(),
        hintsUsed: prev?.hintsUsed ?? 0,
        ...(prev?.liveCompletedAt ? { liveCompletedAt: prev.liveCompletedAt, liveTenantLabel: prev.liveTenantLabel } : {}),
      },
    },
  };
}

export function markCompleted(
  p: LearningProgress,
  itemId: string,
  extra: Partial<Pick<ItemProgress, "quizScore">> = {},
  now = new Date()
): LearningProgress {
  const prev = p.items[itemId];
  return {
    ...p,
    items: {
      ...p.items,
      [itemId]: {
        status: "completed",
        startedAt: prev?.startedAt ?? now.toISOString(),
        completedAt: now.toISOString(),
        hintsUsed: prev?.hintsUsed ?? 0,
        ...(prev?.liveCompletedAt ? { liveCompletedAt: prev.liveCompletedAt, liveTenantLabel: prev.liveTenantLabel } : {}),
        ...extra,
      },
    },
  };
}

/**
 * Records a pass on a real tenant. It doesn't complete the item: a practice
 * pass is what counts toward course completion, so the two stay separate.
 */
export function markLiveCompleted(p: LearningProgress, itemId: string, tenantLabel: string, now = new Date()): LearningProgress {
  const prev = p.items[itemId];
  return {
    ...p,
    items: {
      ...p.items,
      [itemId]: {
        status: prev?.status ?? "started",
        startedAt: prev?.startedAt ?? now.toISOString(),
        hintsUsed: prev?.hintsUsed ?? 0,
        ...(prev?.completedAt ? { completedAt: prev.completedAt } : {}),
        ...(prev?.quizScore !== undefined ? { quizScore: prev.quizScore } : {}),
        liveCompletedAt: now.toISOString(),
        liveTenantLabel: tenantLabel,
      },
    },
  };
}

export function recordHint(p: LearningProgress, itemId: string, tier: number, now = new Date()): LearningProgress {
  const prev = p.items[itemId] ?? { status: "started" as const, startedAt: now.toISOString(), hintsUsed: 0 };
  return { ...p, items: { ...p.items, [itemId]: { ...prev, hintsUsed: Math.max(prev.hintsUsed, tier) } } };
}

const DAY_MS = 86_400_000;

/**
 * SM-2 update. quality: 0–5 (5 = perfect recall, <3 = forgot).
 * Forgotten cards restart at 1 day; remembered ones grow by the ease factor.
 */
export function reviewConcept(
  p: LearningProgress,
  conceptId: string,
  quality: number,
  now = new Date()
): LearningProgress {
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  const card = p.reviews[conceptId] ?? { conceptId, ease: 2.5, intervalDays: 0, repetitions: 0, dueAt: now.toISOString() };
  let { ease, intervalDays, repetitions } = card;
  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    repetitions += 1;
    intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(intervalDays * ease);
  }
  ease = Math.max(1.3, ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  const next: ReviewCard = {
    conceptId,
    ease: Math.round(ease * 100) / 100,
    intervalDays,
    repetitions,
    dueAt: new Date(now.getTime() + intervalDays * DAY_MS).toISOString(),
  };
  return { ...p, reviews: { ...p.reviews, [conceptId]: next } };
}

export function dueReviews(p: LearningProgress, now = new Date()): ReviewCard[] {
  return Object.values(p.reviews)
    .filter((c) => new Date(c.dueAt).getTime() <= now.getTime())
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export function exportProgressReport(
  p: LearningProgress,
  catalog: { id: string; title: string; items: { id: string; title: string; kind: string }[] }[],
  now = new Date()
) {
  return {
    generatedAt: now.toISOString(),
    tool: "Verify Studio",
    note: "Self-reported practice on the Verify Studio practice tenant. Not an IBM certification.",
    paths: catalog.map((path) => {
      const items = path.items.map((i) => ({
        id: i.id,
        title: i.title,
        kind: i.kind,
        status: p.items[i.id]?.status ?? "not-started",
        completedAt: p.items[i.id]?.completedAt,
        hintsUsed: p.items[i.id]?.hintsUsed ?? 0,
        quizScore: p.items[i.id]?.quizScore,
      }));
      return {
        id: path.id,
        title: path.title,
        completed: items.filter((i) => i.status === "completed").length,
        total: items.length,
        items,
      };
    }),
    reviewsDue: dueReviews(p, now).map((c) => c.conceptId),
  };
}

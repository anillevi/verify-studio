import { describe, expect, it } from "vitest";
import {
  dueReviews,
  emptyProgress,
  exportProgressReport,
  markCompleted,
  markStarted,
  parseProgress,
  recordHint,
  reviewConcept,
} from "./progress";

const t0 = new Date("2026-05-01T00:00:00Z");
const days = (n: number) => new Date(t0.getTime() + n * 86_400_000);

describe("progress", () => {
  it("parses garbage safely", () => {
    expect(parseProgress("{not json")).toEqual(emptyProgress());
    expect(parseProgress(JSON.stringify({ version: 2 }))).toEqual(emptyProgress());
    expect(parseProgress(null)).toEqual(emptyProgress());
  });

  it("tracks start → hints → completion and never downgrades a completion", () => {
    let p = markStarted(emptyProgress(), "m1", t0);
    p = recordHint(p, "m1", 2);
    p = recordHint(p, "m1", 1);
    expect(p.items.m1.hintsUsed).toBe(2);
    p = markCompleted(p, "m1", {}, days(1));
    expect(p.items.m1.status).toBe("completed");
    expect(p.items.m1.startedAt).toBe(t0.toISOString());
    expect(markStarted(p, "m1").items.m1.status).toBe("completed");
  });
});

describe("SM-2 review queue", () => {
  it("schedules 1 → 6 → ~15 days for good recalls", () => {
    let p = reviewConcept(emptyProgress(), "pkce", 5, t0);
    expect(p.reviews.pkce.intervalDays).toBe(1);
    p = reviewConcept(p, "pkce", 5, days(1));
    expect(p.reviews.pkce.intervalDays).toBe(6);
    p = reviewConcept(p, "pkce", 5, days(7));
    expect(p.reviews.pkce.intervalDays).toBeGreaterThanOrEqual(15);
  });

  it("resets a forgotten card to 1 day and lowers ease, but not below 1.3", () => {
    let p = emptyProgress();
    for (let i = 0; i < 10; i++) p = reviewConcept(p, "nonce", 0, t0);
    expect(p.reviews.nonce.intervalDays).toBe(1);
    expect(p.reviews.nonce.ease).toBe(1.3);
  });

  it("lists only due cards, oldest first", () => {
    let p = reviewConcept(emptyProgress(), "a", 1, t0); // due day 1
    p = reviewConcept(p, "b", 1, days(2)); // due day 3
    expect(dueReviews(p, days(0)).length).toBe(0);
    expect(dueReviews(p, days(1)).map((c) => c.conceptId)).toEqual(["a"]);
    expect(dueReviews(p, days(5)).map((c) => c.conceptId)).toEqual(["a", "b"]);
  });
});

describe("export", () => {
  it("summarises per path and states it's not a certification", () => {
    const p = markCompleted(emptyProgress(), "x", { quizScore: 5 }, t0);
    const r = exportProgressReport(p, [{ id: "p", title: "P", items: [{ id: "x", title: "X", kind: "quiz" }, { id: "y", title: "Y", kind: "lab" }] }], t0);
    expect(r.paths[0]).toMatchObject({ completed: 1, total: 2 });
    expect(r.paths[0].items[1].status).toBe("not-started");
    expect(r.note).toMatch(/not an IBM certification/i);
  });
});

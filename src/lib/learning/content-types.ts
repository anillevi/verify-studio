/** Types for learning content (shared by content.ts and the per-path files). */
import type { SandboxScenarioId } from "@/lib/server/sandbox/state";

export type LearningItemKind = "mission" | "lab" | "quiz";

export interface LearningSource {
  label: string;
  url: string;
}

export interface LearningStep {
  /** Imperative instruction shown to the learner. */
  text: string;
  /** Studio route that does this step. */
  href?: string;
}

export interface LearningHints {
  nudge: string;
  pointer: string;
  solution: string;
}

export interface CheckDefinition {
  id: string;
  label: string;
}

interface LearningItemBase {
  id: string;
  kind: LearningItemKind;
  title: string;
  minutes: number;
  /** Why an admin needs this, in one or two sentences. */
  why: string;
  sources: LearningSource[];
}

export interface MissionOrLab extends LearningItemBase {
  kind: "mission" | "lab";
  /** Scenario loaded into the practice tenant when the item starts. */
  scenario: SandboxScenarioId;
  /** For labs: the ticket the learner receives. */
  ticket?: string;
  steps: LearningStep[];
  checks: CheckDefinition[];
  hints: LearningHints;
  /** Where the same task lives in the real Admin Console. */
  adminConsolePath: string;
  /** What to remember. */
  takeaway: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
  correct: string;
  explanation: string;
  /** Concept id (src/lib/concepts.ts) reviewed when this question is missed. */
  conceptId?: string;
}

export interface Quiz extends LearningItemBase {
  kind: "quiz";
  questions: QuizQuestion[];
  passMark: number;
}

export type LearningItem = MissionOrLab | Quiz;

export interface LearningPath {
  id: string;
  title: string;
  audience: string;
  summary: string;
  status: "available" | "planned";
  items: LearningItem[];
}

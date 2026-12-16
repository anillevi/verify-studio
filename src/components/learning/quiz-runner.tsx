"use client";

import { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Quiz } from "@/lib/learning/content";
import { markCompleted, reviewConcept, type ItemProgress, type LearningProgress } from "@/lib/learning/progress";

export function QuizRunner({
  quiz,
  itemProgress,
  update,
}: {
  quiz: Quiz;
  itemProgress?: ItemProgress;
  update: (fn: (p: LearningProgress) => LearningProgress) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const score = quiz.questions.filter((q) => answers[q.id] === q.correct).length;
  const allAnswered = quiz.questions.every((q) => answers[q.id]);

  const submit = () => {
    setSubmitted(true);
    update((p) => {
      let next = p;
      // Every concept feeds the spaced-review queue once per attempt, graded by
      // its weakest answer: a miss brings it back tomorrow.
      const quality = new Map<string, number>();
      for (const q of quiz.questions) {
        if (!q.conceptId) continue;
        const qv = answers[q.id] === q.correct ? 5 : 1;
        quality.set(q.conceptId, Math.min(quality.get(q.conceptId) ?? 5, qv));
      }
      for (const [conceptId, qv] of quality) next = reviewConcept(next, conceptId, qv);
      return score >= quiz.passMark ? markCompleted(next, quiz.id, { quizScore: score }) : next;
    });
  };

  return (
    <article className="space-y-4" data-testid={`learning-item-${quiz.id}`} aria-labelledby={`title-${quiz.id}`}>
      <header className="space-y-1">
        <div className="flex items-center gap-2 text-xs">
          <Badge variant="default">Quiz</Badge>
          <span className="text-muted-foreground">
            {quiz.questions.length} questions · pass with {quiz.passMark}
          </span>
          {itemProgress?.status === "completed" ? (
            <Badge variant="success">Passed ({itemProgress.quizScore}/{quiz.questions.length})</Badge>
          ) : null}
        </div>
        <h2 id={`title-${quiz.id}`} className="text-xl font-semibold tracking-tight">
          {quiz.title}
        </h2>
        <p className="text-[14px] text-muted-foreground">{quiz.why}</p>
      </header>

      <ol className="space-y-5">
        {quiz.questions.map((q, qi) => {
          const chosen = answers[q.id];
          return (
            <li key={q.id}>
              <fieldset disabled={submitted} className="space-y-2" data-question-id={q.id}>
                <legend className="text-[14px] font-medium">
                  {qi + 1}. {q.prompt}
                </legend>
                {q.options.map((o) => {
                  const isCorrect = submitted && o.id === q.correct;
                  const isWrong = submitted && chosen === o.id && o.id !== q.correct;
                  return (
                    <label
                      key={o.id}
                      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-[14px] cursor-pointer ${
                        isCorrect ? "border-emerald-500 bg-emerald-500/10" : isWrong ? "border-red-500 bg-red-500/10" : "border-border"
                      }`}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        value={o.id}
                        checked={chosen === o.id}
                        onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))}
                        className="mt-1"
                      />
                      <span className="flex-1">{o.text}</span>
                      {isCorrect ? <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-label="Correct answer" /> : null}
                      {isWrong ? <XCircle className="h-4 w-4 text-red-500" aria-label="Your answer" /> : null}
                    </label>
                  );
                })}
                {submitted ? <p className="text-[13px] text-muted-foreground">{q.explanation}</p> : null}
              </fieldset>
            </li>
          );
        })}
      </ol>

      {!submitted ? (
        <Button onClick={submit} disabled={!allAnswered} data-testid="quiz-submit">
          Submit answers
        </Button>
      ) : (
        <div aria-live="polite" className="flex items-center gap-3" data-testid="quiz-result">
          <span className="text-[14px] font-medium">
            You scored {score}/{quiz.questions.length}
            {score >= quiz.passMark ? " — passed." : ". Missed concepts were added to your review queue."}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setAnswers({});
              setSubmitted(false);
            }}
          >
            Try again
          </Button>
        </div>
      )}
    </article>
  );
}

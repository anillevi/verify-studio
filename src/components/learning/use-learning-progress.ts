"use client";

import { afterCommit } from "@/hooks/use-resource";
import { useCallback, useEffect, useState } from "react";
import {
  emptyProgress,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  type LearningProgress,
} from "@/lib/learning/progress";

/** Learner progress persisted in this browser only. */
export function useLearningProgress() {
  const [progress, setProgressState] = useState<LearningProgress>(emptyProgress);
  const [loaded, setLoaded] = useState(false);

  // Read saved progress after the first render (the server render has no localStorage).
  useEffect(
    () =>
      afterCommit(() => {
        try {
          setProgressState(parseProgress(localStorage.getItem(PROGRESS_STORAGE_KEY)));
        } catch {
          // storage unavailable: keep in-memory progress
        }
        setLoaded(true);
      }),
    []
  );

  const update = useCallback((fn: (p: LearningProgress) => LearningProgress) => {
    setProgressState((prev) => {
      const next = fn(prev);
      try {
        localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const reset = useCallback(() => update(() => emptyProgress()), [update]);

  return { progress, loaded, update, reset };
}

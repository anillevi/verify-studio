"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Loads data for a key (usually the request's query string) without setting state
 * synchronously inside an effect (react-hooks/set-state-in-effect). "loading" is derived:
 * it is true until a result for the current key and reload count has arrived.
 *
 * - Pass key `null` to load nothing.
 * - `reload()` refetches the same key; the previous data stays visible meanwhile and the
 *   returned promise resolves once the new result is in (for "save, then refresh" flows).
 * - Results for an old key are dropped, so switching tenants never shows the other tenant's
 *   data, and a slow response can't overwrite a newer one.
 */
export interface Resource<T> {
  data: T | undefined;
  error: string | undefined;
  loading: boolean;
  reload: () => Promise<void>;
  /** Replace the data locally (e.g. after a write that returns the new state). */
  setData: (update: (prev: T | undefined) => T | undefined) => void;
}

interface State<T> {
  key: string | null;
  n: number;
  data?: T;
  error?: string;
}

export function useResource<T>(key: string | null, fetcher: (signal: AbortSignal) => Promise<T>): Resource<T> {
  const [state, setState] = useState<State<T>>({ key: null, n: -1 });
  const [n, setN] = useState(0);
  const fetcherRef = useRef(fetcher);
  const waiters = useRef<Array<() => void>>([]);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (key === null) return;
    const ac = new AbortController();
    const done = (patch: Partial<State<T>>) => {
      if (ac.signal.aborted) return;
      setState((prev) => ({ ...(prev.key === key ? prev : {}), ...patch, key, n }));
      const w = waiters.current;
      waiters.current = [];
      w.forEach((f) => f());
    };
    fetcherRef.current(ac.signal).then(
      (data) => done({ data, error: undefined }),
      (e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) done({ error: e instanceof Error ? e.message : String(e) });
      }
    );
    return () => ac.abort();
  }, [key, n]);

  const reload = useCallback(
    () =>
      new Promise<void>((resolve) => {
        waiters.current.push(resolve);
        setN((x) => x + 1);
      }),
    []
  );
  const setData = useCallback(
    (update: (prev: T | undefined) => T | undefined) => setState((prev) => ({ ...prev, data: update(prev.data) })),
    []
  );

  const current = key !== null && state.key === key;
  const loading = key !== null && (!current || state.n !== n);
  return { data: current ? state.data : undefined, error: current && !loading ? state.error : undefined, loading, reload, setData };
}

/** Fetch JSON and throw the Verify message on a non-2xx response. */
export async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const d = (await res.json().catch(() => ({}))) as T & { messageId?: string; messageDescription?: string };
  if (!res.ok) throw new Error(d.messageDescription ?? fallback);
  return d;
}

/**
 * Run `fn` just after the effect that schedules it, instead of inside its body. For effects
 * that start work driven by something outside React (a handoff, localStorage, a timer, a
 * loader that a button also calls): state then changes in a callback, as React recommends,
 * not synchronously during the effect (react-hooks/set-state-in-effect). Returns a cancel
 * function for the effect's cleanup.
 */
export function afterCommit(fn: () => unknown): () => void {
  let live = true;
  queueMicrotask(() => {
    if (live) void fn();
  });
  return () => {
    live = false;
  };
}

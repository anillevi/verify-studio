"use client";

import { createContext, useContext } from "react";
import type { HarState } from "@/components/har/use-har-state";

export const HarContext = createContext<HarState | null>(null);

export function useHar(): HarState {
  const ctx = useContext(HarContext);
  if (!ctx) throw new Error("useHar must be used inside <HarContext.Provider>");
  return ctx;
}

"use client";

import { createContext, useContext } from "react";
import type { RescueState } from "@/components/mfa/use-rescue-state";

export const RescueContext = createContext<RescueState | null>(null);

export function useRescue(): RescueState {
  const ctx = useContext(RescueContext);
  if (!ctx) throw new Error("useRescue must be used inside <RescueContext.Provider>");
  return ctx;
}

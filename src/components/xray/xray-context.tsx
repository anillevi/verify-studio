"use client";

import { createContext, useContext } from "react";
import type { useXRayState } from "@/components/xray/use-xray-state";

export type XRayContextValue = ReturnType<typeof useXRayState>;

export const XRayContext = createContext<XRayContextValue | null>(null);

export function useXRay(): XRayContextValue {
  const ctx = useContext(XRayContext);
  if (!ctx) throw new Error("useXRay must be used inside <TokenXRay>");
  return ctx;
}

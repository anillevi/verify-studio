"use client";

import { createContext, useContext } from "react";
import type { useDirectoryState } from "@/components/directory/use-directory-state";

export type DirectoryContextValue = ReturnType<typeof useDirectoryState>;

export const DirectoryContext = createContext<DirectoryContextValue | null>(null);

export function useDirectory(): DirectoryContextValue {
  const ctx = useContext(DirectoryContext);
  if (!ctx) throw new Error("useDirectory must be used inside <DirectoryConsoleWorkbench>");
  return ctx;
}

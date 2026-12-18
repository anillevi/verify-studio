"use client";

import React from "react";
import {
  Braces,
  Route,
  DoorOpen,
  UserMinus,
  FileLock,
  Activity,
  Cpu,
  FileSearch,
  Fingerprint,
  GitCompareArrows,
  LifeBuoy,
  Palette,
  Radio,
  ShieldCheck,
  Terminal,
  Wand2,
  Workflow,
} from "lucide-react";
import type { StudioModuleDefinition } from "@/lib/modules";

const ICON_MAP = {
  Wand2,
  Radio,
  FileSearch,
  GitCompareArrows,
  ShieldCheck,
  Cpu,
  Terminal,
  LifeBuoy,
  Palette,
  Fingerprint,
  Workflow,
  Braces,
  Route,
  DoorOpen,
  UserMinus,
  FileLock,
  Activity,
} as const;

export function ModuleIcon({
  name,
  className = "h-4 w-4 shrink-0",
}: {
  name: StudioModuleDefinition["iconName"];
  className?: string;
}) {
  const Icon = ICON_MAP[name] ?? Wand2;
  return <Icon className={className} />;
}

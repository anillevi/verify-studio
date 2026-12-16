"use client";

import React from "react";
import { BookOpen, HelpCircle, Lightbulb, ShieldCheck, Server } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { CONCEPTS } from "@/lib/concepts";
import { useStudio } from "@/components/providers/studio-provider";
import { cn } from "@/lib/utils";

interface ConceptPopoverProps {
  term: keyof typeof CONCEPTS;
  label?: string;
  className?: string;
}

/**
 * Click/focus-triggered `?` micro-popover available in BOTH Standard and Guided modes.
 * Never opens on accidental hover—requires deliberate click or keyboard activation.
 */
export function ConceptPopover({ term, label, className }: ConceptPopoverProps) {
  const entry = CONCEPTS[term];
  if (!entry) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label ? `${label}: learn more` : `Learn about ${entry.term}`}
          className={cn(
            "inline-flex items-center justify-center gap-1 rounded-full text-muted-foreground hover:text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors align-middle cursor-pointer shrink-0",
            label ? "px-2 py-0.5 text-[11px] border border-border/80 bg-secondary/50 whitespace-nowrap" : "h-4 w-4",
            className
          )}
        >
          <HelpCircle className="h-3.5 w-3.5 shrink-0" />
          {label ? <span>{label}</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-88 space-y-2.5 text-xs leading-relaxed">
        <div className="flex items-start justify-between gap-2 border-b border-border pb-2">
          <span className="font-semibold text-foreground text-[13px]">{entry.term}</span>
          <Badge variant="secondary" className="text-[10px] shrink-0">
            {entry.category}
          </Badge>
        </div>

        <div className="space-y-2">
          <div className="flex gap-2">
            <BookOpen className="h-3.5 w-3.5 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-foreground">What it is: </span>
              <span className="text-muted-foreground">{entry.whatItIs}</span>
            </div>
          </div>

          <div className="flex gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-foreground">Why it matters: </span>
              <span className="text-muted-foreground">{entry.whyItMatters}</span>
            </div>
          </div>

          <div className="flex gap-2">
            <Server className="h-3.5 w-3.5 text-purple-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-foreground">In IBM Verify: </span>
              <span className="text-muted-foreground">{entry.inVerify}</span>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface GuidedCalloutProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Compact inline learning callout rendered ONLY when Experience Mode is set to "guided".
 * Zero friction / zero footprint in Standard mode.
 */
export function GuidedCallout({ title = "Why this matters", children, className }: GuidedCalloutProps) {
  const { experienceMode } = useStudio();
  if (experienceMode !== "guided") return null;

  return (
    <div
      className={cn(
        "mt-2 flex items-start gap-2.5 rounded-md border border-border-selected/45 bg-guided-bg px-3.5 py-2.5 text-[13px] text-guided-text",
        className
      )}
    >
      <Lightbulb className="h-4 w-4 text-primary shrink-0 mt-0.5" />
      <div className="leading-relaxed">
        <span className="font-semibold text-foreground mr-1">{title}:</span>
        {children}
      </div>
    </div>
  );
}

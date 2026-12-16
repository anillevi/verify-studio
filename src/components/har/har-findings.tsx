"use client";

import React, { } from "react";
import { useHar } from "@/components/har/har-context";
import { AutopsyFindingRow } from "@/components/har/autopsy-finding-row";

export function HarFindings() {
  const { report } = useHar();
  if (!report) return null;
  return (
    <>
              {/* 1. Universal + Domain Autopsy Findings */}
              <section className="space-y-3" data-testid="har-findings">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  Autopsy findings ({report.diagnostics.length})
                </h2>
                <div className="rounded-lg border border-border bg-card divide-y divide-border overflow-hidden">
                  {report.diagnostics.map((d) => (
                    <AutopsyFindingRow key={d.id} diagnostic={d} />
                  ))}
                </div>
              </section>
    </>
  );
}

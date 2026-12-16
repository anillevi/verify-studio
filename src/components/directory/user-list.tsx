"use client";

/** Users tab: list pane (extracted from directory-console.tsx, unchanged). */
import React from "react";
import { CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDirectory } from "@/components/directory/directory-context";

export function DirectoryUserList() {
  const { loadingList, selectedUserId, setSelectedUserId, filteredUsers } = useDirectory();
  return (
    <>
            {/* Left User List */}
            <div className="lg:col-span-5 rounded-lg border border-border bg-card overflow-hidden">
              <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
                {filteredUsers.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">
                    {loadingList ? "Searching Cloud Directory..." : "No matching users found."}
                  </div>
                ) : (
                  filteredUsers.map((u) => {
                    const selected = u.id === selectedUserId;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSelectedUserId(u.id)}
                        className={cn(
                          "w-full text-left px-4 py-3 transition-colors duration-150 cursor-pointer flex items-start justify-between gap-2",
                          selected
                            ? "bg-[var(--surface-selected)] border-l-2 border-l-[var(--border-selected)]"
                            : "hover:bg-secondary/40"
                        )}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[14px] text-foreground truncate">
                            {u.displayName}
                          </div>
                          <div className="text-xs font-mono text-muted-foreground truncate">
                            {u.userName}
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {u.realm} · {u.groups.length} group(s)
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {u.locked ? (
                            <span className="rounded px-1.5 py-0.5 text-[11px] font-medium border border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300">
                              Locked
                            </span>
                          ) : u.active ? (
                            <span className="rounded px-1.5 py-0.5 text-[11px] font-medium border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                              Active
                            </span>
                          ) : (
                            <span className="rounded px-1.5 py-0.5 text-[11px] font-medium border border-border bg-surface-sunken text-muted-foreground">
                              Disabled
                            </span>
                          )}
                          {selected ? <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> : null}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

    </>
  );
}

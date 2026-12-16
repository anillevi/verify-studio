"use client";

import React from "react";
import { Search, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useRescue } from "@/components/mfa/rescue-context";
import { cn } from "@/lib/utils";

export function CallerSearch() {
  const { query, setQuery, users, loadingUsers, selectedUserId, setSelectedUserId, searchCallers } = useRescue();
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">1. Locate caller</CardTitle>
        <CardDescription>Search Cloud Directory by name or email</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void searchCallers(query);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Caller name or email..."
              aria-label="Caller name or email"
              className="pl-9 bg-background"
            />
          </div>
          <Button type="submit" size="sm" disabled={loadingUsers}>
            {loadingUsers ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Find"}
          </Button>
        </form>
        <div className="divide-y divide-border rounded-md border border-border overflow-hidden max-h-[420px] overflow-y-auto">
          {users.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">{loadingUsers ? "Searching..." : "No callers found."}</div>
          ) : (
            users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => setSelectedUserId(u.id)}
                aria-pressed={u.id === selectedUserId}
                className={cn(
                  "w-full text-left px-3 py-2.5 cursor-pointer transition-colors duration-150 flex items-center justify-between gap-2",
                  u.id === selectedUserId
                    ? "bg-[var(--surface-selected)] border-l-2 border-l-[var(--border-selected)]"
                    : "hover:bg-secondary/40"
                )}
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-foreground truncate">{u.displayName}</div>
                  <div className="text-xs font-mono text-muted-foreground truncate">{u.userName}</div>
                </div>
                {u.locked ? (
                  <span className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium border border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300">
                    Locked
                  </span>
                ) : null}
              </button>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

"use client";

/**
 * Directory Console: search Cloud Directory users and groups and inspect one
 * user (profile, groups, activity, MFA, raw SCIM). State lives in
 * useDirectoryState and is shared with the panes through DirectoryContext.
 */
import React, { useState } from "react";
import { AlertTriangle, Filter, Info, Loader2, RefreshCw, Search, Terminal, User, Users } from "lucide-react";
import { ConceptPopover } from "@/components/learning/concept-popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { DirectoryContext } from "@/components/directory/directory-context";
import { useDirectoryState } from "@/components/directory/use-directory-state";
import { DirectoryUserList } from "@/components/directory/user-list";
import { UserInspector } from "@/components/directory/user-inspector";
import { DirectoryGroupsTab } from "@/components/directory/groups-tab";
import { ScimFilterTutor } from "@/components/directory/scim-filter-tutor";

export function DirectoryConsoleWorkbench() {
  const directory = useDirectoryState();
  const [showTutor, setShowTutor] = useState(false);
  const { experienceMode, tab, setTab, query, setQuery, statusFilter, setStatusFilter, totalUsers, totalGroups, loadingList, listError, searchInputRef, fetchList } = directory;
  return (
    <DirectoryContext.Provider value={directory}>
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-medium">
            <Terminal className="h-4 w-4" />
            <span>Directory &amp; operations · SCIM 2.0</span>
            <ConceptPopover term="scim_media_type" />
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">
            Cloud Directory &amp; Session Super-Console
          </h1>
          <p className="text-[14px] text-muted-foreground max-w-2xl">
            Keyboard-first Cloud Directory search across SCIM 2.0 users &amp; groups, IBM SCIM
            extensions, and active OAuth2 grant inspection with Safe Mode-guarded revocation.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void fetchList(query, tab)}
          disabled={loadingList}
        >
          {loadingList ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Refresh
        </Button>
      </div>

      {experienceMode === "guided" ? (
        <div className="rounded-lg border border-primary/30 bg-[var(--guided-bg)] p-4 text-[13px] text-[var(--guided-text)] flex items-start gap-3">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <div className="space-y-1">
            <p className="font-semibold">Instant SCIM 2.0 + OAuth grant debugging</p>
            <p>
              Press <kbd className="rounded bg-card px-1.5 py-0.5 font-mono text-xs border border-border">/</kbd>{" "}
              anytime to search Cloud Directory by username, email, or display name. Loaded users
              are also automatically indexed inside <kbd className="rounded bg-card px-1.5 py-0.5 font-mono text-xs border border-border">⌘K</kbd>{" "}
              for instant cross-module jumps, and you can hand off any user directly to{" "}
              <strong>MFA Rescue</strong>.
            </p>
          </div>
        </div>
      ) : null}

      {/* Search & Mode Tabs */}
      <Tabs
        value={showTutor ? "tutor" : tab}
        onValueChange={(v) => {
          setQuery("");
          if (v === "tutor") {
            setShowTutor(true);
            return;
          }
          setShowTutor(false);
          setTab(v as "users" | "groups");
        }}
        className="space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="users" className="gap-1.5">
              <User className="h-3.5 w-3.5" />
              Users ({totalUsers})
            </TabsTrigger>
            <TabsTrigger value="groups" className="gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Groups ({totalGroups})
            </TabsTrigger>
            <TabsTrigger value="tutor" className="gap-1.5" data-testid="tab-scim-tutor">
              <Filter className="h-3.5 w-3.5" />
              Filter tutor
            </TabsTrigger>
          </TabsList>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchList(query, tab);
            }}
            className="flex items-center gap-2 flex-1 md:max-w-md"
          >
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                ref={searchInputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  tab === "users"
                    ? "Search userName, email, or name (press /)..."
                    : "Search SCIM group displayName..."
                }
                className="pl-9 bg-card"
              />
            </div>
            <Button type="submit" size="sm" disabled={loadingList}>
              Search
            </Button>
          </form>
        </div>

        {listError ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{listError}</span>
          </div>
        ) : null}

        {/* USERS SPLIT VIEW */}
        <TabsContent value="users" className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(["all", "active", "locked", "inactive"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={cn(
                  "px-2.5 py-1 rounded-md border font-medium cursor-pointer",
                  statusFilter === st
                    ? "bg-[var(--surface-selected)] border-[var(--border-selected)] text-foreground"
                    : "bg-card border-border text-muted-foreground hover:text-foreground"
                )}
              >
                {st[0].toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <DirectoryUserList />
            <UserInspector />
          </div>
        </TabsContent>

        {/* GROUPS TAB */}
          <DirectoryGroupsTab />
        <TabsContent value="tutor">
          <ScimFilterTutor />
        </TabsContent>
      </Tabs>
    </div>
    </DirectoryContext.Provider>
  );
}

"use client";

import { afterCommit } from "@/hooks/use-resource";
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import type {
  ApiActivityEntry,
  CommandProvider,
  ExperienceMode,
  ModuleHandoff,
  ProvisionedAppResult,
  TenantHealthSnapshot,
  TenantProfilePublic,
} from "@/lib/types";
import type { StudioModuleDefinition } from "@/lib/modules";
import { subscribeApiActivity } from "@/lib/studio-fetch";

export const DEMO_TENANT_PROFILE: TenantProfilePublic = {
  id: "__demo__",
  label: "Demo Tenant (Mock)",
  environment: "Dev",
  tenantUrl: "https://demo.verify.ibm.com",
  clientId: "demo-api-client-0194a2b8",
  hasClientSecret: true,
  createdAt: "2026-01-15T09:00:00.000Z",
  updatedAt: "2026-01-15T09:00:00.000Z",
  isDemo: true,
};

interface StudioContextValue {
  tenants: TenantProfilePublic[];
  tenantsLoading: boolean;
  refreshTenants: () => Promise<void>;
  activeTenantId: string | null;
  setActiveTenantId: (id: string | null) => void;
  activeTenant: TenantProfilePublic | null;
  // Multi-tenant compare slot (ready for Verify Sync & Flow Diff)
  compareTenantId: string | null;
  setCompareTenantId: (id: string | null) => void;
  compareTenant: TenantProfilePublic | null;
  // Environment & safety controls
  demoMode: boolean;
  setDemoMode: (enabled: boolean) => void;
  /** True when the active live tenant is read-only on the server (default). */
  safeMode: boolean;
  /** Arm read-only (lock) or request an unlock. Unlocking opens a reason dialog. */
  setSafeMode: (enabled: boolean) => void;
  /** Server-side write-unlock details for the active tenant, if unlocked. */
  safeModeUnlock: { reason: string; expiresAt?: string; persistent: boolean } | null;
  safeModeUnlockDialogOpen: boolean;
  setSafeModeUnlockDialogOpen: (open: boolean) => void;
  unlockTenantWrites: (reason: string, minutes: number | "always") => Promise<{ ok: boolean; message?: string }>;
  refreshSafeMode: () => Promise<void>;
  experienceMode: ExperienceMode;
  setExperienceMode: (mode: ExperienceMode) => void;
  theme: "dark" | "light";
  toggleTheme: () => void;
  // Global overlays & drawers
  referenceDrawerOpen: boolean;
  setReferenceDrawerOpen: (open: boolean) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  activityDrawerOpen: boolean;
  setActivityDrawerOpen: (open: boolean) => void;
  previewModule: StudioModuleDefinition | null;
  setPreviewModule: (mod: StudioModuleDefinition | null) => void;
  // Live API Activity telemetry
  apiActivity: ApiActivityEntry[];
  clearApiActivity: () => void;
  // Cached tenant connection health snapshots
  tenantHealth: Record<string, TenantHealthSnapshot>;
  recordTenantHealth: (snapshot: TenantHealthSnapshot) => void;
  // Typed Inter-Module Handoff Bus
  handoff: ModuleHandoff | null;
  dispatchHandoff: (payload: ModuleHandoff) => void;
  clearHandoff: () => void;
  handoffFromProvisionedApp: (app: ProvisionedAppResult, scopes?: string[]) => void;
  // Extensible Cmd+K provider registry (for future Directory/Session search)
  registerCommandProvider: (id: string, provider: CommandProvider) => () => void;
  getCommandProviders: () => CommandProvider[];
}

const StudioContext = createContext<StudioContextValue | undefined>(undefined);

const STORAGE_KEYS = {
  experienceMode: "verify-studio:experience-mode",
  demoMode: "verify-studio:demo-mode",
  activeTenantId: "verify-studio:active-tenant-id",
  compareTenantId: "verify-studio:compare-tenant-id",
  colorScheme: "color-scheme",
};

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [tenants, setTenants] = useState<TenantProfilePublic[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [activeTenantId, setActiveTenantIdState] = useState<string | null>(null);
  const [compareTenantId, setCompareTenantIdState] = useState<string | null>(null);
  const [demoMode, setDemoModeState] = useState<boolean>(true);
  // Live tenants are read-only until the server grants a time-boxed unlock.
  const [safeMode, setSafeModeState] = useState<boolean>(true);
  const [safeModeUnlock, setSafeModeUnlock] = useState<{ reason: string; expiresAt?: string; persistent: boolean } | null>(null);
  const [safeModeUnlockDialogOpen, setSafeModeUnlockDialogOpen] = useState(false);
  const [experienceMode, setExperienceModeState] = useState<ExperienceMode>("standard");
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  const [referenceDrawerOpen, setReferenceDrawerOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [activityDrawerOpen, setActivityDrawerOpen] = useState(false);
  const [previewModule, setPreviewModule] = useState<StudioModuleDefinition | null>(null);

  const [apiActivity, setApiActivity] = useState<ApiActivityEntry[]>([]);
  const [tenantHealth, setTenantHealth] = useState<Record<string, TenantHealthSnapshot>>({});
  const [handoff, setHandoff] = useState<ModuleHandoff | null>(null);

  const commandProvidersRef = useRef<Map<string, CommandProvider>>(new Map());

  const applyTheme = useCallback((nextTheme: "dark" | "light") => {
    setTheme(nextTheme);
    if (typeof document !== "undefined") {
      const html = document.documentElement;
      html.classList.remove("dark", "light");
      html.classList.add(nextTheme);
      const meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) {
        meta.setAttribute("content", nextTheme);
      }
    }
  }, []);

  const refreshTenants = useCallback(async () => {
    setTenantsLoading(true);
    try {
      const res = await fetch("/api/tenants", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { tenants: TenantProfilePublic[] };
        const list = data.tenants ?? [];
        setTenants(list);
        setActiveTenantIdState((prev) => {
          if (prev && list.some((t) => t.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      }
    } catch {
      // Keep current list on transient error
    } finally {
      setTenantsLoading(false);
    }
  }, []);

  // Subscribe to global instrumented studioFetch API Activity events
  useEffect(() => {
    return subscribeApiActivity((entry) => {
      setApiActivity((prev) => [entry, ...prev].slice(0, 60));
    });
  }, []);

  // Hydrate client preferences after the first render (no localStorage on the server).
  useEffect(() => afterCommit(() => {
    try {
      const savedExp = localStorage.getItem(STORAGE_KEYS.experienceMode);
      if (savedExp === "guided" || savedExp === "standard") {
        setExperienceModeState(savedExp);
      }
      const savedDemo = localStorage.getItem(STORAGE_KEYS.demoMode);
      if (savedDemo === "false") setDemoModeState(false);
      else if (savedDemo === "true") setDemoModeState(true);

      const savedTenantId = localStorage.getItem(STORAGE_KEYS.activeTenantId);
      if (savedTenantId) setActiveTenantIdState(savedTenantId);

      const savedCompareId = localStorage.getItem(STORAGE_KEYS.compareTenantId);
      if (savedCompareId) setCompareTenantIdState(savedCompareId);

      const savedScheme = localStorage.getItem(STORAGE_KEYS.colorScheme);
      applyTheme(savedScheme === "light" ? "light" : "dark");
    } catch {
      // Ignore storage restrictions
    }
    void refreshTenants();
  }), [applyTheme, refreshTenants]);

  // Cross-tab sync
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.colorScheme) {
        applyTheme(e.newValue === "light" ? "light" : "dark");
      } else if (e.key === STORAGE_KEYS.experienceMode) {
        if (e.newValue === "guided" || e.newValue === "standard") {
          setExperienceModeState(e.newValue);
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [applyTheme]);

  // Global keyboard shortcuts: Cmd+K (Command Palette), Cmd+/ (Protocol Reference), Cmd+J (API Activity)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      } else if (mod && e.key === "/") {
        e.preventDefault();
        setReferenceDrawerOpen((prev) => !prev);
      } else if (mod && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setActivityDrawerOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        if (referenceDrawerOpen) setReferenceDrawerOpen(false);
        if (activityDrawerOpen) setActivityDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [referenceDrawerOpen, activityDrawerOpen]);

  const setActiveTenantId = useCallback(
    (id: string | null) => {
      setActiveTenantIdState(id);
      if (id) {
        setDemoModeState(false);
        try {
          localStorage.setItem(STORAGE_KEYS.activeTenantId, id);
          localStorage.setItem(STORAGE_KEYS.demoMode, "false");
        } catch {}
      }
    },
    []
  );

  const setCompareTenantId = useCallback((id: string | null) => {
    setCompareTenantIdState(id);
    try {
      if (id) localStorage.setItem(STORAGE_KEYS.compareTenantId, id);
      else localStorage.removeItem(STORAGE_KEYS.compareTenantId);
    } catch {}
  }, []);

  const setDemoMode = useCallback((enabled: boolean) => {
    setDemoModeState(enabled);
    try {
      localStorage.setItem(STORAGE_KEYS.demoMode, String(enabled));
    } catch {}
  }, []);

  // Fall back to the saved tenant id while /api/tenants is still loading, so a
  // Safe Mode unlock opened early still targets the right tenant (the server
  // validates the id).
  const liveTenantId = demoMode
    ? null
    : (tenants.find((t) => t.id === activeTenantId) ?? tenants[0])?.id ??
      (tenants.length === 0 ? activeTenantId : null) ??
      null;

  const applySafeStatus = useCallback(
    (status: { readOnly?: boolean; unlock?: { reason: string; expiresAt?: string; persistent?: boolean } } | null) => {
      const readOnly = status?.readOnly !== false;
      setSafeModeState(readOnly);
      setSafeModeUnlock(
        !readOnly && status?.unlock
          ? { reason: status.unlock.reason, expiresAt: status.unlock.expiresAt, persistent: status.unlock.persistent === true }
          : null
      );
    },
    []
  );

  const refreshSafeMode = useCallback(async () => {
    if (!liveTenantId) {
      applySafeStatus({ readOnly: true });
      return;
    }
    try {
      const res = await fetch(`/api/safe-mode?tenantId=${encodeURIComponent(liveTenantId)}`, { cache: "no-store" });
      applySafeStatus(res.ok ? await res.json() : { readOnly: true });
    } catch {
      applySafeStatus({ readOnly: true });
    }
  }, [liveTenantId, applySafeStatus]);

  // Sync with the server whenever the live tenant changes, and re-check periodically
  // so an expired unlock re-arms read-only in the UI.
  useEffect(() => {
    const cancel = afterCommit(refreshSafeMode);
    const timer = window.setInterval(() => void refreshSafeMode(), 30_000);
    return () => {
      cancel();
      window.clearInterval(timer);
    };
  }, [refreshSafeMode]);

  const postSafeMode = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!liveTenantId) return { ok: false, message: "No live tenant selected." };
      try {
        const res = await fetch("/api/safe-mode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tenantId: liveTenantId, ...payload }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, message: data?.messageDescription ?? `HTTP ${res.status}` };
        }
        applySafeStatus(data);
        return { ok: true };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : "Network error" };
      }
    },
    [liveTenantId, applySafeStatus]
  );

  const setSafeMode = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        void postSafeMode({ action: "lock" });
      } else {
        setSafeModeUnlockDialogOpen(true);
      }
    },
    [postSafeMode]
  );

  const unlockTenantWrites = useCallback(
    (reason: string, minutes: number | "always") => postSafeMode({ action: "unlock", reason, minutes }),
    [postSafeMode]
  );

  const setExperienceMode = useCallback((mode: ExperienceMode) => {
    setExperienceModeState(mode);
    try {
      localStorage.setItem(STORAGE_KEYS.experienceMode, mode);
    } catch {}
  }, []);

  const toggleTheme = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      localStorage.setItem(STORAGE_KEYS.colorScheme, next);
    } catch {}
  }, [theme, applyTheme]);

  const clearApiActivity = useCallback(() => setApiActivity([]), []);

  const recordTenantHealth = useCallback((snapshot: TenantHealthSnapshot) => {
    setTenantHealth((prev) => ({ ...prev, [snapshot.tenantId]: snapshot }));
  }, []);

  const dispatchHandoff = useCallback((payload: ModuleHandoff) => {
    setHandoff(payload);
  }, []);

  const clearHandoff = useCallback(() => {
    setHandoff(null);
  }, []);

  const handoffFromProvisionedApp = useCallback(
    (app: ProvisionedAppResult, scopes?: string[]) => {
      setHandoff({
        kind: "app-to-xray",
        appName: app.name,
        clientId: app.clientId,
        clientSecret: app.clientSecret,
        protocol: app.protocol,
        scopes: scopes ?? ["openid", "profile", "email"],
        fromModule: "app-wizard",
      });
    },
    []
  );

  const registerCommandProvider = useCallback(
    (id: string, provider: CommandProvider) => {
      commandProvidersRef.current.set(id, provider);
      return () => {
        commandProvidersRef.current.delete(id);
      };
    },
    []
  );

  const getCommandProviders = useCallback(
    () => Array.from(commandProvidersRef.current.values()),
    []
  );

  const activeTenant = demoMode
    ? DEMO_TENANT_PROFILE
    : tenants.find((t) => t.id === activeTenantId) ?? tenants[0] ?? null;

  const compareTenant = compareTenantId
    ? compareTenantId === "__demo__"
      ? DEMO_TENANT_PROFILE
      : tenants.find((t) => t.id === compareTenantId) ?? null
    : null;

  return (
    <StudioContext.Provider
      value={{
        tenants,
        tenantsLoading,
        refreshTenants,
        activeTenantId,
        setActiveTenantId,
        activeTenant,
        compareTenantId,
        setCompareTenantId,
        compareTenant,
        demoMode,
        setDemoMode,
        safeMode,
        setSafeMode,
        safeModeUnlock,
        safeModeUnlockDialogOpen,
        setSafeModeUnlockDialogOpen,
        unlockTenantWrites,
        refreshSafeMode,
        experienceMode,
        setExperienceMode,
        theme,
        toggleTheme,
        referenceDrawerOpen,
        setReferenceDrawerOpen,
        commandPaletteOpen,
        setCommandPaletteOpen,
        activityDrawerOpen,
        setActivityDrawerOpen,
        previewModule,
        setPreviewModule,
        apiActivity,
        clearApiActivity,
        tenantHealth,
        recordTenantHealth,
        handoff,
        dispatchHandoff,
        clearHandoff,
        handoffFromProvisionedApp,
        registerCommandProvider,
        getCommandProviders,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

export function useStudio() {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error("useStudio must be used inside StudioProvider");
  }
  return ctx;
}

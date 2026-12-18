"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useResource } from "@/hooks/use-resource";
import { useStudio } from "@/components/providers/studio-provider";
import { studioFetch } from "@/lib/studio-fetch";
import { lintTheme, type ThemeFinding, type ThemeReport } from "@/lib/themes/engine";
import { parseThemeZip, singleFile, STYLE_FILE } from "@/lib/themes/package";
import { ZipError } from "@/lib/themes/zip";

export interface ThemeReg {
  id: string;
  name: string;
  description?: string;
}

export const LOGIN_FILE = "authentication/login/cloud_directory/user_login/default/cloud_directory_login.html";
export const EDITABLE_FILES = [
  { path: STYLE_FILE, label: "page_style.css (CSS overrides)" },
  { path: LOGIN_FILE, label: "Login page (cloud directory)" },
  { path: "common/page_components/default/page_header.html", label: "Page header (logo)" },
  { path: "common/page_components/default/page_footer.html", label: "Page footer" },
];

type Err = { messageId?: string; messageDescription?: string; findings?: ThemeFinding[]; hint?: string };

export function useThemeState() {
  const { activeTenant, demoMode, safeMode, setSafeModeUnlockDialogOpen } = useStudio();
  const sandbox = demoMode || !activeTenant;
  const tenantLabel = sandbox ? "Practice Tenant" : activeTenant!.label;
  const tenantQs = sandbox ? "demoMode=true" : `tenantId=${encodeURIComponent(activeTenant!.id)}`;
  const tenantBody = useMemo(() => (sandbox ? { demoMode: true } : { tenantId: activeTenant!.id }), [sandbox, activeTenant]);
  const tenantHost = sandbox ? null : activeTenant!.tenantUrl ?? null;

  const [path, setPath] = useState(STYLE_FILE);
  const [text, setText] = useState("");
  const [loaded, setLoaded] = useState("");
  const [master, setMaster] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<ThemeFinding[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pkg, setPkg] = useState<{ name: string; report: ThemeReport } | null>(null);
  const [pkgError, setPkgError] = useState<string | null>(null);

  const themesRes = useResource(tenantQs, async (signal) => {
    const res = await studioFetch(`/api/verify/themes?${tenantQs}`, { signal });
    const data = (await res.json().catch(() => ({}))) as { themes?: ThemeReg[] } & Err;
    return { list: data.themes ?? [], error: res.ok ? null : [data.messageDescription, data.hint].filter(Boolean).join(" ") };
  });
  const themes = useMemo(() => themesRes.data?.list ?? [], [themesRes.data]);
  const [pickedTheme, setThemeId] = useState("default");
  const themeId = themes.some((x) => x.id === pickedTheme) ? pickedTheme : themes[0]?.id ?? "default";

  const fileKey = themes.length ? `${tenantQs}&themeId=${encodeURIComponent(themeId)}&path=${encodeURIComponent(path)}` : null;
  const fileRes = useResource(fileKey, async (signal) => {
    const res = await studioFetch(`/api/verify/themes/file?${fileKey}`, { signal });
    const data = (await res.json().catch(() => ({}))) as { text?: string } & Err;
    return res.ok ? { text: data.text ?? "", error: null } : { text: "", error: data.messageDescription ?? "Couldn't read the file." };
  });
  const loadFile = fileRes.reload;
  // Each fetched copy of the file (new file, or a reload) resets the editor and the
  // file-specific results (adjust state during render).
  const [shown, setShown] = useState<typeof fileRes.data>(undefined);
  if (fileRes.data && shown !== fileRes.data) {
    setShown(fileRes.data);
    setText(fileRes.data.text);
    setLoaded(fileRes.data.text);
    setError(fileRes.data.error ?? themesRes.data?.error ?? null);
    setSaved(null);
    setBlocked([]);
    setMaster(null);
  }
  const [themesErr, setThemesErr] = useState<typeof themesRes.data>(undefined);
  if (themesRes.data && themesErr !== themesRes.data) {
    setThemesErr(themesRes.data);
    if (themesRes.data.error) setError(themesRes.data.error);
  }

  const compareMaster = useCallback(async () => {
    setBusy("master");
    try {
      const res = await studioFetch(`/api/verify/themes/file?${tenantQs}&themeId=master&path=${encodeURIComponent(path)}`);
      const data = (await res.json().catch(() => ({}))) as { text?: string } & Err;
      setMaster(res.ok ? data.text ?? "" : null);
      if (!res.ok) setError(data.messageDescription ?? "Couldn't read IBM's master copy.");
    } finally {
      setBusy(null);
    }
  }, [tenantQs, path]);

  const report = useMemo(() => lintTheme(singleFile(path, text)), [path, text]);
  const dirty = text !== loaded;

  const save = useCallback(async () => {
    if (!sandbox && safeMode) {
      setSafeModeUnlockDialogOpen(true);
      return;
    }
    setBusy("save");
    setSaved(null);
    setBlocked([]);
    try {
      const res = await studioFetch("/api/verify/themes/file", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...tenantBody, themeId, path, text }),
      });
      const data = (await res.json().catch(() => ({}))) as { backup?: string } & Err;
      if (!res.ok) {
        setBlocked(data.findings ?? []);
        setError(data.messageDescription ?? "Save failed.");
        if (data.messageId === "SAFE_MODE_READ_ONLY") setSafeModeUnlockDialogOpen(true);
        return;
      }
      setError(null);
      setLoaded(text);
      setSaved(data.backup ? `Saved. The previous version is kept as ${data.backup}.` : "Saved. It's live for this theme now.");
    } finally {
      setBusy(null);
    }
  }, [sandbox, safeMode, setSafeModeUnlockDialogOpen, tenantBody, themeId, path, text]);

  const lintZip = useCallback(async (name: string, buf: Uint8Array) => {
    setPkgError(null);
    setPkg(null);
    try {
      const p = await parseThemeZip(buf);
      setPkg({ name, report: lintTheme(p) });
    } catch (e) {
      setPkgError(e instanceof ZipError ? e.message : "That isn't a zip file Theme Studio can read.");
    }
  }, []);

  const lintDownloaded = useCallback(async (customizedOnly: boolean) => {
    setBusy("package");
    setPkgError(null);
    try {
      const res = await studioFetch(`/api/verify/themes/package?${tenantQs}&themeId=${encodeURIComponent(themeId)}&customizedOnly=${customizedOnly}`);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as Err;
        setPkgError(data.messageDescription ?? "Download failed.");
        return;
      }
      await lintZip(`${themeId}${customizedOnly ? " (customised files)" : ""}`, new Uint8Array(await res.arrayBuffer()));
    } finally {
      setBusy(null);
    }
  }, [tenantQs, themeId, lintZip]);

  return {
    sandbox, tenantLabel, tenantQs, tenantHost, safeMode,
    themes, themeId, setThemeId, path, setPath, text, setText, dirty, master, compareMaster, report,
    error, blocked, saved, busy: busy ?? (fileRes.loading && fileKey ? "load" : null), save, reload: loadFile,
    pkg, pkgError, lintZip, lintDownloaded,
  };
}

export type ThemeState = ReturnType<typeof useThemeState>;
export const ThemeContext = createContext<ThemeState | null>(null);
export function useTheme(): ThemeState {
  const s = useContext(ThemeContext);
  if (!s) throw new Error("useTheme outside ThemeContext");
  return s;
}

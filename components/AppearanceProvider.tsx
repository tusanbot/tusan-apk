"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type ThemeMode = "system" | "light" | "dark";
export type AccentColor = "emerald" | "blue" | "violet" | "amber" | "rose";
export type FontChoice = "vazirmatn" | "system" | "markazi" | "estedad" | "sahel" | "shabnam" | "samim" | "parastoo" | "gandom" | "lalezar" | "tanha";
export type Density = "comfortable" | "compact";
export type TextScale = "90" | "100" | "110";
export type AppearanceSettings = {
  mode: ThemeMode;
  accent: AccentColor;
  font: FontChoice;
  density: Density;
  textScale: TextScale;
  reducedMotion: boolean;
};
const STORAGE_KEY = "tusan-appearance-v1";
const defaults: AppearanceSettings = { mode: "system", accent: "emerald", font: "vazirmatn", density: "comfortable", textScale: "100", reducedMotion: false };
type ContextValue = { settings: AppearanceSettings; update: <K extends keyof AppearanceSettings>(key: K, value: AppearanceSettings[K]) => void; reset: () => void; resolvedMode: "light" | "dark" };
const AppearanceContext = createContext<ContextValue | null>(null);

function readSettings(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) { const legacy = localStorage.getItem("tusan-theme"); return { ...defaults, mode: legacy === "dark" || legacy === "light" ? legacy : "system" }; }
    const value = JSON.parse(raw) as Partial<AppearanceSettings>;
    return {
      mode: value.mode === "light" || value.mode === "dark" || value.mode === "system" ? value.mode : defaults.mode,
      accent: ["emerald","blue","violet","amber","rose"].includes(value.accent ?? "") ? value.accent as AccentColor : defaults.accent,
      font: ["markazi","system","estedad","sahel","shabnam","samim","parastoo","gandom","lalezar","tanha"].includes(value.font ?? "") ? value.font as FontChoice : defaults.font,
      density: value.density === "compact" || value.density === "comfortable" ? value.density : defaults.density,
      textScale: value.textScale === "90" || value.textScale === "110" || value.textScale === "100" ? value.textScale : defaults.textScale,
      reducedMotion: typeof value.reducedMotion === "boolean" ? value.reducedMotion : defaults.reducedMotion
    };
  } catch { return defaults; }
}

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettings>(defaults);
  const [systemDark, setSystemDark] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setSettings(readSettings());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(media.matches);
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener("change", listener);
    setReady(true);
    return () => media.removeEventListener("change", listener);
  }, []);
  const resolvedMode = settings.mode === "system" ? (systemDark ? "dark" : "light") : settings.mode;
  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    root.dataset.theme = resolvedMode;
    root.dataset.themeMode = settings.mode;
    root.dataset.accent = settings.accent;
    root.dataset.font = settings.font;
    root.dataset.density = settings.density;
    root.dataset.motion = settings.reducedMotion ? "reduced" : "full";
    root.style.setProperty("--font-scale", String(Number(settings.textScale) / 100));
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute("content", resolvedMode === "dark" ? "#0b171d" : "#f3f6f7");
    if (ready) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* Storage may be unavailable in private contexts. */ }
    }
  }, [settings, resolvedMode, ready]);
  const update = useCallback(<K extends keyof AppearanceSettings>(key: K, value: AppearanceSettings[K]) => {
    setSettings(current => ({ ...current, [key]: value }));
  }, []);
  const reset = useCallback(() => setSettings(defaults), []);
  const value = useMemo(() => ({ settings, update, reset, resolvedMode }), [settings, update, reset, resolvedMode]);
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error("useAppearance must be used inside AppearanceProvider");
  return value;
}

export const appearanceDefaults = defaults;

"use client";

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
let nativeLifecycleBound = false;
let nativeAuthCallbackBound = false;
const nativeAuthCallbackTasks = new Map<string, Promise<boolean>>();
const completedNativeAuthCodes = new Set<string>();

const AUTH_STORAGE_KEY = "sb-jpetkaqdiqczhflzdmsj-auth-token";

const nativeAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    const stored = await Preferences.get({ key });
    if (stored.value !== null) return stored.value;

    // One-time migration from the previous WebView localStorage adapter.
    // Keep the old value until the native write succeeds.
    try {
      const legacy = window.localStorage.getItem(key);
      if (legacy !== null) {
        await Preferences.set({ key, value: legacy });
        try {
          window.localStorage.removeItem(key);
        } catch {
          // A stale legacy copy is harmless if WebView storage is unavailable.
        }
        return legacy;
      }
    } catch {
      // Storage can be temporarily unavailable; Supabase will surface a
      // storage error instead of silently treating the user as signed out.
    }
    return null;
  },
  setItem(key: string, value: string): Promise<void> {
    return Preferences.set({ key, value });
  },
  removeItem(key: string): Promise<void> {
    return Preferences.remove({ key });
  },
};

async function handleNativeAuthCallback(current: SupabaseClient, url: string) {
  try {
    const callback = new URL(url);
    if (
      callback.protocol !== "ir.tusancn.tools:" ||
      callback.hostname !== "auth" ||
      callback.pathname !== "/callback"
    ) return;
    const code = callback.searchParams.get("code");
    if (!code || completedNativeAuthCodes.has(code)) return;

    // appUrlOpen and getLaunchUrl can report the same cold-start callback.
    // Share one exchange promise so a one-time PKCE code is never consumed twice.
    const existing = nativeAuthCallbackTasks.get(code);
    if (existing) {
      await existing;
      return;
    }
    const task = current.auth.exchangeCodeForSession(url).then(({ error }) => {
      if (error) {
        // Keep any existing local session intact if a callback is stale or invalid.
        console.warn("Native authentication callback could not be exchanged.", error.message);
        return false;
      }
      completedNativeAuthCodes.add(code);
      if (completedNativeAuthCodes.size > 16) {
        const oldest = completedNativeAuthCodes.values().next().value;
        if (oldest) completedNativeAuthCodes.delete(oldest);
      }
      return true;
    });
    nativeAuthCallbackTasks.set(code, task);
    try {
      await task;
    } finally {
      nativeAuthCallbackTasks.delete(code);
    }
  } catch {
    // Ignore unrelated app URLs and malformed callback payloads.
  }
}

export function getAppSupabase(): SupabaseClient | null {
  // Client Components are also rendered on the server for static generation.
  // Do not create a browser-backed Supabase client during that render.
  if (typeof window === "undefined") return null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://jpetkaqdiqczhflzdmsj.supabase.co";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_g4ERHsD21O1sFufDJqaruQ_o9LpVQI-";
  if (!url || !key) return null;

  if (!client) {
    const native = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
    client = createClient(url, key, {
      auth: {
        // Preserve the established key so existing sessions migrate instead
        // of creating a second, apparently logged-out auth store.
        storageKey: AUTH_STORAGE_KEY,
        storage: native ? nativeAuthStorage : window.localStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    });
  }

  // Capacitor custom-scheme callbacks must be exchanged inside the app so
  // the PKCE verifier stored in native Preferences remains available.
  if (!nativeAuthCallbackBound && Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    nativeAuthCallbackBound = true;
    const current = client;
    void App.addListener("appUrlOpen", ({ url: callbackUrl }) => {
      void handleNativeAuthCallback(current, callbackUrl);
    });
    void App.getLaunchUrl().then((launch) => {
      if (launch?.url) void handleNativeAuthCallback(current, launch.url);
    }).catch(() => {
      // No launch URL is normal when the app is opened from its launcher icon.
    });
  }

  // Supabase's browser visibility handling does not cover every Capacitor
  // lifecycle transition consistently. Resume refresh when Android returns
  // to the foreground; backgrounding must not clear the persisted session.
  if (!nativeLifecycleBound && Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    nativeLifecycleBound = true;
    void App.addListener("appStateChange", ({ isActive }) => {
      const current = client;
      if (!current) return;
      if (isActive) {
        // Resume the refresh scheduler without forcing a token rotation on
        // every foreground transition. Supabase handles expiry and retries.
        void current.auth.startAutoRefresh();
      } else {
        void current.auth.stopAutoRefresh();
      }
    });
  }

  return client;
}

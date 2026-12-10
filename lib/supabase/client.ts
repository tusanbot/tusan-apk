"use client";

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
let nativeLifecycleBound = false;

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

  // Supabase's browser visibility handling does not cover every Capacitor
  // lifecycle transition consistently. Resume refresh when Android returns
  // to the foreground; backgrounding must not clear the persisted session.
  if (!nativeLifecycleBound && Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    nativeLifecycleBound = true;
    void App.addListener("appStateChange", ({ isActive }) => {
      const current = client;
      if (!current) return;
      if (isActive) {
        void current.auth.startAutoRefresh();
        void current.auth.refreshSession().catch(() => {
          // A temporary network error is not a logout. Keep persisted auth data.
        });
      } else {
        void current.auth.stopAutoRefresh();
      }
    });
  }

  return client;
}

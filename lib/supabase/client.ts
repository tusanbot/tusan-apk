"use client";

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
let nativeLifecycleBound = false;

export function getAppSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://jpetkaqdiqczhflzdmsj.supabase.co";
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_g4ERHsD21O1sFufDJqaruQ_o9LpVQI-";
  if (!url || !key) return null;

  if (!client) {
    client = createClient(url, key, {
      auth: {
        // Keep this key stable across app releases. Capacitor's WebView storage
        // survives navigation, Activity recreation and ordinary app restarts.
        storageKey: "sb-jpetkaqdiqczhflzdmsj-auth-token",
        storage: typeof window === "undefined" ? undefined : window.localStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    });
  }

  // Supabase's browser visibility handling does not cover every Capacitor
  // lifecycle transition consistently. Explicitly resume token refresh when
  // the native app returns to the foreground. A temporary network error must
  // never be interpreted as a user logout.
  if (!nativeLifecycleBound && Capacitor.isNativePlatform()) {
    nativeLifecycleBound = true;
    void App.addListener("appStateChange", ({ isActive }) => {
      const current = client;
      if (!current) return;
      if (isActive) {
        void current.auth.startAutoRefresh();
        void current.auth.refreshSession().catch(() => {
          // Keep the locally persisted session; retry on the next resume/network recovery.
        });
      } else {
        void current.auth.stopAutoRefresh();
      }
    });
  }

  return client;
}

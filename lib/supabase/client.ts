"use client";

import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { SecureStoragePlugin } from "capacitor-secure-storage-plugin";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;
let nativeLifecycleBound = false;
let nativeAuthCallbackBound = false;
let nativeAuthCallbackBinding: Promise<void> | null = null;
let nativeLifecycleBinding: Promise<void> | null = null;
let nativeRecoveryPending = false;
const NATIVE_RECOVERY_KEY = "tusan-auth-recovery-pending";
const nativeAuthCallbackTasks = new Map<string, Promise<boolean>>();
const completedNativeAuthCodes = new Set<string>();

const AUTH_STORAGE_KEY = "sb-jpetkaqdiqczhflzdmsj-auth-token";

const isMissingSecureValue = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("Item with specified key does not exist")
    || message.includes("Item with given key does not exist");
};

const nativeAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      const stored = await SecureStoragePlugin.get({ key });
      return stored.value;
    } catch (error) {
      // Only a genuinely missing secure entry may trigger legacy migration.
      // Key invalidation or decryption failures must never fall back to plaintext.
      if (!isMissingSecureValue(error)) throw error;
    }

    const legacy = await Preferences.get({ key });
    if (legacy.value === null) {
      // One-time migration from the previous WebView localStorage adapter.
      try {
        const webLegacy = window.localStorage.getItem(key);
        if (webLegacy !== null) {
          await SecureStoragePlugin.set({ key, value: webLegacy });
          try { window.localStorage.removeItem(key); } catch { /* best effort */ }
          return webLegacy;
        }
      } catch {
        // Preserve storage errors; do not silently sign the user out.
        throw new Error("Secure authentication storage migration failed.");
      }
      return null;
    }

    // Migrate existing Preferences sessions without losing the session if
    // secure storage cannot persist the encrypted copy.
    await SecureStoragePlugin.set({ key, value: legacy.value });
    await Preferences.remove({ key });
    return legacy.value;
  },
  async setItem(key: string, value: string): Promise<void> {
    await SecureStoragePlugin.set({ key, value });
  },
  async removeItem(key: string): Promise<void> {
    try {
      await SecureStoragePlugin.remove({ key });
    } catch (error) {
      if (!isMissingSecureValue(error)) throw error;
    }
    await Preferences.remove({ key });
    try { window.localStorage.removeItem(key); } catch { /* best effort */ }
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
    const task = current.auth.exchangeCodeForSession(code).then(({ error }) => {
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
      const exchanged = await task;
      if (exchanged && await hasPendingNativePasswordRecovery() && window.location.pathname !== "/tools/ai-profile") {
        window.location.replace("/tools/ai-profile?recovery=1");
      }
    } finally {
      nativeAuthCallbackTasks.delete(code);
    }
  } catch {
    // Ignore unrelated app URLs and malformed callback payloads.
  }
}

export async function hasPendingNativePasswordRecovery(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return false;
  if (nativeRecoveryPending) return true;
  try {
    const stored = await Preferences.get({ key: NATIVE_RECOVERY_KEY });
    nativeRecoveryPending = stored.value === "1";
  } catch {
    // The in-memory event flag remains usable if Preferences is temporarily unavailable.
  }
  return nativeRecoveryPending;
}

export async function clearPendingNativePasswordRecovery(): Promise<void> {
  nativeRecoveryPending = false;
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
  try {
    await Preferences.remove({ key: NATIVE_RECOVERY_KEY });
  } catch {
    // A stale marker is harmless after a successful password update; the next recovery flow overwrites it.
  }
}

async function bindNativeAuthCallbacks(current: SupabaseClient): Promise<void> {
  if (nativeAuthCallbackBound) return;
  if (nativeAuthCallbackBinding) return nativeAuthCallbackBinding;

  nativeAuthCallbackBinding = (async () => {
    try {
      await App.addListener("appUrlOpen", ({ url: callbackUrl }) => {
        void handleNativeAuthCallback(current, callbackUrl);
      });
      nativeAuthCallbackBound = true;
    } catch (error) {
      console.warn("Native authentication URL listener could not be registered.", error);
    }

    // Read the cold-start URL even if listener registration failed. A later
    // getAppSupabase() call can retry the listener without losing this callback.
    try {
      const launch = await App.getLaunchUrl();
      if (launch?.url) await handleNativeAuthCallback(current, launch.url);
    } catch {
      // No launch URL is normal when the app is opened from its launcher icon.
    }
  })().finally(() => {
    nativeAuthCallbackBinding = null;
  });

  return nativeAuthCallbackBinding;
}

async function bindNativeLifecycle(current: SupabaseClient): Promise<void> {
  if (nativeLifecycleBound) return;
  if (nativeLifecycleBinding) return nativeLifecycleBinding;

  nativeLifecycleBinding = (async () => {
    try {
      await App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) {
          // Resume without forcing a token rotation on every foreground transition.
          void current.auth.startAutoRefresh();
        } else {
          void current.auth.stopAutoRefresh();
        }
      });
      nativeLifecycleBound = true;
    } catch (error) {
      console.warn("Native app lifecycle listener could not be registered.", error);
    }
  })().finally(() => {
    nativeLifecycleBinding = null;
  });

  return nativeLifecycleBinding;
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
    if (native) {
      // Capture recovery events globally: the callback can arrive before the
      // profile screen mounts, especially after a cold start from an email link.
      client.auth.onAuthStateChange((event) => {
        if (event === "PASSWORD_RECOVERY") {
          nativeRecoveryPending = true;
          void Preferences.set({ key: NATIVE_RECOVERY_KEY, value: "1" }).catch(() => {
            // The in-memory marker still covers the current process.
          });
        } else if (event === "SIGNED_OUT") {
          void clearPendingNativePasswordRecovery();
        }
      });
    }
  }

  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    const current = client;
    void bindNativeAuthCallbacks(current);
    void bindNativeLifecycle(current);
  }

  return client;
}

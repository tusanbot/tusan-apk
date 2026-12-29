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
let nativeAuthCallbackError: string | null = null;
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

function publishNativeAuthCallbackError(message: string, code?: string) {
  nativeAuthCallbackError = message;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("tusan:native-auth-error", { detail: { message } }));
  }
  // Never log callback URLs, authorization codes, PKCE verifiers, or tokens.
  if (code) console.warn("Native authentication callback failed.", code);
}

export function getNativeAuthCallbackError(): string | null {
  return nativeAuthCallbackError;
}

async function handleNativeAuthCallback(current: SupabaseClient, url: string): Promise<void> {
  let callback: URL;
  try { callback = new URL(url); } catch { return; }
  if (callback.protocol !== "ir.tusancn.tools:" || callback.hostname !== "auth" || callback.pathname !== "/callback") return;

  const providerError = callback.searchParams.get("error");
  if (providerError) {
    publishNativeAuthCallbackError("ورود گوگل کامل نشد. حساب را انتخاب کنید و دوباره تلاش کنید.", providerError);
    return;
  }
  const code = callback.searchParams.get("code");
  if (!code) {
    publishNativeAuthCallbackError("پاسخ بازگشت از گوگل ناقص بود. لطفاً دوباره وارد شوید.", "missing_oauth_code");
    return;
  }
  if (completedNativeAuthCodes.has(code)) return;

  // appUrlOpen and getLaunchUrl can report the same cold-start callback.
  // Share one exchange promise so a one-time PKCE code is never consumed twice.
  const existing = nativeAuthCallbackTasks.get(code);
  if (existing) { await existing; return; }

  const task = (async () => {
    const { data, error } = await current.auth.exchangeCodeForSession(code);
    if (error) {
      const errorCode = "code" in error && typeof error.code === "string" ? error.code : "oauth_exchange_failed";
      const errorMessage = error.message.toLowerCase();
      let message = "تبدیل پاسخ گوگل به نشست کاربری انجام نشد. اتصال اینترنت را بررسی و دوباره تلاش کنید.";
      if (/bad_code_verifier|flow_state_not_found|code_verifier/.test(errorCode + " " + errorMessage)) {
        message = "اطلاعات امن ورود برای تأیید پاسخ گوگل پیدا نشد. صفحه ورود را دوباره از داخل اپلیکیشن باز کنید.";
      } else if (/invalid_grant|invalid.*code|code.*(expired|used)/.test(errorCode + " " + errorMessage)) {
        message = "لینک ورود گوگل منقضی یا قبلاً استفاده شده است. دوباره وارد شوید.";
      } else if (/network|fetch failed|timeout/.test(errorMessage)) {
        message = "ارتباط با سرویس احراز هویت برقرار نشد. اینترنت را بررسی و دوباره تلاش کنید.";
      }
      publishNativeAuthCallbackError(message, errorCode);
      return false;
    }
    if (!data.session?.user) {
      publishNativeAuthCallbackError("گوگل پاسخ ورود را پذیرفت، اما نشست کاربری ایجاد نشد.", "oauth_session_missing");
      return false;
    }
    nativeAuthCallbackError = null;
    completedNativeAuthCodes.add(code);
    if (completedNativeAuthCodes.size > 16) {
      const oldest = completedNativeAuthCodes.values().next().value;
      if (oldest) completedNativeAuthCodes.delete(oldest);
    }
    if (await hasPendingNativePasswordRecovery() && window.location.pathname !== "/tools/ai-profile") {
      window.location.replace("/tools/ai-profile?recovery=1");
    }
    return true;
  })();

  nativeAuthCallbackTasks.set(code, task);
  try {
    await task;
  } catch (error) {
    const candidate = error && typeof error === "object" ? error as { code?: unknown; message?: unknown } : {};
    const errorCode = typeof candidate.code === "string" ? candidate.code : "oauth_callback_exception";
    const detail = typeof candidate.message === "string" ? candidate.message.toLowerCase() : "";
    const message = /secure|storage|decrypt|keystore/.test(detail)
      ? "ذخیره‌سازی امن ورود در دستگاه در دسترس نیست. برنامه را ببندید و دوباره باز کنید."
      : "پردازش پاسخ ورود گوگل در برنامه ناموفق بود. دوباره تلاش کنید.";
    publishNativeAuthCallbackError(message, errorCode);
  } finally {
    nativeAuthCallbackTasks.delete(code);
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
    // Do not mark the listener as bound until Capacitor confirms registration.
    await App.addListener("appUrlOpen", ({ url: callbackUrl }) => {
      void handleNativeAuthCallback(current, callbackUrl);
    });
    nativeAuthCallbackBound = true;

    // getLaunchUrl covers a callback that opened a terminated app. The same
    // callback may also arrive through appUrlOpen, so exchange is deduplicated.
    try {
      const launch = await App.getLaunchUrl();
      if (launch?.url) await handleNativeAuthCallback(current, launch.url);
    } catch (error) {
      const candidate = error && typeof error === "object" ? error as { code?: unknown } : {};
      console.warn("Native launch URL could not be inspected.", typeof candidate.code === "string" ? candidate.code : "launch_url_unavailable");
    }
  })().finally(() => {
    nativeAuthCallbackBinding = null;
  });

  return nativeAuthCallbackBinding;
}

export async function prepareNativeAuthCallbacks(): Promise<void> {
  const current = getAppSupabase();
  if (!current) throw new Error("سرویس ورود در دسترس نیست.");
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    await bindNativeAuthCallbacks(current);
  }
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
    void bindNativeAuthCallbacks(current).catch((error) => {
      const candidate = error && typeof error === "object" ? error as { code?: unknown } : {};
      publishNativeAuthCallbackError("ثبت پیوند بازگشت ورود در برنامه انجام نشد. برنامه را دوباره باز کنید و تلاش کنید.", typeof candidate.code === "string" ? candidate.code : "listener_registration_failed");
    });
    void bindNativeLifecycle(current);
  }

  return client;
}

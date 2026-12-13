"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import type { SupabaseClient } from "@supabase/supabase-js";

type DeviceIdentityPlugin = {
  getFingerprint(): Promise<{ fingerprintHash: string; platform: "android" }>;
};

const DeviceIdentity = registerPlugin<DeviceIdentityPlugin>("TosanDeviceIdentity");
const registeredUsers = new Map<string, string>();
const WEB_DEVICE_KEY = "tusan-device-installation";

async function getWebFingerprint(): Promise<string> {
  let installationId = window.localStorage.getItem(WEB_DEVICE_KEY);
  if (!installationId) {
    installationId = globalThis.crypto.randomUUID();
    window.localStorage.setItem(WEB_DEVICE_KEY, installationId);
  }
  const bytes = new TextEncoder().encode("ir.tusancn.tools:" + installationId);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

export async function registerCurrentDevice(
  supabase: SupabaseClient,
): Promise<{ ok: boolean; reason?: string; fingerprintHash?: string }> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (sessionError || !userId) return { ok: false, reason: "authentication_required" };

  const cachedFingerprint = registeredUsers.get(userId);
  if (cachedFingerprint) return { ok: true, fingerprintHash: cachedFingerprint };

  try {
    let fingerprintHash: string;
    let platform: "android" | "web";
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
      const identity = await DeviceIdentity.getFingerprint();
      fingerprintHash = identity.fingerprintHash;
      platform = "android";
    } else {
      fingerprintHash = await getWebFingerprint();
      platform = "web";
    }

    if (!/^[0-9a-f]{64}$/.test(fingerprintHash)) {
      return { ok: false, reason: "invalid_device_identity" };
    }
    const { data, error } = await supabase.rpc("register_app_device", {
      p_device_fingerprint_hash: fingerprintHash,
      p_platform: platform,
    });
    if (error || !data || typeof data !== "object") {
      return { ok: false, reason: "device_registration_failed" };
    }
    const result = data as { ok?: boolean; reason?: string };
    if (!result.ok) return { ok: false, reason: result.reason || "device_registration_failed" };
    registeredUsers.set(userId, fingerprintHash);
    return { ok: true, fingerprintHash };
  } catch {
    return { ok: false, reason: "device_registration_failed" };
  }
}

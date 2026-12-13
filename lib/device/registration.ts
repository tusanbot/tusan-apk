"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import type { SupabaseClient } from "@supabase/supabase-js";

type DeviceIdentityPlugin = {
  getFingerprint(): Promise<{ fingerprintHash: string; platform: "android" }>;
};

const DeviceIdentity = registerPlugin<DeviceIdentityPlugin>("TosanDeviceIdentity");
const registeredUsers = new Set<string>();

export async function registerCurrentDevice(supabase: SupabaseClient): Promise<{ ok: boolean; reason?: string }> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
    // Device-level anti-abuse is currently enforced for the Android application.
    return { ok: true };
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id;
  if (sessionError || !userId) return { ok: false, reason: "authentication_required" };
  if (registeredUsers.has(userId)) return { ok: true };

  try {
    const identity = await DeviceIdentity.getFingerprint();
    if (!/^[0-9a-f]{64}$/.test(identity.fingerprintHash)) {
      return { ok: false, reason: "invalid_device_identity" };
    }
    const { data, error } = await supabase.rpc("register_app_device", {
      p_device_fingerprint_hash: identity.fingerprintHash,
      p_platform: identity.platform,
    });
    if (error || !data || typeof data !== "object") {
      return { ok: false, reason: "device_registration_failed" };
    }
    const result = data as { ok?: boolean; reason?: string };
    if (!result.ok) return { ok: false, reason: result.reason || "device_registration_failed" };
    registeredUsers.add(userId);
    return { ok: true };
  } catch {
    return { ok: false, reason: "device_registration_failed" };
  }
}

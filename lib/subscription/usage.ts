"use client";

import { getAppSupabase } from "@/lib/supabase/client";
import { registerCurrentDevice } from "@/lib/device/registration";

export type QuotaResult = {
  allowed: boolean;
  tracked?: boolean;
  reason?: string;
  required_plan?: "plus";
  daily_limit?: number | null;
  daily_used?: number | null;
  daily_remaining?: number | null;
  monthly_limit?: number | null;
  monthly_used?: number | null;
  monthly_remaining?: number | null;
  retry_at?: string;
  plan_code?: "free" | "plus";
};

export async function consumeToolUsage(featureCode: string, metricCode: string, units = 1): Promise<QuotaResult> {
  const supabase = getAppSupabase();
  if (!supabase) return { allowed: false, reason: "service_unavailable" };
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) return { allowed: false, reason: "authentication_required" };
  const device = await registerCurrentDevice(supabase);
  if (!device.ok) return { allowed: false, reason: device.reason || "device_registration_failed" };
  const { data, error } = await supabase.rpc("consume_tool_usage", {
    p_feature_code: featureCode,
    p_metric_code: metricCode,
    p_units: units,
  });
  if (error || !data || typeof data !== "object") return { allowed: false, reason: "quota_check_failed" };
  return data as QuotaResult;
}

export async function checkToolFeatureAccess(featureCode: string): Promise<QuotaResult> {
  const supabase = getAppSupabase();
  if (!supabase) return { allowed: false, reason: "service_unavailable" };
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) return { allowed: false, reason: "authentication_required" };
  const device = await registerCurrentDevice(supabase);
  if (!device.ok) return { allowed: false, reason: device.reason || "device_registration_failed" };
  const { data, error } = await supabase.rpc("check_tool_feature_access", { p_feature_code: featureCode });
  if (error || !data || typeof data !== "object") return { allowed: false, reason: "feature_check_failed" };
  return data as QuotaResult;
}


export type UsageMetricRequest = { metricCode: string; units: number };

/** Generate one stable UUID per user-triggered usage charge. Background jobs should pass their WorkManager UUID. */
export function createUsageOperationId(): string {
  return globalThis.crypto.randomUUID();
}

export async function consumeToolUsageBundle(
  featureCode: string,
  metrics: UsageMetricRequest[],
  operationId: string = createUsageOperationId(),
): Promise<QuotaResult> {
  const supabase = getAppSupabase();
  if (!supabase) return { allowed: false, reason: "service_unavailable" };
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) return { allowed: false, reason: "authentication_required" };
  const device = await registerCurrentDevice(supabase);
  if (!device.ok) return { allowed: false, reason: device.reason || "device_registration_failed" };
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId)) return { allowed: false, reason: "invalid_usage_request" };
  if (!Array.isArray(metrics) || metrics.length < 1 || metrics.length > 8 ||
      metrics.some(item => !item.metricCode || !Number.isInteger(item.units) || item.units < 1)) {
    return { allowed: false, reason: "invalid_usage_request" };
  }
  const { data, error } = await supabase.rpc("consume_tool_usage_bundle_idempotent", {
    p_feature_code: featureCode,
    p_metrics: metrics.map(item => ({ metric_code: item.metricCode, units: item.units })),
    p_operation_id: operationId,
  });
  if (error || !data || typeof data !== "object") return { allowed: false, reason: "quota_check_failed" };
  return data as QuotaResult;
}

export function quotaErrorMessage(result: QuotaResult, toolTitle: string): string {
  if (result.reason === "authentication_required") return "برای ثبت سهمیه استفاده، ابتدا وارد حساب کاربری شوید یا حساب رایگان بسازید.";
  if (result.reason === "quota_exceeded") return "سهمیه رایگان " + toolTitle + " به پایان رسیده است. برای ادامه، توسن پلاس را فعال کنید یا پس از بازنشانی سهمیه دوباره تلاش کنید.";
  if (result.reason === "plan_required") return "این قابلیت در حال حاضر فقط برای مشترکان توسن پلاس فعال است.";
  if (result.reason === "device_account_limit") return "تعداد حساب‌های مجاز رایگان برای این دستگاه تکمیل شده است.";
  if (result.reason === "account_device_limit") return "تعداد دستگاه‌های مجاز برای این حساب تکمیل شده است.";
  if (result.reason === "device_blocked") return "دسترسی این دستگاه به سرویس محدود شده است.";
  if (result.reason === "device_registration_failed" || result.reason === "invalid_device_identity") return "شناسایی دستگاه انجام نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.";
  if (result.reason === "service_unavailable" || result.reason === "quota_check_failed") return "بررسی سهمیه انجام نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.";
  return "امکان ثبت سهمیه این عملیات وجود ندارد. لطفاً دوباره تلاش کنید.";
}

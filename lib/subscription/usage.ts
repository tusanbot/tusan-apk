"use client";
import { getAppSupabase } from "@/lib/supabase/client";
import { registerCurrentDevice } from "@/lib/device/registration";
import { toolQuotaPolicies } from "@/lib/subscription/tool-policies";

export type QuotaResult = {
  allowed: boolean; tracked?: boolean; reason?: string; required_plan?: "plus";
  daily_limit?: number | null; daily_used?: number | null; daily_remaining?: number | null;
  monthly_limit?: number | null; monthly_used?: number | null; monthly_remaining?: number | null;
  retry_at?: string; plan_code?: "free" | "plus";
};
export type UsageMetricRequest = { metricCode: string; units: number };

export async function consumeToolUsage(featureCode: string, metricCode: string, units = 1): Promise<QuotaResult> {
  return consumeToolUsageBundle(featureCode, [{ metricCode, units }]);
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

const GUEST_USAGE_KEY = "tusan-guest-tool-usage-v1";
type GuestUsageState = {
  operations: Record<string, { featureCode: string; metrics: UsageMetricRequest[]; day: string; month: string }>;
  daily: Record<string, Record<string, number>>;
  monthly: Record<string, Record<string, number>>;
};
function guestUsageKey(featureCode: string, metricCode: string) { return featureCode + ":" + metricCode; }

function consumeGuestUsage(featureCode: string, metrics: UsageMetricRequest[], operationId: string): QuotaResult {
  if (typeof window === "undefined") return { allowed: true, tracked: false, plan_code: "free" };
  const day = new Date().toISOString().slice(0, 10), month = day.slice(0, 7);
  let state: GuestUsageState = { operations: {}, daily: {}, monthly: {} };
  try {
    const raw = localStorage.getItem(GUEST_USAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") state = { operations: parsed.operations ?? {}, daily: parsed.daily ?? {}, monthly: parsed.monthly ?? {} };
    }
  } catch { /* Reset corrupt local guest counters safely. */ }

  const previous = state.operations[operationId];
  if (previous && previous.featureCode === featureCode && previous.day === day && previous.month === month &&
      JSON.stringify(previous.metrics) === JSON.stringify(metrics)) return { allowed: true, tracked: false, plan_code: "free" };

  const policy = toolQuotaPolicies[featureCode], daily = state.daily[day] ?? {}, monthly = state.monthly[month] ?? {};
  for (const metric of metrics) {
    const limits = policy?.metrics[metric.metricCode as keyof typeof policy.metrics];
    if (!limits) continue;
    const key = guestUsageKey(featureCode, metric.metricCode), usedDaily = daily[key] ?? 0, usedMonthly = monthly[key] ?? 0;
    if (limits.daily !== null && limits.daily !== undefined && usedDaily + metric.units > limits.daily)
      return { allowed: false, tracked: false, reason: "quota_exceeded", daily_limit: limits.daily, daily_used: usedDaily, daily_remaining: Math.max(0, limits.daily - usedDaily), plan_code: "free" };
    if (limits.monthly !== null && limits.monthly !== undefined && usedMonthly + metric.units > limits.monthly)
      return { allowed: false, tracked: false, reason: "quota_exceeded", monthly_limit: limits.monthly, monthly_used: usedMonthly, monthly_remaining: Math.max(0, limits.monthly - usedMonthly), plan_code: "free" };
  }
  for (const metric of metrics) {
    const key = guestUsageKey(featureCode, metric.metricCode);
    daily[key] = (daily[key] ?? 0) + metric.units;
    monthly[key] = (monthly[key] ?? 0) + metric.units;
  }
  state.daily[day] = daily; state.monthly[month] = monthly;
  state.operations[operationId] = { featureCode, metrics, day, month };
  try { localStorage.setItem(GUEST_USAGE_KEY, JSON.stringify(state)); } catch { /* Guest export remains available if browser storage is full. */ }

  const first = metrics[0], limits = policy?.metrics[first.metricCode as keyof typeof policy.metrics], key = guestUsageKey(featureCode, first.metricCode);
  return {
    allowed: true, tracked: false, plan_code: "free",
    daily_limit: limits?.daily ?? null, daily_used: daily[key] ?? null,
    daily_remaining: limits?.daily == null ? null : Math.max(0, limits.daily - (daily[key] ?? 0)),
    monthly_limit: limits?.monthly ?? null, monthly_used: monthly[key] ?? null,
    monthly_remaining: limits?.monthly == null ? null : Math.max(0, limits.monthly - (monthly[key] ?? 0)),
  };
}

export function createUsageOperationId(): string { return globalThis.crypto.randomUUID(); }

export async function consumeToolUsageBundle(featureCode: string, metrics: UsageMetricRequest[], operationId: string = createUsageOperationId()): Promise<QuotaResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operationId))
    return { allowed: false, reason: "invalid_usage_request" };
  if (!Array.isArray(metrics) || metrics.length < 1 || metrics.length > 8 || metrics.some(item => !item.metricCode || !Number.isInteger(item.units) || item.units < 1))
    return { allowed: false, reason: "invalid_usage_request" };

  const supabase = getAppSupabase();
  if (!supabase) {
    const result = consumeGuestUsage(featureCode, metrics, operationId);
    if (result.allowed && typeof window !== "undefined") window.dispatchEvent(new Event("tusan:quota-updated"));
    return result;
  }
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) return { allowed: false, reason: "service_unavailable" };
  if (!sessionData.session) {
    const result = consumeGuestUsage(featureCode, metrics, operationId);
    if (result.allowed && typeof window !== "undefined") window.dispatchEvent(new Event("tusan:quota-updated"));
    return result;
  }

  const device = await registerCurrentDevice(supabase);
  if (!device.ok) return { allowed: false, reason: device.reason || "device_registration_failed" };
  if (!device.fingerprintHash) return { allowed: false, reason: "invalid_device_identity" };
  const { data, error } = await supabase.rpc("consume_tool_usage_bundle_device_bound", {
    p_feature_code: featureCode,
    p_metrics: metrics.map(item => ({ metric_code: item.metricCode, units: item.units })),
    p_operation_id: operationId,
    p_device_fingerprint_hash: device.fingerprintHash,
  });
  if (error || !data || typeof data !== "object") return { allowed: false, reason: "quota_check_failed" };
  const result = data as QuotaResult;
  if (result.allowed && typeof window !== "undefined") window.dispatchEvent(new Event("tusan:quota-updated"));
  return result;
}

export function quotaErrorMessage(result: QuotaResult, toolTitle: string): string {
  if (result.reason === "authentication_required") return "برای ثبت سهمیه استفاده، ابتدا وارد حساب کاربری شوید یا حساب رایگان بسازید.";
  if (["quota_exceeded", "plan_required", "account_device_limit", "device_account_limit", "device_not_registered", "device_blocked"].includes(result.reason || "")) {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("tusan:quota-blocked", { detail: { toolTitle, reason: result.reason } }));
  }
  if (result.reason === "quota_exceeded") return "سهمیه رایگان " + toolTitle + " به پایان رسیده است؛ به همین دلیل عملیات انجام نشده و فایل خروجی ذخیره یا دریافت نمی‌شود. برای ادامه، توسن پلاس را فعال کنید یا پس از بازنشانی سهمیه دوباره تلاش کنید.";
  if (result.reason === "plan_required") return "این قابلیت فقط برای مشترکان توسن پلاس فعال است؛ تا زمان فعال‌سازی اشتراک، این بخش اجرا نمی‌شود و فایل خروجی ساخته یا ذخیره نخواهد شد.";
  if (result.reason === "device_account_limit") return "تعداد حساب‌های مجاز رایگان برای این دستگاه تکمیل شده است.";
  if (result.reason === "account_device_limit") return "تعداد دستگاه‌های مجاز برای این حساب تکمیل شده است.";
  if (result.reason === "device_blocked") return "دسترسی این دستگاه به سرویس محدود شده است.";
  if (result.reason === "device_not_registered") return "این دستگاه هنوز در حساب کاربری ثبت نشده است؛ برنامه را یک‌بار ببندید و دوباره باز کنید.";
  if (result.reason === "device_registration_failed" || result.reason === "invalid_device_identity") return "شناسایی دستگاه انجام نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.";
  if (result.reason === "service_unavailable" || result.reason === "quota_check_failed") return "بررسی سهمیه انجام نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.";
  return "امکان ثبت سهمیه این عملیات وجود ندارد. لطفاً دوباره تلاش کنید.";
}

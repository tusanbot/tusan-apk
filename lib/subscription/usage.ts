"use client";

import { getAppSupabase } from "@/lib/supabase/client";

const FREE_MEDIA_TOOL_CODES = new Set([
  "pdf-to-word", "image-pdf-to-text", "image-manager", "video-manager",
  "pdf-scan-enhancer", "pdf-merge", "pdf-split", "pdf-compress",
  "pdf-to-image", "image-to-pdf", "word-to-pdf"
]);

function isFreeMediaToolCode(featureCode: string) {
  return FREE_MEDIA_TOOL_CODES.has(featureCode) ||
    featureCode.startsWith("pdf-to-word.") ||
    featureCode.startsWith("pdf.") ||
    featureCode.startsWith("scan.") ||
    featureCode.startsWith("image.") ||
    featureCode.startsWith("video.");
}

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
  if (isFreeMediaToolCode(featureCode)) return { allowed: true, tracked: false, reason: "free_tool_exempt", plan_code: "free" };
  const supabase = getAppSupabase();
  if (!supabase) return { allowed: false, reason: "service_unavailable" };
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) return { allowed: false, reason: "authentication_required" };
  const { data, error } = await supabase.rpc("consume_tool_usage", {
    p_feature_code: featureCode,
    p_metric_code: metricCode,
    p_units: units,
  });
  if (error || !data || typeof data !== "object") return { allowed: false, reason: "quota_check_failed" };
  return data as QuotaResult;
}

export async function checkToolFeatureAccess(featureCode: string): Promise<QuotaResult> {
  if (isFreeMediaToolCode(featureCode)) return { allowed: true, tracked: false, reason: "free_tool_exempt", plan_code: "free" };
  const supabase = getAppSupabase();
  if (!supabase) return { allowed: false, reason: "service_unavailable" };
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) return { allowed: false, reason: "authentication_required" };
  const { data, error } = await supabase.rpc("check_tool_feature_access", { p_feature_code: featureCode });
  if (error || !data || typeof data !== "object") return { allowed: false, reason: "feature_check_failed" };
  return data as QuotaResult;
}


export type UsageMetricRequest = { metricCode: string; units: number };

export async function consumeToolUsageBundle(featureCode: string, metrics: UsageMetricRequest[]): Promise<QuotaResult> {
  if (isFreeMediaToolCode(featureCode)) return { allowed: true, tracked: false, reason: "free_tool_exempt", plan_code: "free" };
  const supabase = getAppSupabase();
  if (!supabase) return { allowed: false, reason: "service_unavailable" };
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) return { allowed: false, reason: "authentication_required" };
  if (!Array.isArray(metrics) || metrics.length < 1 || metrics.length > 8 ||
      metrics.some(item => !item.metricCode || !Number.isInteger(item.units) || item.units < 1)) {
    return { allowed: false, reason: "invalid_usage_request" };
  }
  const { data, error } = await supabase.rpc("consume_tool_usage_bundle", {
    p_feature_code: featureCode,
    p_metrics: metrics.map(item => ({ metric_code: item.metricCode, units: item.units })),
  });
  if (error || !data || typeof data !== "object") return { allowed: false, reason: "quota_check_failed" };
  return data as QuotaResult;
}

export function quotaErrorMessage(result: QuotaResult, toolTitle: string): string {
  if (result.reason === "authentication_required") return "برای ثبت سهمیه استفاده، ابتدا وارد حساب کاربری شوید یا حساب رایگان بسازید.";
  if (result.reason === "quota_exceeded") return "سهمیه رایگان " + toolTitle + " به پایان رسیده است. برای ادامه، توسن پلاس را فعال کنید یا پس از بازنشانی سهمیه دوباره تلاش کنید.";
  if (result.reason === "plan_required") return "این قابلیت در حال حاضر فقط برای مشترکان توسن پلاس فعال است.";
  if (result.reason === "service_unavailable" || result.reason === "quota_check_failed") return "بررسی سهمیه انجام نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.";
  return "امکان ثبت سهمیه این عملیات وجود ندارد. لطفاً دوباره تلاش کنید.";
}

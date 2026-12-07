"use client";

import { getAppSupabase } from "@/lib/supabase/client";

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
  const { data, error } = await supabase.rpc("check_tool_feature_access", { p_feature_code: featureCode });
  if (error || !data || typeof data !== "object") return { allowed: false, reason: "feature_check_failed" };
  return data as QuotaResult;
}

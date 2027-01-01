"use client";

import { getAppSupabase } from "@/lib/supabase/client";
import { toolQuotaPolicies } from "@/lib/subscription/tool-policies";

const GUEST_USAGE_KEY = "tusan-guest-tool-usage-v1";

type QuotaRuleRow = {
  feature_code: string;
  metric_code: string;
  description: string;
  free_access: boolean;
  free_daily_limit: number | null;
  free_monthly_limit: number | null;
  plus_access: boolean;
  plus_daily_limit: number | null;
  plus_monthly_limit: number | null;
};
type CounterRow = {
  feature_code: string;
  metric_code: string;
  period_kind: "daily" | "monthly";
  usage_count: number;
};
type GuestState = {
  daily?: Record<string, Record<string, number>>;
  monthly?: Record<string, Record<string, number>>;
};
export type QuotaMetricStatus = {
  metricCode: string;
  label: string;
  dailyLimit: number | null;
  dailyUsed: number;
  dailyRemaining: number | null;
  monthlyLimit: number | null;
  monthlyUsed: number;
  monthlyRemaining: number | null;
  unlimited: boolean;
  accessible: boolean;
};
export type QuotaToolStatus = {
  featureCode: string;
  title: string;
  metrics: QuotaMetricStatus[];
};
export type QuotaOverview = {
  authenticated: boolean;
  planCode: "free" | "plus";
  tools: QuotaToolStatus[];
};

function readGuestState(): GuestState {
  try {
    const raw = window.localStorage.getItem(GUEST_USAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as GuestState;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function currentGuestUsage(state: GuestState, feature: string, metric: string, kind: "daily" | "monthly") {
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const periodKey = kind === "daily" ? today : month;
  const key = feature + ":" + metric;
  const value = state[kind]?.[periodKey]?.[key];
  return Number.isFinite(value) && Number(value) > 0 ? Number(value) : 0;
}

export async function loadQuotaOverview(): Promise<QuotaOverview> {
  const supabase = getAppSupabase();
  if (!supabase) throw new Error("اتصال حساب و سهمیه در دسترس نیست.");

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const session = sessionData.session;
  const now = new Date().toISOString();

  const [rulesResult, countersResult, entitlementResult] = await Promise.all([
    supabase.from("tool_quota_rules")
      .select("feature_code,metric_code,description,free_access,free_daily_limit,free_monthly_limit,plus_access,plus_daily_limit,plus_monthly_limit")
      .order("feature_code")
      .order("metric_code"),
    session
      ? supabase.from("app_usage_quota_counters")
          .select("feature_code,metric_code,period_kind,usage_count")
          .eq("user_id", session.user.id)
          .lte("period_start", now)
          .gt("period_end", now)
      : Promise.resolve({ data: [], error: null }),
    session ? supabase.rpc("get_my_entitlements") : Promise.resolve({ data: null, error: null }),
  ]);

  if (rulesResult.error) throw rulesResult.error;
  if (countersResult.error) throw countersResult.error;
  if (entitlementResult.error) throw entitlementResult.error;

  const rules = (rulesResult.data ?? []) as QuotaRuleRow[];
  const counters = (countersResult.data ?? []) as CounterRow[];
  const planCode = entitlementResult.data?.plan_code === "plus" ? "plus" : "free";
  const guest = session ? {} : readGuestState();

  const tools = new Map<string, QuotaToolStatus>();
  for (const rule of rules) {
    const policy = toolQuotaPolicies[rule.feature_code];
    const title = policy?.title ?? rule.feature_code.replace(/[-_.]/g, " ");
    const dailyCounter = counters.find(row =>
      row.feature_code === rule.feature_code && row.metric_code === rule.metric_code && row.period_kind === "daily"
    );
    const monthlyCounter = counters.find(row =>
      row.feature_code === rule.feature_code && row.metric_code === rule.metric_code && row.period_kind === "monthly"
    );
    const dailyUsed = session ? Number(dailyCounter?.usage_count ?? 0) : currentGuestUsage(guest, rule.feature_code, rule.metric_code, "daily");
    const monthlyUsed = session ? Number(monthlyCounter?.usage_count ?? 0) : currentGuestUsage(guest, rule.feature_code, rule.metric_code, "monthly");
    const dailyLimit = planCode === "plus" ? rule.plus_daily_limit : rule.free_daily_limit;
    const monthlyLimit = planCode === "plus" ? rule.plus_monthly_limit : rule.free_monthly_limit;
    const unlimited = planCode === "plus" && rule.plus_access && dailyLimit === null && monthlyLimit === null;
    const metrics: QuotaMetricStatus = {
      metricCode: rule.metric_code,
      label: rule.description || rule.metric_code,
      dailyLimit: rule[planCode === "plus" ? "plus_daily_limit" : "free_daily_limit"],
      dailyUsed,
      dailyRemaining: dailyLimit === null ? null : Math.max(0, dailyLimit - dailyUsed),
      monthlyLimit: monthlyLimit,
      monthlyUsed,
      monthlyRemaining: monthlyLimit === null ? null : Math.max(0, monthlyLimit - monthlyUsed),
      unlimited,
      accessible: planCode === "plus" ? rule.plus_access : rule.free_access,
    };
    const existing = tools.get(rule.feature_code);
    if (existing) existing.metrics.push(metrics);
    else tools.set(rule.feature_code, { featureCode: rule.feature_code, title, metrics: [metrics] });
  }

  return { authenticated: Boolean(session), planCode, tools: Array.from(tools.values()) };
}

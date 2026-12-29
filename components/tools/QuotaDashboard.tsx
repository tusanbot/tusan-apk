"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { loadQuotaOverview, type QuotaMetricStatus, type QuotaOverview, type QuotaToolStatus } from "@/lib/subscription/quota-status";
import { getAppSupabase } from "@/lib/supabase/client";

function number(value: number) {
  return new Intl.NumberFormat("fa-IR").format(value);
}

function quotaTone(remaining: number | null, limit: number | null) {
  if (remaining === null || limit === null) return "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-200";
  if (remaining <= 0) return "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200";
  if (remaining / Math.max(1, limit) <= 1 / 3) return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200";
  return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200";
}

function QuotaTag({ period, remaining, limit }: { period: string; remaining: number | null; limit: number | null }) {
  const label = remaining === null || limit === null
    ? period + " · نامحدود"
    : period + " · مانده " + number(remaining) + " از " + number(limit);
  return <span className={"inline-flex min-h-7 items-center rounded-full border px-2.5 py-1 text-[10px] font-black " + quotaTone(remaining, limit)}>{label}</span>;
}

function MetricRow({ metric, compact = false }: { metric: QuotaMetricStatus; compact?: boolean }) {
  return <div className={compact ? "flex flex-col gap-2 rounded-xl bg-[var(--surface-muted)] p-3" : "grid gap-2 rounded-xl border border-[var(--border)] p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"}>
    <div className="min-w-0 text-xs font-bold leading-6">{metric.label}</div>
    <div className="flex flex-wrap gap-2">
      <QuotaTag period="روزانه" remaining={metric.dailyRemaining} limit={metric.dailyLimit}/>
      <QuotaTag period="ماهانه" remaining={metric.monthlyRemaining} limit={metric.monthlyLimit}/>
    </div>
    {!compact && <div className="text-[10px] text-[var(--text-muted)]">
      مصرف امروز: {number(metric.dailyUsed)} · مصرف ماه: {number(metric.monthlyUsed)}
    </div>}
  </div>;
}

export default function QuotaDashboard({ toolId, compact = false }: { toolId?: string; compact?: boolean }) {
  const [overview, setOverview] = useState<QuotaOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const result = await loadQuotaOverview();
        if (active) {
          setOverview(result);
          setError("");
        }
      } catch {
        if (active) setError("دریافت سهمیه‌ها انجام نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void refresh();
    const onQuotaChange = () => { void refresh(); };
    window.addEventListener("tusan:quota-updated", onQuotaChange);
    window.addEventListener("tusan:quota-blocked", onQuotaChange);
    const supabase = getAppSupabase();
    const authListener = supabase?.auth.onAuthStateChange(() => { void refresh(); });
    return () => {
      active = false;
      window.removeEventListener("tusan:quota-updated", onQuotaChange);
      window.removeEventListener("tusan:quota-blocked", onQuotaChange);
      authListener?.data.subscription.unsubscribe();
    };
  }, []);

  if (loading) return <p className="rounded-xl bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-muted)]">در حال دریافت سهمیه‌ها…</p>;
  if (error) return <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-6 text-amber-900">{error}</p>;
  if (!overview) return null;

  const tools: QuotaToolStatus[] = overview.tools.filter(tool => !toolId || tool.featureCode === toolId);
  if (!tools.length) return compact ? null : <p className="text-xs text-[var(--text-muted)]">برای این حساب سهمیه ثبت‌شده‌ای وجود ندارد.</p>;

  return <section className="space-y-3">
    {!compact && <div className="flex items-center justify-between gap-3">
      <div><p className="text-xs font-black">وضعیت سهمیه‌های ابزارها</p><p className="mt-1 text-[10px] text-[var(--text-muted)]">{overview.authenticated ? overview.planCode === "plus" ? "حساب توسن پلاس" : "حساب رایگان" : "مصرف مهمان روی همین دستگاه"}</p></div>
      <button type="button" onClick={() => { setLoading(true); void loadQuotaOverview().then(setOverview).catch(() => setError("به‌روزرسانی سهمیه‌ها ناموفق بود.")).finally(() => setLoading(false)); }} className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-muted)] px-3 py-2 text-xs font-bold"><RefreshCw size={14}/>به‌روزرسانی</button>
    </div>}
    {tools.map(tool => <article key={tool.featureCode} className={compact ? "space-y-2" : "space-y-2 rounded-2xl border border-[var(--border)] p-3"}>
      {!compact && <h3 className="text-sm font-black">{tool.title}</h3>}
      <div className="space-y-2">{tool.metrics.map(metric => <MetricRow key={metric.metricCode} metric={metric} compact={compact}/>)}</div>
    </article>)}
    {!compact && <p className="text-[10px] leading-6 text-[var(--text-muted)]">رنگ سبز یعنی سهمیه کافی، زرد یعنی یک‌سوم یا کمتر باقی مانده و قرمز یعنی سهمیه تمام شده است. سهمیه‌ها بر اساس بازه‌های زمانی تهران محاسبه می‌شوند.</p>}
  </section>;
}

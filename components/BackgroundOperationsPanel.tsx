"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { Activity, CheckCircle2, CircleAlert, Clock3, Download, LoaderCircle, RefreshCw, XCircle, Archive } from "lucide-react";
import { backgroundOperations, type BackgroundOperation } from "@/lib/background/operations";
import { saveOutputFile } from "@/lib/tool-history";
import { checkToolFeatureAccess, consumeToolUsageBundle, quotaErrorMessage } from "@/lib/subscription/usage";

const labels: Record<string, string> = {
  ENQUEUED: "در صف اجرا",
  RUNNING: "در حال اجرا",
  SUCCEEDED: "تکمیل‌شده",
  FAILED: "ناموفق",
  CANCELLED: "لغوشده",
  BLOCKED: "منتظر پیش‌نیاز",
  CANCEL_REQUESTED: "در حال لغو",
};

function stateIcon(state: string) {
  if (state === "SUCCEEDED") return <CheckCircle2 size={17} className="text-emerald-600" />;
  if (state === "FAILED") return <CircleAlert size={17} className="text-red-600" />;
  if (state === "CANCELLED") return <XCircle size={17} className="text-[var(--text-muted)]" />;
  if (state === "RUNNING") return <LoaderCircle size={17} className="animate-spin text-[var(--primary)]" />;
  return <Clock3 size={17} className="text-[var(--text-muted)]" />;
}

export default function BackgroundOperationsPanel() {
  const [available, setAvailable] = useState(false);
  const [items, setItems] = useState<BackgroundOperation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [quotaStates, setQuotaStates] = useState<Record<string, "checking" | "allowed" | "denied" | "error">>({});
  const quotaStatesRef = useRef<Record<string, "checking" | "allowed" | "denied" | "error">>({});
  const setQuotaStatus = (id: string, status?: "checking" | "allowed" | "denied" | "error") => {
    if (status) quotaStatesRef.current[id] = status;
    else delete quotaStatesRef.current[id];
    setQuotaStates(current => { const next = { ...current }; if (status) next[id] = status; else delete next[id]; return next; });
  };
  const refreshInFlight = useRef(false);
  const queuedRefresh = useRef(false);

  const refresh = useCallback(async (quiet = false, forceAfterCurrent = false) => {
    if (!backgroundOperations.isAvailable()) {
      setAvailable(false);
      setLoading(false);
      return;
    }
    setAvailable(true);
    if (refreshInFlight.current) {
      if (forceAfterCurrent) queuedRefresh.current = true;
      return;
    }
    refreshInFlight.current = true;
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await backgroundOperations.list();
      setError("");
      // A completed metered job must not expose its output until the server confirms the charge.
      // Persist denied/transient states so the 2.5s refresh loop cannot hammer the quota RPC.
      const quotaRules: Record<string, { feature: string; key: string; title: string; metrics: { metricCode: string; units: number }[] }> = {
        "ویرایش ویدیو": { feature: "video-manager", key: "tusan-video-quota:", title: "ویرایش ویدیو", metrics: [{ metricCode: "files", units: 1 }] },
        "ویرایش عکس": { feature: "image-manager", key: "tusan-image-quota:", title: "ویرایش عکس", metrics: [{ metricCode: "images", units: 1 }] },
        "تبدیل PDF به Word": { feature: "pdf-to-word", key: "tusan-pdf-to-word-quota:", title: "تبدیل PDF به Word", metrics: [{ metricCode: "files", units: 1 }] },
        "تبدیل Word به PDF": { feature: "word-to-pdf", key: "tusan-word-to-pdf-quota:", title: "تبدیل Word به PDF", metrics: [{ metricCode: "files", units: 1 }] },
        "استخراج متن OCR": { feature: "image-pdf-to-text", key: "tusan-ocr-quota:", title: "استخراج متن OCR", metrics: [{ metricCode: "files", units: 1 }] },
      };
      for (const item of result.items) {
        const rule = quotaRules[item.operationType || ""];
        if (!rule || item.state !== "SUCCEEDED") continue;
        const successKey = rule.key + item.id;
        const stateKey = "tusan-quota-state:" + item.id;
        const inMemory = quotaStatesRef.current[item.id];
        if (inMemory === "allowed" || inMemory === "denied" || inMemory === "error") continue;
        try {
          if (window.localStorage.getItem(successKey) === "1") {
            setQuotaStatus(item.id, "allowed");
            continue;
          }
          const previous = window.localStorage.getItem(stateKey);
          if (previous === "denied" || previous === "error") {
            setQuotaStatus(item.id, previous);
            continue;
          }
          // Keep an in-flight lease across refreshes and process restarts. A
          // timestamped lease prevents repeated RPC calls while a slow request
          // is still pending, but expires so a killed WebView can recover safely.
          const checkingAt = previous?.startsWith("checking:")
            ? Number(previous.slice("checking:".length))
            : previous === "checking" ? 0 : NaN;
          if (Number.isFinite(checkingAt) && checkingAt > 0 && Date.now() - checkingAt < 120_000) {
            setQuotaStatus(item.id, "checking");
            continue;
          }
          if (previous === "checking" || previous?.startsWith("checking:")) {
            window.localStorage.removeItem(stateKey);
          }
          window.localStorage.setItem(stateKey, "checking:" + Date.now());
        } catch {
          // Continue with the server-side idempotency key even if local storage is unavailable.
        }
        setQuotaStatus(item.id, "checking");
        try {
          const metrics = item.operationType === "استخراج متن OCR"
            ? [{ metricCode: "files", units: 1 }, { metricCode: "pages", units: Math.max(1, item.processedPages ?? 1) }]
            : item.operationType === "ویرایش ویدیو"
            ? [{ metricCode: "files", units: 1 }, { metricCode: "minutes", units: Math.max(1, item.processedMinutes ?? 1) }]
            : item.operationType === "ویرایش عکس"
              ? [{ metricCode: "images", units: Math.max(1, item.processedImages ?? 1) }]
              : item.operationType === "تبدیل PDF به Word"
                ? [{ metricCode: "files", units: 1 }, { metricCode: "pages", units: Math.max(1, item.processedPages ?? 1) }]
                : rule.metrics;
          const quota = await consumeToolUsageBundle(rule.feature, metrics, item.id);
          if (quota.allowed) {
            try { window.localStorage.setItem(successKey, "1"); window.localStorage.removeItem(stateKey); } catch {}
            setQuotaStatus(item.id, "allowed");
          } else {
            try { window.localStorage.setItem(stateKey, "denied"); } catch {}
            setQuotaStatus(item.id, "denied");
            setError(quotaErrorMessage(quota, rule.title));
          }
        } catch {
          try { window.localStorage.setItem(stateKey, "error"); } catch {}
          setQuotaStatus(item.id, "error");
          setError("بررسی سهمیه انجام نشد؛ برای تلاش مجدد از دکمه بررسی دوباره استفاده کنید.");
        }
      }
      // Native bridge returns active WorkManager items first, then durable history by last update.
      setItems(result.items);
    } catch {
      setError("خواندن وضعیت عملیات پس‌زمینه ناموفق بود. اتصال اپلیکیشن را بررسی کنید.");
    } finally {
      refreshInFlight.current = false;
      setLoading(false);
      setRefreshing(false);
      if (queuedRefresh.current) {
        queuedRefresh.current = false;
        queueMicrotask(() => void refresh(true));
      }
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let appStateListener: { remove: () => Promise<void> } | undefined;
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh(true);
    };
    void refresh();
    // WorkManager is durable and emits enqueue/app-state signals; a calm
    // foreground poll is sufficient for progress without waking the WebView
    // every 2.5 seconds.
    const timer = window.setInterval(refreshWhenVisible, 15000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("tusan-background-operation-enqueued", refreshWhenVisible);
    void App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) void refresh(true);
    }).then(listener => {
      if (disposed) void listener.remove();
      else appStateListener = listener;
    }).catch(() => {
      // The web build has no native App bridge; visibility events remain the fallback.
    });
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("tusan-background-operation-enqueued", refreshWhenVisible);
      if (appStateListener) void appStateListener.remove();
    };
  }, [refresh]);

  async function cancel(id: string) {
    setBusyId(id);
    try {
      await backgroundOperations.cancel(id);
      await refresh(true);
    } catch {
      setError("درخواست لغو عملیات ثبت نشد؛ دوباره تلاش کنید.");
    } finally {
      setBusyId("");
    }
  }

  async function archiveOperation(item: BackgroundOperation) {
    if (!["SUCCEEDED", "FAILED", "CANCELLED"].includes(item.state)) return;
    // Dismissing a completed operation archives its history entry only.
    // The exported file remains in app storage and is not deleted here.
    setBusyId("archive-" + item.id);
    try {
      await backgroundOperations.dismiss(item.id);
      setItems(current => current.filter(entry => entry.id !== item.id));
      setError("");
    } catch {
      setError("حذف عملیات از سوابق ناموفق بود؛ دوباره تلاش کنید.");
    } finally {
      setBusyId("");
    }
  }

  async function retryQuota(item: BackgroundOperation) {
    try { window.localStorage.removeItem("tusan-quota-state:" + item.id); } catch {}
    setQuotaStatus(item.id, "checking");
    await refresh(true, true);
  }

  async function downloadOutput(item: BackgroundOperation) {
    const metered = ["ویرایش ویدیو", "ویرایش عکس", "تبدیل PDF به Word", "تبدیل Word به PDF", "استخراج متن OCR"].includes(item.operationType || "");
    if (metered && quotaStates[item.id] !== "allowed") return;
    if (!item.outputPath) return;
    setBusyId("download-" + item.id);
    try {
      const featureKey = "tusan-operation-required-features:" + item.id;
      let requiredFeatures: string[] = [];
      try { const raw = window.localStorage.getItem(featureKey); const parsed = raw ? JSON.parse(raw) : []; if (Array.isArray(parsed)) requiredFeatures = parsed.filter((value): value is string => typeof value === "string"); } catch {}
      for (const feature of requiredFeatures) {
        const access = await checkToolFeatureAccess(feature);
        if (!access.allowed) { setError(quotaErrorMessage(access, feature === "pdf-to-word.font_controls" ? "انتخاب فونت اختصاصی" : "تشخیص و ساخت جدول")); return; }
      }
      if (backgroundOperations.isAvailable() && ([".mp4", ".zip", ".docx"].some(ext => (item.outputName || "").toLowerCase().endsWith(ext)) || item.operationType === "تبدیل Word به PDF")) {
        await backgroundOperations.exportOutputFile(item.outputPath);
        window.localStorage.removeItem("tusan-operation-required-features:" + item.id);
        await backgroundOperations.dismiss(item.id);
        await refresh(true);
        return;
      }
      const file = await backgroundOperations.readOutputFile(item.outputPath);
      const binary = atob(file.base64);
      const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
      const outputName = (file.fileName || item.outputName || "").toLowerCase();
      const isZip = outputName.endsWith(".zip");
      const isText = outputName.endsWith(".txt");
      const blob = new Blob([bytes], { type: isZip ? "application/zip" : isText ? "text/plain;charset=utf-8" : "application/pdf" });
      await saveOutputFile({
        toolId: item.operationType === "استخراج متن OCR" ? "image-pdf-to-text" : item.operationType === "ویرایش ویدیو" ? "video-manager" : item.operationType === "ویرایش عکس" ? "image-manager" : item.operationType === "تبدیل Word به PDF" ? "word-to-pdf" : item.operationType === "تبدیل PDF به Word" ? "pdf-to-word" : "pdf-manager",
        toolTitle: item.operationType || "پردازش فایل",
        fileName: file.fileName || "tusan-output.pdf",
        blob,
        openAfterSave: false,
      });
      window.localStorage.removeItem("tusan-operation-required-features:" + item.id);
      await backgroundOperations.dismiss(item.id);
      await refresh(true);
    } catch {
      setError("دریافت فایل خروجی ناموفق بود. فضای ذخیره‌سازی دستگاه را بررسی کنید.");
    } finally {
      setBusyId("");
    }
  }

  if (!available) return null;
  const activeCount = items.filter(item => ["ENQUEUED", "RUNNING", "BLOCKED", "CANCEL_REQUESTED"].includes(item.state)).length;

  return <section dir="rtl" className="mx-auto mt-5 w-full max-w-3xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5" aria-label="عملیات پس‌زمینه">
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--primary)]"><Activity size={18}/></span>
        <div><h2 className="font-black">عملیات پس‌زمینه</h2><p className="mt-1 text-xs text-[var(--text-muted)]">{activeCount ? activeCount + " عملیات در جریان یا در صف" : "وضعیت و تاریخچه عملیات دستگاه"}</p></div>
      </div>
      <button type="button" onClick={() => void refresh(true)} disabled={refreshing} className="grid size-9 place-items-center rounded-lg border border-[var(--border)] disabled:opacity-50" aria-label="تازه‌سازی عملیات"><RefreshCw size={15} className={refreshing ? "animate-spin" : ""}/></button>
    </div>
    {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-xs leading-6 text-red-800">{error}</p>}
    {loading ? <p className="py-4 text-center text-sm text-[var(--text-muted)]">در حال بازیابی عملیات ذخیره‌شده…</p>
      : items.length === 0 ? <p className="rounded-xl bg-[var(--surface-muted)] px-4 py-5 text-center text-sm text-[var(--text-muted)]">هنوز عملیاتی در صف پس‌زمینه ثبت نشده است.</p>
      : <div className="space-y-2">{items.map(item => {
        const active = ["ENQUEUED", "RUNNING", "BLOCKED"].includes(item.state);
        const progress = Math.max(0, Math.min(100, item.progress ?? 0));
        return <article key={item.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
          <div className="flex items-start gap-2">
            <span className="mt-0.5">{stateIcon(item.state)}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm">{item.operationType || "عملیات پس‌زمینه"}</strong>
                <span className="text-xs text-[var(--text-muted)]">{labels[item.state] ?? item.state}</span>
                <span className="text-xs tabular-nums text-[var(--text-muted)]">{progress}٪</span>
              </div>
              {item.outputName && <p className="mt-1 break-all text-[11px] text-[var(--text-muted)]">{item.outputName}</p>}
              {(active || item.state === "SUCCEEDED") && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border)]"><div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{ width: progress + "%" }}/></div>}
              {item.error && <p className="mt-2 text-xs leading-6 text-red-700">{item.error}</p>}
              {item.outputPath && <p className="mt-2 text-[11px] text-[var(--text-muted)]">{["ویرایش ویدیو", "ویرایش عکس", "تبدیل PDF به Word", "تبدیل Word به PDF", "استخراج متن OCR"].includes(item.operationType || "") && quotaStates[item.id] !== "allowed" ? "دریافت خروجی تا تأیید سهمیه غیرفعال است." : "فایل خروجی آماده دریافت است."}</p>}
              {item.state === "SUCCEEDED" && item.outputPath && ["ویرایش ویدیو", "ویرایش عکس", "تبدیل PDF به Word", "تبدیل Word به PDF", "استخراج متن OCR"].includes(item.operationType || "") && quotaStates[item.id] !== "allowed" && <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-xs text-amber-700">{quotaStates[item.id] === "checking" || !quotaStates[item.id] ? "در حال بررسی سهمیه…" : quotaStates[item.id] === "denied" ? "سهمیه کافی نیست." : "بررسی سهمیه ناموفق بود."}</span>{(quotaStates[item.id] === "denied" || quotaStates[item.id] === "error") && <button type="button" disabled={refreshing} onClick={() => void retryQuota(item)} className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-bold disabled:opacity-50">بررسی دوباره سهمیه</button>}</div>}
              {item.state === "SUCCEEDED" && item.outputPath && <button type="button" disabled={busyId === "download-" + item.id || (["ویرایش ویدیو", "ویرایش عکس", "تبدیل PDF به Word", "تبدیل Word به PDF", "استخراج متن OCR"].includes(item.operationType || "") && quotaStates[item.id] !== "allowed")} onClick={() => void downloadOutput(item)} className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><Download size={14}/>{busyId === "download-" + item.id ? "در حال دریافت…" : item.outputName?.toLowerCase().endsWith(".zip") ? "دریافت تصاویر (ZIP)" : item.outputName?.toLowerCase().endsWith(".txt") ? "دریافت متن (TXT)" : item.outputName?.toLowerCase().endsWith(".mp4") ? "ذخیره ویدیو (MP4)" : item.operationType === "ویرایش عکس" ? "دریافت تصاویر (ZIP)" : item.operationType === "تبدیل PDF به Word" ? "دریافت سند Word (DOCX)" : item.operationType === "تبدیل Word به PDF" ? "دریافت فایل PDF" : "دریافت فایل PDF"}</button>}
            </div>
            {active && <button type="button" disabled={busyId === item.id} onClick={() => void cancel(item.id)} className="shrink-0 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50">{busyId === item.id ? "در حال لغو…" : "لغو"}</button>}
            {["SUCCEEDED", "FAILED", "CANCELLED"].includes(item.state) && <button type="button" disabled={busyId === "archive-" + item.id} onClick={() => void archiveOperation(item)} className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-2 text-xs font-bold text-[var(--text-muted)] disabled:opacity-50" aria-label="حذف عملیات از سوابق"><Archive size={13}/>{busyId === "archive-" + item.id ? "در حال حذف…" : "حذف از سوابق"}</button>}
          </div>
        </article>;
      })}</div>}
    <p className="mt-3 text-[10px] leading-5 text-[var(--text-muted)]">وضعیت‌ها از صف بومی Android بازیابی می‌شوند. توقف اجباری برنامه از تنظیمات Android می‌تواند اجرای کارها را تا بازشدن دوباره برنامه متوقف کند.</p>
  </section>;
}

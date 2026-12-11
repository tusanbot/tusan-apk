"use client";

import { useMemo, useState } from "react";
import { Calculator, RotateCcw } from "lucide-react";
import { saveOutputFile } from "@/lib/tool-history";

type Mode = "of" | "what" | "change" | "difference";

const digits = (value: string) =>
  value
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[,٬]/g, "")
    .replace(/٫/g, ".");

const format = (value: number) =>
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 4 }).format(value);

const modes: { id: Mode; title: string; hint: string }[] = [
  { id: "of", title: "درصدِ یک عدد", hint: "مثلاً ۱۵ درصدِ ۲۰۰ چقدر می‌شود؟" },
  { id: "what", title: "چند درصد است؟", hint: "عدد اول چند درصدِ عدد دوم است؟" },
  { id: "change", title: "درصد تغییر", hint: "تغییر عدد اول نسبت به عدد دوم" },
  { id: "difference", title: "اختلاف دو عدد", hint: "فاصله عدد اول و دوم" }
];

export default function PercentageCalculator() {
  const [mode, setMode] = useState<Mode>("of");
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [saveError, setSaveError] = useState("");

  const a = Number(digits(first));
  const b = Number(digits(second));
  const valid = first.trim() !== "" && second.trim() !== "" && Number.isFinite(a) && Number.isFinite(b);

  const result = useMemo(() => {
    if (!valid) return null;
    switch (mode) {
      case "of": return (a * b) / 100;
      case "what": return b === 0 ? null : (a / b) * 100;
      case "change": return b === 0 ? null : ((a - b) / Math.abs(b)) * 100;
      case "difference": return Math.abs(a - b);
    }
  }, [a, b, mode, valid]);

  const selected = modes.find((item) => item.id === mode)!;

  const isPercent = mode === "what" || mode === "change";
  const firstLabel = mode === "of" ? "درصد" : mode === "what" ? "مقدار موردنظر" : mode === "change" ? "مقدار جدید" : "عدد اول";
  const secondLabel = mode === "of" ? "عدد پایه" : mode === "what" ? "کل مقدار" : mode === "change" ? "مقدار اولیه" : "عدد دوم";
  async function saveResult() {
    if (result === null) return;
    try {
      const content = selected.title + "\n" + firstLabel + ": " + first + "\n" + secondLabel + ": " + second + "\nنتیجه: " + format(result) + (isPercent ? "٪" : "");
      const saved = await saveOutputFile({ toolId: "percentage-calculator", toolTitle: "محاسبه درصد", fileName: "percentage-result.txt", blob: new Blob([content], { type: "text/plain;charset=utf-8" }) });
      setSaveError(saved.message + " مسیر ذخیره‌سازی: " + saved.location);
    } catch { setSaveError("ذخیره نتیجه در سوابق ناموفق بود."); }
  }

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="tablist" aria-label="نوع محاسبه">
        {modes.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            onClick={() => setMode(item.id)}
            className={`min-h-12 rounded-xl px-2 py-3 text-xs font-extrabold transition sm:text-sm ${mode === item.id ? "bg-[var(--primary)] text-white shadow-sm" : "border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]"}`}
          >
            {item.title}
          </button>
        ))}
      </div>

      <p className="mt-5 text-sm leading-7 text-[var(--text-muted)]">{selected.hint}</p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-bold">
          {firstLabel}
          <input
            value={first}
            onChange={(event) => setFirst(event.target.value)}
            inputMode="decimal"
            dir="ltr"
            className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-4 text-left outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15"
            placeholder="مثلاً 25"
          />
        </label>
        <label className="block text-sm font-bold">
          {secondLabel}
          <input
            value={second}
            onChange={(event) => setSecond(event.target.value)}
            inputMode="decimal"
            dir="ltr"
            className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-4 text-left outline-none transition focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15"
            placeholder="مثلاً 200"
          />
        </label>
      </div>

      <div aria-live="polite" className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5 text-center sm:p-7">
        <div className="flex items-center justify-center gap-2 text-sm font-bold text-[var(--text-muted)]">
          <Calculator size={17} />
          نتیجه محاسبه
        </div>
        {result !== null ? (
          <div className="mt-3 text-3xl font-black tracking-tight text-[var(--primary)] sm:text-4xl">
            {format(result)}{isPercent ? "٪" : ""}
          </div>
        ) : (
          <div className="mt-3 text-sm text-[var(--text-muted)]">
            {valid && (mode === "what" || mode === "change") && b === 0
              ? "عدد دوم نمی‌تواند صفر باشد."
              : "برای مشاهده نتیجه، هر دو عدد را وارد کنید."}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2"><p className="text-xs leading-6 text-[var(--text-muted)]">تمام محاسبات در همین دستگاه انجام می‌شود؛ نتیجه فقط با انتخاب شما در سوابق ثبت می‌شود.</p>{result!==null&&<button type="button" onClick={()=>void saveResult()} className="min-h-10 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-white">ثبت نتیجه در سوابق</button>}</div>
        <button
          type="button"
          onClick={() => { setFirst(""); setSecond(""); setMode("of"); }}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-xs font-bold text-[var(--text-muted)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
        >
          <RotateCcw size={14} />
          پاک کردن
        </button>
      </div>
      {saveError&&<p role="status" className="mt-3 rounded-xl bg-[var(--surface-muted)] p-2 text-xs">{saveError}</p>}
    </section>
  );
}

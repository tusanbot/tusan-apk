import Link from "next/link";
import { ArrowLeft, Calculator, FileText, Image, Sparkles } from "lucide-react";

const plannedGroups = [
  { title: "محاسبات و ابزارهای عمومی", description: "ماشین‌حساب‌ها، تبدیل واحد و ابزارهای روزمره", icon: Calculator },
  { title: "مدیریت فایل و PDF", description: "ابزارهای PDF، تصویر، OCR و تبدیل اسناد", icon: FileText },
  { title: "تصویر و رسانه", description: "ابزارهای تصویر، ویدئو و پردازش رسانه", icon: Image },
  { title: "ابزارهای هوشمند", description: "ابزارهای مبتنی بر هوش مصنوعی توسن", icon: Sparkles }
];

export default function HomePage() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-12 pt-8 sm:px-6">
      <header className="rounded-[2rem] bg-[#071b2b] p-6 text-white shadow-xl sm:p-8">
        <div className="mb-8 flex items-center justify-between">
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold">نسخه مستقل ابزارها</span>
          <span className="text-sm font-bold text-emerald-300">TUSAN</span>
        </div>
        <p className="text-sm font-bold text-emerald-300">سریع، ساده، همیشه در دسترس</p>
        <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">ابزارهای آنلاین توسن</h1>
        <p className="mt-4 max-w-xl text-sm leading-8 text-slate-300">
          ابزارهای کاربردی توسن با تجربه‌ای بهینه برای موبایل؛ ابزارها پس از بررسی و انتقال مرحله‌ای از وب‌سایت اصلی در اینجا فعال می‌شوند.
        </p>
      </header>

      <section className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-black">دسته‌بندی ابزارها</h2>
          <span className="text-xs text-[var(--text-muted)]">در حال آماده‌سازی</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {plannedGroups.map(({ title, description, icon: Icon }) => (
            <article key={title} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-[var(--primary)]">
                <Icon size={22} />
              </div>
              <h3 className="mt-4 font-extrabold">{title}</h3>
              <p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">{description}</p>
              <div className="mt-4 flex items-center justify-between text-xs font-bold text-[var(--text-muted)]">
                <span>ابزارها پس از آزمون فعال می‌شوند</span>
                <ArrowLeft size={16} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-lg font-black">ابزار آماده استفاده</h2>
        <Link href="/tools/percentage-calculator" className="flex min-h-16 items-center justify-between rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm transition hover:border-emerald-400">
          <span>
            <span className="block font-extrabold text-slate-900">محاسبه درصد</span>
            <span className="mt-1 block text-xs text-slate-500">درصد یک عدد، درصد تغییر و اختلاف دو عدد</span>
          </span>
          <ArrowLeft className="text-emerald-700" size={20} />
        </Link>
      </section>

      <p className="mt-8 rounded-2xl border border-dashed border-[var(--border)] px-5 py-4 text-center text-xs leading-7 text-[var(--text-muted)]">
        این صفحه فعلاً پوسته اولیه برنامه است؛ هیچ ابزار نمایشی یا عملیات ناقصی به‌عنوان قابلیت آماده ارائه نشده است.
      </p>
    </main>
  );
}

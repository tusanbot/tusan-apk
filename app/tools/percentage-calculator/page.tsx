import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import PercentageCalculator from "@/components/tools/PercentageCalculator";

export const metadata: Metadata = {
  title: "محاسبه درصد آنلاین",
  description: "محاسبه درصد یک عدد، درصد تغییر، افزایش و کاهش و اختلاف دو عدد؛ مناسب موبایل و بدون ارسال اطلاعات.",
  alternates: { canonical: "/tools/percentage-calculator" }
};

export default function PercentageCalculatorPage() {
  return (
    <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10">
      <Link href="/tools" className="mb-6 inline-flex min-h-10 items-center gap-2 rounded-xl px-2 text-sm font-bold text-[var(--text-muted)] transition hover:text-[var(--primary)]">
        <ArrowRight size={18} />
        بازگشت به ابزارها
      </Link>
      <header className="mb-7">
        <div className="text-sm font-extrabold text-[var(--primary)]">ابزارهای محاسباتی توسن</div>
        <h1 className="mt-2 text-2xl font-black sm:text-3xl">محاسبه درصد آنلاین</h1>
        <p className="mt-3 text-sm leading-8 text-[var(--text-muted)]">
          درصد یک عدد، سهم یک مقدار از مقدار دیگر، درصد تغییر و اختلاف دو عدد را سریع محاسبه کنید.
        </p>
      </header>
      <PercentageCalculator />
    </main>
  );
}

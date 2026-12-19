"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Calculator, CreditCard, ArrowLeftRight, GraduationCap, Cake } from "lucide-react";
import { toolCatalog } from "@/lib/tool-catalog";
import CustomToolWorkspace from "@/components/tools/CustomToolWorkspace";
import PercentageCalculator from "@/components/tools/PercentageCalculator";

const calculators = [
  { id: "percentage-calculator", label: "درصد", icon: Calculator },
  { id: "loan-calculator", label: "اقساط وام", icon: CreditCard },
  { id: "unit-converter", label: "تبدیل واحد", icon: ArrowLeftRight },
  { id: "average-calculator", label: "معدل", icon: GraduationCap },
  { id: "age-calculator", label: "سن", icon: Cake },
] as const;

export default function CalculatorHubWorkspace() {
  const [selected, setSelected] = useState<(typeof calculators)[number]["id"]>("percentage-calculator");
  const tool = toolCatalog.find(item => item.id === selected);

  return (
    <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl space-y-4 px-4 pb-20 pt-6 sm:px-6">
      <header className="tool-workspace-hero rounded-3xl bg-[#082337] p-4 text-white sm:p-6">
        <div className="flex items-center gap-3"><Link href="/tools" aria-label="بازگشت به ابزارها" className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10"><ArrowRight size={18}/></Link><span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10"><Calculator size={23}/></span><h1 className="text-xl font-black">ماشین‌حساب جامع</h1></div>
        <p className="mt-2 text-sm leading-7 text-slate-300">پنج ابزار محاسباتی در یک محیط یکپارچه؛ بدون جابه‌جایی بین صفحه‌های جداگانه و کاملاً آفلاین.</p>
      </header>
      <nav className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 sm:grid-cols-5" aria-label="انتخاب ابزار محاسباتی">
        {calculators.map(({id,label,icon:Icon}) => (
          <button key={id} type="button" aria-pressed={selected===id} onClick={()=>setSelected(id)} className={selected===id ? "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-2 text-xs font-black text-white shadow-sm" : "flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--surface-muted)] px-2 text-xs font-bold text-[var(--text-muted)]"}>
            <Icon size={16}/>{label}
          </button>
        ))}
      </nav>
      {selected === "percentage-calculator" ? <PercentageCalculator/> : tool ? <CustomToolWorkspace tool={tool} embedded/> : null}
    </main>
  );
}

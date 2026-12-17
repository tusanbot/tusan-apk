"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Crown, X, AlertCircle } from "lucide-react";
import { toolQuotaPolicies, toolFeaturePolicies } from "@/lib/subscription/tool-policies";
type BlockedDetail = { toolTitle?: string; reason?: string };
export default function ToolQuotaNotice({ toolId }: { toolId: string }) {
  const [blocked,setBlocked]=useState<BlockedDetail|null>(null),[open,setOpen]=useState(false);
  const policy=toolQuotaPolicies[toolId];
  const featurePrefix=toolId==="invoice-builder"?"invoice.":toolId==="resume-builder"?"resume.":toolId==="qr-code-generator"?"qr.":toolId==="cybercafe-form-builder"?"forms.":toolId==="pdf-scan-enhancer"?"scan.":toolId==="image-manager"?"image.":toolId==="video-manager"?"video.":toolId.startsWith("pdf-")&&toolId!=="pdf-to-word"?"pdf.":toolId+".";
  const features=useMemo(()=>toolFeaturePolicies.filter(item=>item.code.startsWith(featurePrefix)),[featurePrefix]);
  useEffect(()=>{const handler=(event:Event)=>setBlocked((event as CustomEvent<BlockedDetail>).detail??{});window.addEventListener("tusan:quota-blocked",handler);return()=>window.removeEventListener("tusan:quota-blocked",handler)},[]);
  if(!policy&&features.length===0)return null;
  const metricNames:Record<string,string>={operations:"عملیات",files:"فایل",pages:"صفحه",images:"تصویر",minutes:"دقیقه ویدیو",invoices:"فاکتور",codes:"کد QR",resumes:"رزومه"};
  return <>
    {blocked&&<div className="fixed bottom-4 left-4 z-[80] print:hidden"><button type="button" onClick={()=>setOpen(v=>!v)} aria-label="نمایش محدودیت‌های ابزار و امکانات پلاس" className="flex h-11 items-center gap-2 rounded-full border border-amber-400 bg-[var(--surface)] px-3 text-xs font-black text-amber-700 shadow-lg dark:text-amber-300"><AlertCircle size={17}/><span>محدودیت استفاده</span></button></div>}
    {open&&blocked&&<div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45 p-3 sm:items-center" onClick={()=>setOpen(false)}><section role="dialog" aria-modal="true" aria-labelledby="tool-quota-title" onClick={e=>e.stopPropagation()} className="max-h-[78dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl">
      <div className="flex items-center justify-between gap-3"><h2 id="tool-quota-title" className="text-base font-black">محدودیت استفاده از {policy?.title??blocked.toolTitle??"این ابزار"}</h2><button type="button" onClick={()=>setOpen(false)} aria-label="بستن" className="rounded-lg p-2"><X size={19}/></button></div>
      <p className="mt-2 rounded-xl bg-amber-500/10 p-3 text-sm leading-6">{blocked.reason==="plan_required"?"این امکان فقط برای مشترکان توسن پلاس فعال است؛ عملیات انجام نشد و خروجی ساخته یا ذخیره نمی‌شود.":"سهمیه رایگان این ابزار به پایان رسیده است؛ عملیات انجام نشد و فایل خروجی ذخیره یا دریافت نمی‌شود. پس از بازنشانی سهمیه یا با فعال‌سازی پلاس می‌توانید ادامه دهید."}</p>
      {policy&&<div className="mt-3 space-y-1 text-xs leading-6"><strong>سهمیه حساب رایگان</strong>{Object.entries(policy.metrics).map(([metric,limit])=><p key={metric}>{metricNames[metric]??metric}: روزانه {limit?.daily??"نامحدود"} و ماهانه {limit?.monthly??"نامحدود"}.</p>)}{policy.plusUnlimited&&<p>با توسن پلاس، سهمیه این ابزار نامحدود است.</p>}</div>}
      {features.length>0&&<div className="mt-3 border-t border-[var(--border)] pt-3"><strong className="text-sm">امکانات ویژه پلاس</strong><ul className="mt-2 space-y-2">{features.map(feature=><li key={feature.code} className="flex items-start gap-2 text-xs leading-5"><Crown size={15} className="mt-0.5 shrink-0 text-amber-500"/><span>{feature.title}</span></li>)}</ul></div>}
      <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">برای ثبت سهمیه، باید وارد حساب کاربری شده باشید. محدودیت اعمال‌شده مانع تولید، ذخیره یا دریافت خروجی می‌شود.</p>
      <Link href="/subscription" onClick={()=>setOpen(false)} className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white">مشاهده و فعال‌سازی توسن پلاس</Link>
    </section></div>}
  </>;
}

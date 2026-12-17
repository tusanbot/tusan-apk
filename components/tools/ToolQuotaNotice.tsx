import Link from "next/link";
import { toolQuotaPolicies, toolFeaturePolicies } from "@/lib/subscription/tool-policies";

export default function ToolQuotaNotice({ toolId }: { toolId: string }) {
  const policy = toolQuotaPolicies[toolId];
  const featurePrefix = toolId === "invoice-builder" ? "invoice."
    : toolId === "resume-builder" ? "resume."
    : toolId === "qr-code-generator" ? "qr."
    : toolId === "cybercafe-form-builder" ? "forms."
    : toolId === "pdf-scan-enhancer" ? "scan."
    : toolId === "image-manager" ? "image."
    : toolId === "video-manager" ? "video."
    : toolId.startsWith("pdf-") && toolId !== "pdf-to-word" ? "pdf."
    : toolId + ".";
  const features = toolFeaturePolicies.filter(item => item.code.startsWith(featurePrefix));
  if (!policy && features.length === 0) return null;
  const metricNames: Record<string,string> = { operations:"عملیات",files:"فایل",pages:"صفحه",images:"تصویر",minutes:"دقیقه ویدیو",invoices:"فاکتور",codes:"کد QR",resumes:"رزومه" };
  return <aside className="mx-auto my-2 w-[calc(100%-1.5rem)] max-w-3xl rounded-2xl border border-amber-300/70 bg-amber-50/90 p-3 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
    <strong className="text-sm">محدودیت استفاده و امکانات اشتراک · {policy?.title ?? "این ابزار"}</strong>
    {policy && <div className="mt-2 grid gap-1 text-xs leading-6">
      {Object.entries(policy.metrics).map(([metric,limit]) => <p key={metric}>{metricNames[metric] ?? metric}: روزانه {limit?.daily ?? "نامحدود"} و ماهانه {limit?.monthly ?? "نامحدود"} برای حساب رایگان.</p>)}
      {policy.plusUnlimited && <p>با توسن پلاس، سهمیه این ابزار نامحدود است.</p>}
    </div>}
    {features.length > 0 && <div className="mt-2 border-t border-amber-300/70 pt-2 text-xs leading-6"><p className="font-bold">امکانات ویژه توسن پلاس:</p><ul className="list-disc space-y-0.5 pr-5">{features.map(feature=><li key={feature.code}>{feature.title}</li>)}</ul></div>}
    <p className="mt-2 text-xs leading-6">برای ثبت سهمیه باید وارد حساب رایگان شوید. اگر سهمیه تمام شود یا قابلیت به پلاس نیاز داشته باشد، عملیات انجام نمی‌شود و فایل خروجی ساخته، ذخیره یا دریافت نخواهد شد؛ پیام علت در همین ابزار نمایش داده می‌شود.</p>
    <Link href="/subscription" className="mt-2 inline-flex min-h-9 items-center rounded-lg bg-amber-200 px-3 text-xs font-black text-amber-950 dark:bg-amber-900 dark:text-amber-50">مشاهده شرایط توسن پلاس</Link>
  </aside>;
}
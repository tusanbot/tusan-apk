"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowRight, Cloud, HardDrive, Pencil, RefreshCw, Trash2, X, Check } from "lucide-react";
import { cacheToolHistoryItem, deleteToolHistory, getToolHistoryBlob, listToolHistory, renameToolHistory, type ToolHistoryItem } from "@/lib/tool-history";

const formatDate = (value: string) => new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const formatSize = (value: number) => value < 1024 ? value + " B" : value < 1024 * 1024 ? (value / 1024).toFixed(1) + " KB" : (value / 1024 / 1024).toFixed(1) + " MB";

export default function ToolHistoryClient() {
  const [items, setItems] = useState<ToolHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [busyId, setBusyId] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try { setItems(await listToolHistory()); }
    catch { setError("خواندن سوابق ذخیره‌شده ناموفق بود. فضای ذخیره‌سازی دستگاه را بررسی کنید."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function saveTitle(item: ToolHistoryItem) {
    if (!title.trim()) return;
    await renameToolHistory(item.id, title.trim());
    setEditing(null);
    await refresh();
  }

  async function remove(item: ToolHistoryItem) {
    if (!window.confirm("این سابقه و فایل ذخیره‌شده حذف شود؟")) return;
    setBusyId(item.id);
    await deleteToolHistory(item.id);
    await refresh();
    setBusyId("");
  }

  async function download(item: ToolHistoryItem) {
    setBusyId(item.id);
    try {
      const blob = await getToolHistoryBlob(item);
      if (!blob) throw new Error("file_missing");
      await cacheToolHistoryItem(item, blob);
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        const saved = await Filesystem.writeFile({ path: "Tosan/" + item.fileName, data: btoa(binary), directory: Directory.Documents, recursive: true });
        const { Share } = await import("@capacitor/share");
        await Share.share({ title: item.toolTitle, text: "فایل از سوابق توسن دریافت شد.", url: saved.uri, dialogTitle: "بازکردن یا اشتراک‌گذاری فایل" });
      } else {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url; anchor.download = item.fileName; document.body.appendChild(anchor); anchor.click(); anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch { setError("دریافت فایل ناموفق بود؛ ممکن است فایل ابری در دسترس نباشد."); }
    finally { setBusyId(""); }
  }

  return (
    <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl space-y-4 px-4 pb-24 pt-6 sm:px-6">
      <header className="tool-workspace-hero rounded-3xl bg-[#082337] p-5 text-white sm:p-7">
        <Link href="/tools" className="tool-back-link inline-flex items-center gap-2"><ArrowRight size={16}/> بازگشت به ابزارها</Link>
        <div className="mt-4 flex items-center justify-between gap-3"><div><h1 className="text-2xl font-black">سوابق ابزارها</h1><p className="mt-2 text-sm leading-7 text-slate-300">فایل‌های ساخته‌شده، تبدیل‌شده و ویرایش‌شده در این بخش نگهداری می‌شوند.</p></div><button type="button" onClick={()=>void refresh()} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/20 bg-white/10" aria-label="تازه‌سازی"><RefreshCw size={18}/></button></div>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-black">فهرست سوابق</h2><span className="text-xs text-[var(--text-muted)]">{new Intl.NumberFormat("fa-IR").format(items.length)} مورد</span></div>
        {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="py-8 text-center text-sm text-[var(--text-muted)]">در حال بارگذاری سوابق…</p>
          : items.length === 0 ? <div className="py-10 text-center"><HardDrive size={30} className="mx-auto mb-3 text-[var(--text-muted)]"/><strong className="block">هنوز سابقه‌ای ثبت نشده است</strong><p className="mt-2 text-xs text-[var(--text-muted)]">پس از ساخت یا تبدیل فایل، خروجی‌ها در اینجا نمایش داده می‌شوند.</p></div>
          : <div className="space-y-3">{items.map(item => <article key={item.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                {editing===item.id ? <div className="flex gap-2"><input value={title} onChange={e=>setTitle(e.target.value)} className="min-h-10 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm" aria-label="عنوان سابقه"/><button onClick={()=>void saveTitle(item)} className="rounded-lg bg-[var(--primary)] px-3 text-white" aria-label="ذخیره عنوان"><Check size={16}/></button><button onClick={()=>setEditing(null)} className="rounded-lg border border-[var(--border)] px-3" aria-label="لغو"><X size={16}/></button></div>
                  : <><strong className="block break-words text-sm">{item.toolTitle}</strong><span className="mt-1 block break-all text-xs text-[var(--text-muted)]">{item.fileName}</span></>}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--text-muted)]"><span>{formatDate(item.createdAt)}</span><span>{formatSize(item.sizeBytes)}</span><span className="inline-flex items-center gap-1">{item.remote?<><Cloud size={12}/> آنلاین پلاس</>:<><HardDrive size={12}/> ذخیره محلی</>}</span></div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" onClick={()=>{setEditing(item.id);setTitle(item.toolTitle);}} className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface)]" aria-label="ویرایش عنوان"><Pencil size={15}/></button>
                <button type="button" onClick={()=>void download(item)} disabled={busyId===item.id} className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--primary)] text-white disabled:opacity-50" aria-label="دریافت فایل"><ArrowDownToLine size={16}/></button>
                <button type="button" onClick={()=>void remove(item)} disabled={busyId===item.id} className="grid h-9 w-9 place-items-center rounded-lg border border-red-200 bg-red-50 text-red-700 disabled:opacity-50" aria-label="حذف سابقه"><Trash2 size={15}/></button>
              </div>
            </div>
          </article>)}</div>}
      </section>
      <p className="text-xs leading-6 text-[var(--text-muted)]">حساب عادی سوابق را روی همین دستگاه نگه می‌دارد. کاربران توسن پلاس علاوه بر نسخه محلی، نسخه ابری سوابق را در حساب خود همگام‌سازی می‌کنند.</p>
    </main>
  );
}

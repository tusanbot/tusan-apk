"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, Cloud, FileAudio, FileText, HardDrive, Image as ImageIcon, Pencil, RefreshCw, Trash2, X, Check, Eye } from "lucide-react";
import {
  cacheToolHistoryItem, deleteToolHistory, getToolHistoryBlob, listToolHistory,
  renameToolHistory, type ToolHistoryItem
} from "@/lib/tool-history";

const formatDate = (value: string) => new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
const formatSize = (value: number) => value < 1024 ? value + " B" : value < 1024 * 1024 ? (value / 1024).toFixed(1) + " KB" : (value / 1024 / 1024).toFixed(1) + " MB";

export default function ToolHistoryPanel({ toolId, toolTitle }: { toolId: string; toolTitle: string }) {
  const [items, setItems] = useState<ToolHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [preview, setPreview] = useState<{id:string;url:string;mime:string;text?:string;name:string}|null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const all = await listToolHistory();
      setItems(all.filter(item => item.toolId === toolId));
    } catch {
      setError("خواندن سوابق این ابزار ناموفق بود. فضای ذخیره‌سازی دستگاه را بررسی کنید.");
    } finally { setLoading(false); }
  }, [toolId]);

  useEffect(() => {
    void refresh();
    const onSaved = () => { void refresh(); };
    window.addEventListener("tusan:file-saved", onSaved);
    return () => {
      window.removeEventListener("tusan:file-saved", onSaved);
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [refresh, preview?.url]);

  async function openPreview(item: ToolHistoryItem) {
    setBusyId(item.id);
    try {
      const blob = await getToolHistoryBlob(item);
      if (!blob) throw new Error("file_missing");
      await cacheToolHistoryItem(item, blob);
      const url = URL.createObjectURL(blob);
      const isText = blob.type.startsWith("text/") || /\.(txt|md|json|csv)$/i.test(item.fileName);
      const text = isText ? await blob.text() : undefined;
      setPreview({ id:item.id, url, mime:blob.type, text, name:item.fileName });
    } catch {
      setError("پیش‌نمایش در دسترس نیست؛ فایل را دوباره دریافت کنید.");
    } finally { setBusyId(""); }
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
        for (let i=0;i<bytes.length;i+=0x8000) binary += String.fromCharCode(...bytes.subarray(i,i+0x8000));
        const saved = await Filesystem.writeFile({ path:"Tosan/"+item.fileName, data:btoa(binary), directory:Directory.Documents, recursive:true });
        const { Share } = await import("@capacitor/share");
        await Share.share({ title:item.toolTitle, text:"فایل از سوابق ابزار دریافت شد.", url:saved.uri, dialogTitle:"بازکردن یا اشتراک‌گذاری فایل" });
      } else {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href=url; anchor.download=item.fileName; document.body.appendChild(anchor); anchor.click(); anchor.remove();
        window.setTimeout(()=>URL.revokeObjectURL(url),30000);
      }
    } catch {
      setError("دریافت فایل ناموفق بود؛ ممکن است نسخه ابری فایل در دسترس نباشد.");
    } finally { setBusyId(""); }
  }

  async function saveTitle(item: ToolHistoryItem) {
    if (!editTitle.trim()) return;
    await renameToolHistory(item.id, editTitle.trim());
    setEditingId(null);
    await refresh();
  }

  async function remove(item: ToolHistoryItem) {
    if (!window.confirm("این سابقه و فایل ذخیره‌شده حذف شود؟")) return;
    setBusyId(item.id);
    await deleteToolHistory(item.id);
    if (preview?.id === item.id) setPreview(null);
    await refresh();
    setBusyId("");
  }

  return <section className="mx-auto mt-5 w-full max-w-3xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-5" aria-label={"سوابق "+toolTitle}>
    <div className="mb-3 flex items-center justify-between gap-3">
      <div><h2 className="font-black">سوابق {toolTitle}</h2><p className="mt-1 text-xs text-[var(--text-muted)]">خروجی‌ها و فایل‌های همین ابزار</p></div>
      <button type="button" onClick={()=>void refresh()} className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--border)]" aria-label="تازه‌سازی سوابق"><RefreshCw size={15}/></button>
    </div>
    {error&&<p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-xs leading-6 text-red-800">{error}</p>}
    {loading ? <p className="py-5 text-center text-sm text-[var(--text-muted)]">در حال بارگذاری…</p>
      : items.length===0 ? <div className="rounded-xl bg-[var(--surface-muted)] px-4 py-6 text-center"><HardDrive size={24} className="mx-auto mb-2 text-[var(--text-muted)]"/><p className="text-sm font-bold">هنوز خروجی‌ای برای این ابزار ذخیره نشده است.</p><p className="mt-1 text-xs text-[var(--text-muted)]">پس از ذخیره یک خروجی، سابقه آن در همین‌جا نمایش داده می‌شود.</p></div>
      : <div className="space-y-2">{items.map(item=><article key={item.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--surface)] text-[var(--primary)]">{item.mimeType.startsWith("audio/")?<FileAudio size={18}/>:item.mimeType.startsWith("image/")?<ImageIcon size={18}/>:<FileText size={18}/>}</span>
          <div className="min-w-0 flex-1">
            {editingId===item.id ? <div className="flex gap-2"><input value={editTitle} onChange={e=>setEditTitle(e.target.value)} aria-label="عنوان سابقه" className="min-h-9 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"/><button type="button" onClick={()=>void saveTitle(item)} className="rounded-lg bg-[var(--primary)] px-2 text-white" aria-label="ذخیره عنوان"><Check size={15}/></button><button type="button" onClick={()=>setEditingId(null)} className="rounded-lg border border-[var(--border)] px-2" aria-label="لغو"><X size={15}/></button></div>
              : <><strong className="block break-words text-sm">{item.toolTitle}</strong><span className="mt-1 block break-all text-xs text-[var(--text-muted)]">{item.fileName}</span></>}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--text-muted)]"><span>{formatDate(item.createdAt)}</span><span>{formatSize(item.sizeBytes)}</span><span className="inline-flex items-center gap-1">{item.remote?<><Cloud size={11}/> ابری پلاس</>:<><HardDrive size={11}/> محلی</>}</span></div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={()=>void openPreview(item)} disabled={busyId===item.id} className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface)]" aria-label="پیش‌نمایش"><Eye size={14}/></button>
            <button type="button" onClick={()=>{setEditingId(item.id);setEditTitle(item.toolTitle);}} className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface)]" aria-label="ویرایش عنوان"><Pencil size={14}/></button>
            <button type="button" onClick={()=>void download(item)} disabled={busyId===item.id} className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--primary)] text-white disabled:opacity-50" aria-label="دریافت فایل"><ArrowDownToLine size={14}/></button>
            <button type="button" onClick={()=>void remove(item)} disabled={busyId===item.id} className="grid h-8 w-8 place-items-center rounded-lg border border-red-200 bg-red-50 text-red-700 disabled:opacity-50" aria-label="حذف سابقه"><Trash2 size={14}/></button>
          </div>
        </div>
      </article>)}</div>}
    {preview&&<div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
      <div className="mb-3 flex items-center justify-between gap-2"><strong className="break-all text-sm">{preview.name}</strong><button type="button" onClick={()=>setPreview(null)} aria-label="بستن پیش‌نمایش"><X size={17}/></button></div>
      {preview.text!==undefined ? <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words text-sm leading-7">{preview.text}</pre>
        : preview.mime.startsWith("audio/") ? <audio controls src={preview.url} className="w-full"/>
        : preview.mime.startsWith("image/") ? <img src={preview.url} alt={preview.name} className="mx-auto max-h-80 max-w-full rounded-lg object-contain"/>
        : preview.mime==="application/pdf" ? <iframe title={preview.name} src={preview.url} className="h-80 w-full rounded-lg bg-white"/>
        : <p className="text-sm text-[var(--text-muted)]">پیش‌نمایش مستقیم این قالب پشتیبانی نمی‌شود؛ فایل را دریافت کنید.</p>}
    </div>}
  </section>;
}

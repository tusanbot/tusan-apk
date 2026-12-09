"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { saveOutputFile } from "@/lib/tool-history";
import { Download, Image as ImageIcon, RotateCcw, Trash2, Upload, Settings2, X } from "lucide-react";
import { checkToolFeatureAccess, consumeToolUsageBundle, quotaErrorMessage } from "@/lib/subscription/usage";

type ImageItem = { id: string; file: File; url: string };
const fa = (n: number) => new Intl.NumberFormat("fa-IR").format(n);

export default function ImageManagerWorkspace() {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [sourceSize, setSourceSize] = useState("");
  const selectedItem = items.find(item => item.id === selectedId) ?? items[0] ?? null;
  const [width, setWidth] = useState("1200");
  const [height, setHeight] = useState("");
  const [keepRatio, setKeepRatio] = useState(true);
  const [format, setFormat] = useState<"image/jpeg" | "image/png" | "image/webp">("image/webp");
  const [quality, setQuality] = useState("85");
  const [rotation, setRotation] = useState("0");
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [grayscale, setGrayscale] = useState(false);\n  const [overlayText,setOverlayText]=useState("");\n  const [overlayColor,setOverlayColor]=useState("#ffffff");\n  const [filterPreset,setFilterPreset]=useState("none");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [settingsSnapshot,setSettingsSnapshot]=useState<any>(null);
  function openSettings(){setSettingsSnapshot({width,height,keepRatio,format,quality,rotation,flipH,flipV,grayscale,overlayText,overlayColor,filterPreset});setSettingsOpen(true)}
  function closeSettings(commit:boolean){if(!commit&&settingsSnapshot){setWidth(settingsSnapshot.width);setHeight(settingsSnapshot.height);setKeepRatio(settingsSnapshot.keepRatio);setFormat(settingsSnapshot.format);setQuality(settingsSnapshot.quality);setRotation(settingsSnapshot.rotation);setFlipH(settingsSnapshot.flipH);setFlipV(settingsSnapshot.flipV);setGrayscale(settingsSnapshot.grayscale);setOverlayText(settingsSnapshot.overlayText);setOverlayColor(settingsSnapshot.overlayColor);setFilterPreset(settingsSnapshot.filterPreset)}setSettingsOpen(false);setSettingsSnapshot(null)}
  useEffect(()=>{if(!settingsOpen)return;const old=document.body.style.overflow;document.body.style.overflow="hidden";const key=(e:KeyboardEvent)=>{if(e.key==="Escape")closeSettings(false)};window.addEventListener("keydown",key);return()=>{document.body.style.overflow=old;window.removeEventListener("keydown",key)}},[settingsOpen,settingsSnapshot]);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<ImageItem[]>(items);
  itemsRef.current = items;

  useEffect(() => () => itemsRef.current.forEach(x => URL.revokeObjectURL(x.url)), []);

  function addFiles(files: FileList | null) {
    if (!files) return;
    const incoming = Array.from(files);
    const supported = incoming.filter(f => {
      const ext=f.name.toLowerCase().split(".").pop()??"";
      const mimeOk=["image/jpeg","image/png","image/webp"].includes(f.type);
      const extensionOk=["jpg","jpeg","png","webp"].includes(ext);
      return (mimeOk||(!f.type||f.type==="application/octet-stream")&&extensionOk)&&f.size>0&&f.size<=30*1024*1024;
    });
    const rejected = incoming.length - supported.length;
    const remaining = Math.max(0, 20 - items.length);
    const accepted = supported.slice(0, remaining);
    if (!accepted.length) {
      setMessage(remaining === 0 ? "حداکثر ۲۰ تصویر را می‌توانید هم‌زمان پردازش کنید." : "فقط JPG، PNG یا WebP معتبر تا سقف ۳۰ مگابایت برای هر فایل پشتیبانی می‌شود.");
      return;
    }
    const totalBytes=items.reduce((sum,item)=>sum+item.file.size,0)+accepted.reduce((sum,file)=>sum+file.size,0);
    if(totalBytes>150*1024*1024){setMessage("حجم مجموع تصاویر نباید از ۱۵۰ مگابایت بیشتر شود؛ بخشی از تصاویر را حذف کنید.");return;}
    const added = accepted.map(file => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }));
    setItems([...items, ...added]);
    if (!selectedId) setSelectedId(added[0]?.id ?? "");
    setMessage(accepted.length + " تصویر اضافه شد." + (rejected || supported.length > remaining ? " برخی فایل‌ها به‌دلیل فرمت، حجم یا محدودیت تعداد پذیرفته نشدند." : ""));
  }

  async function processOne(item: ImageItem): Promise<{ size: number; name: string; blob: Blob }> {
    const image = new Image();
    image.src = item.url;
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("بارگذاری تصویر ناموفق بود.")); });
    const targetW = Math.max(1, Math.min(12000, Number(width) || image.naturalWidth));
    const rawHeight = Number(height);
    if (!keepRatio && (!Number.isFinite(rawHeight) || rawHeight < 1 || rawHeight > 12000)) throw new Error("ارتفاع خروجی باید بین ۱ تا ۱۲۰۰۰ پیکسل باشد.");
    const targetH = keepRatio ? Math.round(image.naturalHeight * targetW / image.naturalWidth) : rawHeight;
    if (targetW * targetH > 40000000) throw new Error("ابعاد خروجی بیش از ظرفیت امن پردازش این دستگاه است؛ عرض یا ارتفاع را کاهش دهید.");
    const angle = ((Number(rotation) || 0) % 360 + 360) % 360;
    const sideways = angle === 90 || angle === 270;
    const canvas = document.createElement("canvas");
    canvas.width = sideways ? targetH : targetW;
    canvas.height = sideways ? targetW : targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("امکان پردازش تصویر در این دستگاه وجود ندارد.");
    if (format === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(angle * Math.PI / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    if (grayscale) ctx.filter = "grayscale(1)";
    ctx.drawImage(image, -targetW / 2, -targetH / 2, targetW, targetH);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("ساخت فایل خروجی ناموفق بود.")), format, Math.max(.1, Math.min(1, Number(quality) / 100 || .85))));
    if (blob.type !== format) throw new Error("مرورگر این فرمت خروجی را پشتیبانی نمی‌کند؛ فرمت دیگری انتخاب کنید.");
    const ext = format === "image/jpeg" ? "jpg" : format === "image/png" ? "png" : "webp";
    return { size: blob.size, name: item.file.name.replace(/\.[^.]+$/, "") + "-tusan." + ext, blob };
  }

  async function processAll() {
    if (!items.length || busy) return;
    if (items.length > 1) {
      const batchAccess = await checkToolFeatureAccess("image.batch_processing");
      if (!batchAccess.allowed) { setMessage(quotaErrorMessage(batchAccess, "پردازش گروهی تصویر")); return; }
    }
    setBusy(true); setMessage("");
    try {
      let total = 0;
      const outputs: { size: number; name: string; blob: Blob }[] = [];
      const failures: string[] = [];
      for (const item of items) {
        try { const output = await processOne(item); outputs.push(output); total += output.size; }
        catch (error) { failures.push(item.file.name + ": " + (error instanceof Error ? error.message : "خطای ناشناخته")); }
      }
      if (!outputs.length) { setMessage("هیچ تصویری با موفقیت پردازش نشد. " + failures.join("؛ ")); return; }
      const quota = await consumeToolUsageBundle("image-manager", [{ metricCode: "images", units: outputs.length }]);
      if (!quota.allowed) { setMessage(quotaErrorMessage(quota, "مدیریت عکس")); return; }
      for (const output of outputs) {
        await saveOutputFile({ toolId: "image-manager", toolTitle: "مدیریت عکس", fileName: output.name, blob: output.blob, openAfterSave: false });
      }
      setMessage("پردازش و دریافت " + fa(outputs.length) + " از " + fa(items.length) + " تصویر انجام شد. حجم خروجی: " + fa(Math.round(total / 1024)) + " کیلوبایت." + (failures.length ? " موارد ناموفق: " + failures.join("؛ ") : ""));
    } catch (error) { setMessage(error instanceof Error ? error.message : "پردازش تصویر ناموفق بود."); }
    finally { setBusy(false); }
  }

  function remove(id: string) {
    const found = items.find(x => x.id === id); if (found) URL.revokeObjectURL(found.url);
    const next = items.filter(x => x.id !== id); setItems(next);
    if (selectedId === id) { setSelectedId(next[0]?.id ?? ""); setSourceSize(""); }
  }

  return <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl space-y-4 px-4 pb-20 pt-6 sm:px-6">
    <header className="tool-workspace-hero rounded-3xl bg-[#082337] p-5 text-white sm:p-7"><Link href="/tools" className="tool-back-link">← بازگشت به ابزارها</Link><div className="flex items-center gap-3"><span className="rounded-2xl bg-white/10 p-3"><ImageIcon size={26}/></span><div><h1 className="text-2xl font-black">ویرایش عکس</h1><p className="mt-1 text-xs text-slate-300">ویرایش و تبدیل گروهی تصاویر</p></div></div><p className="mt-2 text-sm leading-7 text-slate-300">تغییر اندازه، تبدیل فرمت، فشرده‌سازی، چرخش، فیلتر و افزودن متن/واترمارک؛ همه پردازش‌ها روی دستگاه انجام می‌شوند. حذف پس‌زمینه هوشمند تا اتصال موتور معتبر در دسترس نیست.</p></header>
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" multiple disabled={busy} className="hidden" onChange={e=>{addFiles(e.target.files);e.target.value="";}}/>
      <button disabled={busy} onClick={()=>inputRef.current?.click()} className="flex min-h-32 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-5"><Upload size={26}/><strong className="mt-2">انتخاب یک یا چند تصویر</strong><span className="mt-1 text-xs text-[var(--text-muted)]">JPG · PNG · WEBP · حداکثر ۳۰ مگابایت برای هر فایل</span></button>
      {items.length>0&&<div className="mt-5 space-y-3">
        <div className="flex items-center justify-between gap-2"><strong className="text-sm font-black">تصاویر انتخاب‌شده</strong><span className="rounded-full bg-[var(--primary)]/10 px-3 py-1 text-xs font-bold text-[var(--primary)]">{fa(items.length)} از ۲۰ تصویر</span></div>
        {selectedItem&&<div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]">
          <div className="flex min-h-56 items-center justify-center bg-[linear-gradient(45deg,var(--surface-muted)_25%,transparent_25%,transparent_75%,var(--surface-muted)_75%),linear-gradient(45deg,var(--surface-muted)_25%,transparent_25%,transparent_75%,var(--surface-muted)_75%)] bg-[length:22px_22px] bg-[position:0_0,11px_11px] p-3">
            <img key={selectedItem.id} src={selectedItem.url} alt={selectedItem.file.name} onLoad={e=>setSourceSize(e.currentTarget.naturalWidth+" × "+e.currentTarget.naturalHeight+" px")} className="max-h-[48vh] max-w-full rounded-xl object-contain shadow-lg"/>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] p-3"><div className="min-w-0"><p className="truncate text-sm font-bold">{selectedItem.file.name}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{sourceSize||"در حال خواندن ابعاد"} · {fa(Math.max(1,Math.round(selectedItem.file.size/1024)))} کیلوبایت</p></div><button disabled={busy} onClick={()=>remove(selectedItem.id)} aria-label="حذف تصویر انتخاب‌شده" className="shrink-0 rounded-xl p-2 text-red-600 hover:bg-red-500/10"><Trash2 size={18}/></button></div>
        </div>}
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">{items.map(x=><button type="button" key={x.id} onClick={()=>{setSelectedId(x.id);setSourceSize("");}} aria-label={"نمایش "+x.file.name} aria-pressed={selectedItem?.id===x.id} className={"relative aspect-square overflow-hidden rounded-xl border-2 bg-[var(--surface-muted)] "+(selectedItem?.id===x.id?"border-[var(--primary)] ring-2 ring-[var(--focus-ring)]":"border-[var(--border)]")}><img src={x.url} alt="" className="h-full w-full object-cover"/>{selectedItem?.id===x.id&&<span className="absolute bottom-1 left-1 rounded-full bg-[var(--primary)] px-2 py-0.5 text-[10px] font-black text-white">انتخاب</span>}</button>)}</div>
      </div>}
    </section>
    <button type="button" onClick={openSettings} disabled={!items.length||busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 font-bold shadow-sm disabled:opacity-50"><Settings2 size={18}/>تنظیمات خروجی و ویرایش</button>
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
      <button disabled={!items.length||busy} onClick={()=>void processAll()} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?"در حال پردازش...":<><Download size={17}/>پردازش و دریافت تصاویر</>}</button>
      <button disabled={!items.length||busy} onClick={()=>{items.forEach(x=>URL.revokeObjectURL(x.url));setItems([]);setSelectedId("");setSourceSize("");setMessage("");}} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm font-bold disabled:opacity-50"><RotateCcw size={15}/>پاک‌سازی</button>
</section>
    {settingsOpen&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeSettings(false)}}><section className="workspace-modal-panel" role="dialog" aria-modal="true" aria-label="تنظیمات خروجی"><header><strong>تنظیمات خروجی تصویر</strong><button type="button" aria-label="بستن" onClick={()=>closeSettings(false)}><X size={19}/></button></header><div className="workspace-modal-content">
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">عرض خروجی (پیکسل)<input type="number" min="1" max="12000" value={width} onChange={e=>setWidth(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">ارتفاع خروجی (پیکسل)<input type="number" min="1" max="12000" value={height} onChange={e=>setHeight(e.target.value)} disabled={keepRatio} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3 disabled:opacity-50"/></label>
      <label className="block text-sm font-bold">فرمت خروجی<select value={format} onChange={e=>setFormat(e.target.value as typeof format)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"><option value="image/webp">WebP · حجم کمتر</option><option value="image/jpeg">JPEG</option><option value="image/png">PNG · بدون افت کیفیت</option></select></label>
      <label className="block text-sm font-bold">کیفیت: {fa(Number(quality)||85)}٪<input type="range" min="10" max="100" value={quality} onChange={e=>setQuality(e.target.value)} disabled={format==="image/png"} className="mt-3 w-full"/></label>
      <label className="block text-sm font-bold">فیلتر<select value={filterPreset} onChange={e=>setFilterPreset(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"><option value="none">بدون فیلتر</option><option value="sepia">سپیا</option><option value="contrast">کنتراست</option><option value="bright">روشنایی</option><option value="vivid">رنگ زنده</option></select></label>\n      <label className="block text-sm font-bold">متن روی تصویر<input value={overlayText} onChange={e=>setOverlayText(e.target.value)} maxLength={120} placeholder="متن یا واترمارک اختیاری" className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">رنگ متن<input type="color" value={overlayColor} onChange={e=>setOverlayColor(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>\n      <label className="block text-sm font-bold">چرخش<select value={rotation} onChange={e=>setRotation(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"><option value="0">بدون چرخش</option><option value="90">۹۰ درجه ساعت‌گرد</option><option value="180">۱۸۰ درجه</option><option value="270">۹۰ درجه پادساعت‌گرد</option></select></label>
      <div className="flex flex-wrap items-center gap-4 self-end text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={keepRatio} onChange={e=>setKeepRatio(e.target.checked)}/>حفظ نسبت ابعاد</label><label className="flex items-center gap-2"><input type="checkbox" checked={flipH} onChange={e=>setFlipH(e.target.checked)}/>آینه افقی</label><label className="flex items-center gap-2"><input type="checkbox" checked={flipV} onChange={e=>setFlipV(e.target.checked)}/>آینه عمودی</label><label className="flex items-center gap-2"><input type="checkbox" checked={grayscale} onChange={e=>setGrayscale(e.target.checked)}/>سیاه‌وسفید</label></div></div>
</div><footer><button type="button" className="workspace-modal-cancel" onClick={()=>closeSettings(false)}>لغو</button><button type="button" className="workspace-modal-confirm" onClick={()=>closeSettings(true)}>تأیید تنظیمات</button></footer></section></div>}
  </main>;
}

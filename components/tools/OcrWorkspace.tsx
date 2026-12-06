"use client";

import { useState } from "react";
import { createWorker } from "tesseract.js";
import { FileText, Loader2, Upload, Copy, Download, Trash2 } from "lucide-react";

type Props = { onBack?: () => void };
const fa=(n:number)=>new Intl.NumberFormat("fa-IR").format(n);
const MAX_FILE_SIZE=25*1024*1024;
const MAX_PDF_PAGES=30;

export default function OcrWorkspace() {
  const [file,setFile]=useState<File|null>(null);
  const [language,setLanguage]=useState<"fas+eng"|"eng">("fas+eng");
  const [text,setText]=useState("");
  const [progress,setProgress]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");

  async function runOcr() {
    if(!file)return;
    setBusy(true);setProgress(0);setText("");setError("");
    setMessage("در حال آماده‌سازی موتور OCR؛ دریافت زبان در اجرای نخست ممکن است به اینترنت نیاز داشته باشد.");
    let worker: Awaited<ReturnType<typeof createWorker>>|undefined;
    try {
      if(file.size>MAX_FILE_SIZE)throw new Error("حجم فایل نباید بیشتر از ۲۵ مگابایت باشد.");
      const isPdf=file.type==="application/pdf"||file.name.toLowerCase().endsWith(".pdf");
      if(!isPdf&&!file.type.startsWith("image/"))throw new Error("فقط فایل تصویر یا PDF پشتیبانی می‌شود.");
      worker=await createWorker(language,1,{
        langPath:"https://tessdata.projectnaptha.com/4.0.0",
        cacheMethod:"write",
        logger:(event)=>{if(event.status==="recognizing text")setProgress(Math.round((event.progress??0)*100));}
      });
      if(isPdf) {
        const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
        const pdf=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;
        if(pdf.numPages>MAX_PDF_PAGES){await pdf.destroy();throw new Error("این نسخه حداکثر ۳۰ صفحه PDF را در هر نوبت پردازش می‌کند.");}
        const pages:string[]=[];
        for(let i=1;i<=pdf.numPages;i++){
          setMessage("در حال استخراج متن صفحه "+fa(i)+" از "+fa(pdf.numPages));
          const page=await pdf.getPage(i);
          const viewport=page.getViewport({scale:1.5});
          const canvas=document.createElement("canvas");
          canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
          const context=canvas.getContext("2d");
          if(!context)throw new Error("مرورگر امکان پردازش تصویر را فراهم نکرد.");
          await page.render({canvasContext:context,viewport}).promise;
          const result=await worker.recognize(canvas);
          pages.push("صفحه "+fa(i)+"\n"+result.data.text.trim());
          page.cleanup();canvas.width=1;canvas.height=1;
          setProgress(Math.round(i/pdf.numPages*100));
        }
        await pdf.destroy();setText(pages.join("\n\n"));
      } else {
        const result=await worker.recognize(file);
        setText(result.data.text);
      }
      setMessage("استخراج متن انجام شد. مدل زبان برای استفاده بعدی در حافظه محلی مرورگر ذخیره می‌شود.");
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"استخراج متن ناموفق بود. اتصال اینترنت و فرمت فایل را بررسی کنید.");
      setMessage("");
    } finally {
      if(worker)await worker.terminate();
      setBusy(false);
    }
  }

  function downloadText(){
    const blob=new Blob([text],{type:"text/plain;charset=utf-8"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");
    a.href=url;a.download="tusan-ocr.txt";a.click();URL.revokeObjectURL(url);
  }

  return <main dir="rtl" className="mx-auto min-h-screen max-w-3xl px-4 pb-20 pt-6 sm:px-6">
    <header className="tool-workspace-hero mb-6 rounded-3xl bg-[#082337] p-5 text-white sm:p-7"><button type="button" onClick={()=>window.history.back()} className="tool-back-link">← بازگشت</button>
      <div className="flex items-center justify-between gap-3"><span className="text-2xl">🔎</span><span className="rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-bold text-emerald-200">آفلاین پس از دریافت اولیه</span></div>
      <h1 className="mt-4 text-2xl font-black">تبدیل عکس و PDF به متن (OCR)</h1>
      <p className="mt-2 text-sm leading-7 text-slate-300">استخراج متن فارسی و انگلیسی از تصویر و صفحات PDF؛ پردازش فایل روی دستگاه انجام می‌شود.</p>
    </header>
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
      <label className="mb-4 block text-sm font-bold">زبان تشخیص متن
        <select value={language} onChange={e=>setLanguage(e.target.value as "fas+eng"|"eng")} disabled={busy} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">
          <option value="fas+eng">فارسی و انگلیسی</option><option value="eng">فقط انگلیسی</option>
        </select>
      </label>
      <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-5 text-center">
        <Upload size={28} className="text-[var(--primary)]"/><strong className="mt-2">{file?file.name:"انتخاب تصویر یا فایل PDF"}</strong>
        <span className="mt-1 text-xs text-[var(--text-muted)]">JPG، PNG، WEBP و PDF · حداکثر ۲۵ مگابایت · PDF تا ۳۰ صفحه</span>
        <input type="file" accept="image/*,application/pdf,.pdf" className="hidden" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setText("");setError("");setMessage("");}}/>
      </label>
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={!file||busy} onClick={()=>void runOcr()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-50">{busy?<Loader2 size={18} className="animate-spin"/>:<FileText size={18}/>}استخراج متن</button>
        <button type="button" disabled={busy} onClick={()=>{setFile(null);setText("");setError("");setMessage("");setProgress(0);}} className="flex min-h-12 items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-sm font-bold"><Trash2 size={16}/>پاک‌سازی</button>
      </div>
      {busy&&<div className="mt-4"><div className="mb-2 flex justify-between text-xs"><span>پیشرفت پردازش</span><span>{fa(progress)}٪</span></div><div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{width:progress+"%"}}/></div></div>}
      {message&&<p aria-live="polite" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-7 text-emerald-900">{message}</p>}
      {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-800">{error}</p>}
      {text!==""&&<div className="mt-5"><label className="block text-sm font-bold">متن استخراج‌شده<textarea value={text} onChange={e=>setText(e.target.value)} rows={12} className="mt-2 w-full rounded-2xl border border-[var(--border)] bg-transparent p-4 leading-8 outline-none focus:border-[var(--primary)]"/></label><div className="mt-3 flex flex-wrap gap-2"><button onClick={()=>void navigator.clipboard.writeText(text)} className="flex min-h-11 items-center gap-2 rounded-xl bg-[var(--surface-muted)] px-4 text-sm font-bold"><Copy size={16}/>کپی متن</button><button onClick={downloadText} className="flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white"> <Download size={16}/>دریافت TXT</button></div></div>}
      <p className="mt-5 text-xs leading-6 text-[var(--text-muted)]">در اولین استفاده، فایل زبان OCR دریافت و در حافظه محلی مرورگر ذخیره می‌شود. پس از تکمیل دریافت، استفاده‌های بعدی می‌توانند بدون اینترنت انجام شوند. پاک‌کردن داده‌های سایت ممکن است نیاز به دریافت دوباره مدل ایجاد کند.</p>
    </section>
  </main>;
}

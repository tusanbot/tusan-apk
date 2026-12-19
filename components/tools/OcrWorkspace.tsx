"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createWorker } from "tesseract.js";
import { backgroundOperations } from "@/lib/background/operations";
import { consumeToolUsageBundle, createUsageOperationId, quotaErrorMessage } from "@/lib/subscription/usage";
import { saveOutputFile } from "@/lib/tool-history";
import { ArrowRight, FileText, Loader2, Upload, Copy, Download, Trash2, FileType2, Settings2, X, Camera  } from "lucide-react";

const fa=(n:number)=>new Intl.NumberFormat("fa-IR").format(n);
const MAX_FILE_SIZE=1024*1024*1024;
const MAX_WEB_FILE_SIZE=25*1024*1024;
const MAX_PDF_PAGES=30;
const MAX_RENDER_PIXELS=16_000_000;
const SUPPORTED_IMAGE_TYPES=["image/jpeg","image/png","image/webp"];

function isPdfFile(file:File){
  return file.type==="application/pdf"||file.name.toLowerCase().endsWith(".pdf");
}

function isSupportedImage(file:File){
  const extension=file.name.toLowerCase().split(".").pop();
  return SUPPORTED_IMAGE_TYPES.includes(file.type)||(["jpg","jpeg","png","webp"].includes(extension??"")&&!file.type);
}

function downloadBlob(blob:Blob,name:string){
  void saveOutputFile({toolId:"image-pdf-to-text",toolTitle:"عکس و PDF به متن",fileName:name,blob}).catch(()=>undefined);
}

export default function OcrWorkspace() {
  const [file,setFile]=useState<File|null>(null);
  const [previewUrl,setPreviewUrl]=useState("");
  useEffect(()=>{if(file&&isSupportedImage(file)){const url=URL.createObjectURL(file);setPreviewUrl(url);return()=>URL.revokeObjectURL(url);}setPreviewUrl("");},[file]);
  const [language,setLanguage]=useState<"fas+eng"|"eng">("fas+eng");
  const [text,setText]=useState("");
  const [progress,setProgress]=useState(0);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [quotaBlocked,setQuotaBlocked]=useState(false);
  const [quotaRetry,setQuotaRetry]=useState(0);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [savedLanguage,setSavedLanguage]=useState<"fas+eng"|"eng">("fas+eng");
  const activeOperationId=useRef("");
  const cameraInputRef=useRef<HTMLInputElement>(null);
  const foregroundQuotaOperation=useRef({signature:"",id:""});
  const OCR_OPERATION_KEY="tusan-active-ocr-operation";

  useEffect(()=>{
    if(!backgroundOperations.isAvailable())return;
    let active=true;
    let timer:ReturnType<typeof setInterval>|undefined;
    let loadedOutputPath="";
    activeOperationId.current=localStorage.getItem(OCR_OPERATION_KEY)??"";
    let refreshInFlight=false;
    const refresh=async()=>{
      if(refreshInFlight)return;
      refreshInFlight=true;
      try{
        const {items}=await backgroundOperations.list();
        if(!active)return;
        const operation=activeOperationId.current
          ?items.find(item=>item.id===activeOperationId.current&&item.operationType==="استخراج متن OCR")
          :undefined;
        if(!operation)return;
        if(operation.state==="RUNNING"||operation.state==="ENQUEUED"||operation.state==="BLOCKED"){
          setBusy(true);
          setProgress(operation.progress??0);
          setMessage(operation.state==="BLOCKED"?"عملیات OCR منتظر فراهم‌شدن شرایط اجراست.":"استخراج متن در پس‌زمینه ادامه دارد؛ می‌توانید از این صفحه خارج شوید.");
          return;
        }
        setBusy(false);
        if(operation.state==="SUCCEEDED"&&operation.outputPath&&loadedOutputPath!==operation.outputPath){
          const extracted=await backgroundOperations.readTextOutput(operation.outputPath);
          const usageKey="tusan-ocr-quota:"+operation.id;
          const quotaStateKey="tusan-quota-state:"+operation.id;
          const savedQuotaState=localStorage.getItem(quotaStateKey);
          if(savedQuotaState==="denied"||savedQuotaState==="error"){
            setQuotaBlocked(true);
            setError(savedQuotaState==="denied"
              ?"سهمیه OCR کافی نیست؛ برای ادامه سهمیه را ارتقا دهید یا پس از بازنشانی دوباره تلاش کنید."
              :"بررسی سهمیه OCR ناموفق بود؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.");
            setMessage("");
            return;
          }
          if(!["consumed","1"].includes(localStorage.getItem(usageKey)??"")){
            let quota;
            try{
              quota=await consumeToolUsageBundle("image-pdf-to-text",[
                {metricCode:"files",units:1},
                {metricCode:"pages",units:Math.max(1,operation.processedPages??1)},
              ], operation.id);
            }catch{
              localStorage.setItem(quotaStateKey,"error");
              setQuotaBlocked(true);
              setError("بررسی سهمیه OCR ناموفق بود؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.");
              setMessage("");
              return;
            }
            if(!quota.allowed){
              localStorage.setItem(quotaStateKey,"denied");
              setQuotaBlocked(true);
              setError(quotaErrorMessage(quota,"استخراج متن OCR"));
              setMessage("");
              return;
            }
            localStorage.setItem(usageKey,"consumed");
            localStorage.removeItem(quotaStateKey);
          }
          setQuotaBlocked(false);
          if(!active)return;
          await saveOutputFile({toolId:"image-pdf-to-text",toolTitle:"عکس و PDF به متن",fileName:operation.outputName||"tusan-ocr.txt",blob:new Blob([extracted],{type:"text/plain;charset=utf-8"}),openAfterSave:false});
          await backgroundOperations.dismiss(operation.id).catch(()=>undefined);
          if(localStorage.getItem(OCR_OPERATION_KEY)===operation.id)localStorage.removeItem(OCR_OPERATION_KEY);
          activeOperationId.current="";
          loadedOutputPath=operation.outputPath;
          setText(extracted);
          setProgress(100);
          setMessage("استخراج متن در پس‌زمینه کامل شد. نتیجه از حافظه خصوصی برنامه بازیابی شد.");
          setError("");
        }else if(operation.state==="FAILED"){
          setError(operation.error||"استخراج متن OCR ناموفق بود.");
          setMessage("");
        }else if(operation.state==="CANCELLED"){
          setMessage("عملیات OCR لغو شده است.");
        }
      }catch{/* وضعیت عملیات در نوبت بعدی دوباره بررسی می‌شود. */}
      finally{refreshInFlight=false;}
    };
    void refresh();
    timer=setInterval(()=>void refresh(),2500);
    return()=>{active=false;if(timer)clearInterval(timer);};
  },[quotaRetry]);

  function openSettings(){setSavedLanguage(language);setSettingsOpen(true)}
  function closeSettings(commit:boolean){if(!commit)setLanguage(savedLanguage);setSettingsOpen(false)}
  useEffect(()=>{if(!settingsOpen)return;const old=document.body.style.overflow;document.body.style.overflow="hidden";const key=(e:KeyboardEvent)=>{if(e.key==="Escape")closeSettings(false)};window.addEventListener("keydown",key);return()=>{document.body.style.overflow=old;window.removeEventListener("keydown",key)}},[settingsOpen,savedLanguage]);

  async function runOcr() {
    if(!file||busy)return;
    const isPdf=isPdfFile(file);
    const native=backgroundOperations.isAvailable();
    if(file.size>(native?MAX_FILE_SIZE:MAX_WEB_FILE_SIZE)){
      setError(native?"حجم فایل نباید بیشتر از یک گیگابایت باشد.":"در نسخه وب حجم فایل نباید بیشتر از ۲۵ مگابایت باشد.");return;
    }
    if(!isPdf&&!isSupportedImage(file)){setError("فقط تصویرهای JPG، PNG، WEBP و فایل PDF پشتیبانی می‌شوند.");return;}
    setBusy(true);setProgress(0);setText("");setError("");setQuotaBlocked(false);setMessage("خروجی در حال تولید است؛ لطفاً تا پایان پردازش منتظر بمانید…");
    if(native){
      setMessage("خروجی در حال تولید است؛ فایل برای پردازش امن آماده می‌شود…");
      try{
        const staged=await backgroundOperations.stageFile(file);
        const outputName="tusan-ocr-"+Date.now()+".txt";
        const operation=await backgroundOperations.enqueueOcr(staged.sourcePath,outputName,language);
        activeOperationId.current=operation.id;
        localStorage.setItem(OCR_OPERATION_KEY,operation.id);
        setMessage("عملیات OCR ثبت شد و مستقل از این صفحه در پس‌زمینه ادامه پیدا می‌کند. در اولین اجرا مدل زبان با اتصال اینترنت دریافت و با SHA-512 اعتبارسنجی می‌شود.");
      }catch(cause){
        setBusy(false);
        setError(cause instanceof Error?cause.message:"ثبت عملیات OCR ناموفق بود.");
        setMessage("");
      }
      return;
    }

    setMessage("خروجی در حال تولید است؛ موتور OCR و مدل زبان در حال آماده‌سازی هستند. دریافت اولیه ممکن است کمی زمان ببرد…");
    let extractedText = "";
    let processedPages = 1;
    let worker: Awaited<ReturnType<typeof createWorker>>|undefined;
    let pdf: Awaited<ReturnType<typeof import("pdfjs-dist/legacy/build/pdf.mjs").getDocument>["promise"]> | undefined = undefined;
    try {
      worker=await createWorker(language,1,{
        langPath:"https://tessdata.projectnaptha.com/4.0.0",
        cachePath:"tusan-ocr-v6-4.0.0",
        cacheMethod:"write",
        logger:(event)=>{
          if(event.status==="loading language traineddata")setMessage("در حال دریافت یا بارگذاری مدل زبان...");
          else if(event.status==="initializing api")setMessage("در حال راه‌اندازی موتور تشخیص متن...");
          else if(event.status==="recognizing text"){
            setMessage("در حال تشخیص متن...");
            setProgress(Math.round((event.progress??0)*100));
          }
        }
      });
      if(isPdf){
        const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
        pdf=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;
        if(pdf.numPages>MAX_PDF_PAGES)throw new Error("این نسخه حداکثر ۳۰ صفحه PDF را در هر نوبت پردازش می‌کند.");
        processedPages=pdf.numPages;
        const pages:string[]=[];
        for(let i=1;i<=pdf.numPages;i++){
          setMessage("در حال استخراج متن صفحه "+fa(i)+" از "+fa(pdf.numPages));
          const page=await pdf.getPage(i);
          const baseViewport=page.getViewport({scale:1.5});
          const pixelCount=baseViewport.width*baseViewport.height;
          const scale=pixelCount>MAX_RENDER_PIXELS?1.5*Math.sqrt(MAX_RENDER_PIXELS/pixelCount):1.5;
          const viewport=page.getViewport({scale});
          const canvas=document.createElement("canvas");
          canvas.width=Math.max(1,Math.ceil(viewport.width));
          canvas.height=Math.max(1,Math.ceil(viewport.height));
          try{
            const context=canvas.getContext("2d");
            if(!context)throw new Error("مرورگر امکان پردازش تصویر را فراهم نکرد.");
            await page.render({canvasContext:context,viewport}).promise;
            const result=await worker.recognize(canvas);
            pages.push("صفحه "+fa(i)+"\n"+result.data.text.trim());
          }finally{
            page.cleanup();
            canvas.width=1;
            canvas.height=1;
          }
          setProgress(Math.round(i/pdf.numPages*100));
        }
        extractedText=pages.join("\n\n");
      }else{
        const result=await worker.recognize(file);
        extractedText=result.data.text;
        setProgress(100);
      }
      const signature=JSON.stringify({file:[file.name,file.size,file.lastModified],language,pages:processedPages});
      if(foregroundQuotaOperation.current.signature!==signature)foregroundQuotaOperation.current={signature,id:createUsageOperationId()};
      const quota=await consumeToolUsageBundle("image-pdf-to-text",[
        {metricCode:"files",units:1},
        {metricCode:"pages",units:processedPages},
      ],foregroundQuotaOperation.current.id);
      if(!quota.allowed){
        setError(quotaErrorMessage(quota,"استخراج متن OCR"));
        setMessage("");
        return;
      }
      foregroundQuotaOperation.current={signature:"",id:""};
      setText(extractedText);
      setMessage("استخراج متن انجام شد. فایل همراه برنامه پردازش شد و مدل زبان در حافظه محلی مرورگر ذخیره می‌شود.");
    }catch(cause){
      setError(cause instanceof Error?cause.message:"استخراج متن ناموفق بود. اتصال اینترنت، فضای ذخیره‌سازی و فرمت فایل را بررسی کنید.");
      setMessage("");
    }finally{
      if(pdf){try{await pdf.destroy();}catch{/* منابع PDF قبلاً آزاد شده‌اند. */}}
      if(worker){try{await worker.terminate();}catch{/* Worker ممکن است قبلاً بسته شده باشد. */}}
      setBusy(false);
    }
  }

  async function copyText(){
    try{
      if(!navigator.clipboard?.writeText)throw new Error("دسترسی کپی در این مرورگر فعال نیست.");
      await navigator.clipboard.writeText(text);
      setMessage("متن در کلیپ‌بورد کپی شد.");
      setError("");
    }catch(cause){
      setError(cause instanceof Error?cause.message:"کپی متن انجام نشد؛ متن را انتخاب و دستی کپی کنید.");
    }
  }

  function downloadText(){
    downloadBlob(new Blob([text],{type:"text/plain;charset=utf-8"}),"tusan-ocr.txt");
  }

  async function downloadWord(){
    setMessage("خروجی Word در حال تولید است…");setError("");
    try{
      const {Document,Packer,Paragraph,AlignmentType}=await import("docx");
      const paragraphs=text.replace(/\r/g,"").split("\n").map(line=>new Paragraph({
        text:line||" ",
        alignment:AlignmentType.RIGHT
      }));
      const document=new Document({sections:[{children:paragraphs}]});
      const blob=await Packer.toBlob(document);
      downloadBlob(blob,"tusan-ocr.docx");
      setMessage("فایل Word آماده شد.");
      setError("");
    }catch(cause){
      setError(cause instanceof Error?cause.message:"ساخت فایل Word انجام نشد.");
    }
  }

  return <main dir="rtl" className="mx-auto min-h-screen max-w-3xl px-4 pb-20 pt-6 sm:px-6">
    <header className="tool-workspace-hero mb-6 rounded-3xl bg-[#082337] p-4 text-white sm:p-6">
      <div className="flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><Link href="/tools" aria-label="بازگشت به ابزارها" className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white"><ArrowRight size={18}/></Link><span className="rounded-2xl bg-white/10 p-3"><FileText size={25}/></span><h1 className="min-w-0 text-xl font-black">تبدیل عکس و PDF به متن (OCR)</h1></div><span className="rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-bold text-emerald-200">پردازش محلی · بدون ارسال فایل</span></div>
      <p className="mt-3 text-sm leading-7 text-slate-300">استخراج متن فارسی و انگلیسی از تصویر و صفحات PDF؛ پردازش فایل روی دستگاه انجام می‌شود.</p>
    </header>
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
      <button type="button" onClick={openSettings} disabled={busy} className="mb-4 flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-sm font-bold"><Settings2 size={16}/>زبان تشخیص: {language==="fas+eng"?"فارسی و انگلیسی":"فقط انگلیسی"}</button>
      {settingsOpen&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeSettings(false)}}><section className="workspace-modal-panel" role="dialog" aria-modal="true" aria-label="تنظیمات OCR"><header><strong>تنظیمات تشخیص متن</strong><button type="button" aria-label="بستن" onClick={()=>closeSettings(false)}><X size={19}/></button></header><div className="workspace-modal-content"><label className="block text-sm font-bold">زبان تشخیص متن<select value={language} onChange={e=>setLanguage(e.target.value as "fas+eng"|"eng")} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option value="fas+eng">فارسی و انگلیسی</option><option value="eng">فقط انگلیسی</option></select></label><p className="mt-3 text-xs leading-6 text-[var(--text-muted)]">مدل زبان انتخابی در اولین استفاده دریافت و در حافظه محلی ذخیره می‌شود.</p></div><footer><button type="button" className="workspace-modal-cancel" onClick={()=>closeSettings(false)}>لغو</button><button type="button" className="workspace-modal-confirm" onClick={()=>closeSettings(true)}>تأیید</button></footer></section></div>}
      <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-5 text-center">
        <Upload size={28} className="text-[var(--primary)]"/><strong className="mt-2 max-w-full break-all">{file?file.name:"انتخاب تصویر یا فایل PDF"}</strong>
        <span className="mt-1 text-xs text-[var(--text-muted)]">JPG، PNG، WEBP و PDF · حداکثر یک گیگابایت در اندروید · PDF تا ۳۰ صفحه</span>
        <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.pdf" className="hidden" disabled={busy} onChange={e=>{const selected=e.target.files?.[0]??null;setFile(selected);setText("");setError("");setMessage("");setProgress(0);e.currentTarget.value="";}}/>
      </label>
      <div className="mt-2"><button type="button" disabled={busy} onClick={()=>cameraInputRef.current?.click()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--primary)] px-4 text-sm font-bold text-[var(--primary)]"><Camera size={17}/>عکس‌برداری با دوربین</button><input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} onChange={e=>{const selected=e.target.files?.[0]??null;if(selected){setFile(selected);setText("");setError("");setMessage("تصویر دوربین آماده پردازش است.");setProgress(0);}e.currentTarget.value="";}}/></div>
      {file&&<div className="ocr-source-card mt-4 flex items-center gap-3 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
        {previewUrl?<img src={previewUrl} alt="پیش‌نمایش فایل ورودی OCR" className="h-20 w-20 shrink-0 rounded-xl bg-white object-contain"/>:<div className="grid h-20 w-20 shrink-0 place-items-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]"><FileText size={30}/><span className="text-[10px] font-black">PDF</span></div>}
        <div className="min-w-0 flex-1"><strong className="block truncate text-sm">{file.name}</strong><p className="mt-1 text-xs text-[var(--text-muted)]">{isPdfFile(file)?"سند چندصفحه‌ای PDF":"تصویر ورودی"} · {fa(Math.max(1,Math.round(file.size/1024)))} کیلوبایت</p><p className="mt-1 text-[11px] font-bold text-[var(--success)]">فایل روی همین دستگاه پردازش می‌شود</p></div>
        {!busy&&<button type="button" onClick={()=>{setFile(null);setText("");setError("");setMessage("");setProgress(0);}} aria-label="حذف فایل ورودی" className="rounded-xl p-2 text-[var(--danger)] hover:bg-[var(--danger)]/10"><Trash2 size={17}/></button>}
      </div>}
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={!file||busy} onClick={()=>void runOcr()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-50">{busy?<Loader2 size={18} className="animate-spin"/>:<FileText size={18}/>}استخراج متن</button>
        <button type="button" disabled={busy} onClick={()=>{setFile(null);setText("");setError("");setMessage("");setProgress(0);}} className="flex min-h-12 items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-sm font-bold"><Trash2 size={16}/>پاک‌سازی</button>
      </div>
      {busy&&<div className="mt-4"><div className="mb-2 flex justify-between text-xs"><span>پیشرفت پردازش</span><span>{fa(progress)}٪</span></div><div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{width:progress+"%"}}/></div></div>}
      {message&&<p aria-live="polite" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-7 text-emerald-900">{message}</p>}
      {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-800">{error}</p>}
      {quotaBlocked&&activeOperationId.current&&<button type="button" onClick={()=>{localStorage.removeItem("tusan-quota-state:"+activeOperationId.current);setQuotaBlocked(false);setError("");setQuotaRetry(value=>value+1)}} className="mt-2 min-h-10 rounded-xl border border-[var(--border)] px-4 text-sm font-bold">بررسی دوباره سهمیه</button>}
      {text!==""&&<div className="ocr-result-panel mt-6 overflow-hidden rounded-2xl border border-[var(--border)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-muted)] p-3"><div><strong className="text-sm font-black">متن استخراج‌شده</strong><p className="mt-1 text-[11px] text-[var(--text-muted)]">{fa(text.length)} نویسه · {fa(text.trim()?text.trim().split(/\s+/).length:0)} واژه</p></div><span className="rounded-full bg-[var(--success)]/10 px-3 py-1 text-[11px] font-bold text-[var(--success)]">قابل ویرایش</span></div>
        <div className="p-3 sm:p-4"><textarea dir="auto" value={text} onChange={e=>setText(e.target.value)} rows={14} className="ocr-result-text w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 leading-8 outline-none focus:border-[var(--primary)]"/></div>
        <div className="flex flex-wrap gap-2 border-t border-[var(--border)] bg-[var(--surface-muted)] p-3"><button type="button" onClick={()=>void copyText()} className="flex min-h-11 items-center gap-2 rounded-xl bg-[var(--surface)] px-4 text-sm font-bold"><Copy size={16}/>کپی متن</button><button type="button" onClick={downloadText} className="flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white"><Download size={16}/>دریافت TXT</button><button type="button" onClick={()=>void downloadWord()} className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-bold"><FileType2 size={16}/>دریافت Word</button></div>
      </div>}
      <p className="mt-5 text-xs leading-6 text-[var(--text-muted)]">در اندروید، OCR با موتور بومی Tesseract و WorkManager اجرا می‌شود؛ عملیات پس از خروج از این صفحه ادامه پیدا می‌کند. مدل‌های فارسی و انگلیسی در اولین اجرا دریافت و با SHA-512 بررسی می‌شوند و سپس در حافظه خصوصی برنامه می‌مانند. فایل ورودی و متن استخراج‌شده روی دستگاه پردازش و ذخیره می‌شوند و به سرور ارسال نمی‌شوند. نسخه وب همچنان از موتور OCR مرورگر استفاده می‌کند.</p>
    </section>
  </main>;
}

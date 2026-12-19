"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { saveOutputFile } from "@/lib/tool-history";
import { Capacitor } from "@capacitor/core";
import { backgroundOperations } from "@/lib/background/operations";
import { ArrowRight, Download, FileText, Loader2, Upload  } from "lucide-react";
import { jsPDF } from "jspdf";
import { consumeToolUsageBundle, createUsageOperationId, quotaErrorMessage } from "@/lib/subscription/usage";

const fa=(n:number)=>new Intl.NumberFormat("fa-IR").format(n);
const MAX_FILE_SIZE=25*1024*1024;
const MAX_PAGES=100;

export default function WordToPdfWorkspace(){
 const inputRef=useRef<HTMLInputElement>(null);
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState(0);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const quotaOperation=useRef({signature:"",id:""});

 async function convert(){
  if(!file||busy)return;
  setBusy(true);setProgress(0);setError("");setMessage("در حال آماده‌سازی سند Word...");
  const host=document.createElement("div");
  host.dir="auto";
  host.style.cssText="position:fixed;left:-12000px;top:0;width:max-content;max-width:none;background:#fff;color:#111;z-index:-1;overflow:visible;font-family:'Noto Sans Arabic',Vazirmatn,sans-serif;";
  document.body.appendChild(host);
  try{
   if(Capacitor.isNativePlatform()&&Capacitor.getPlatform()==="android"){
    if(!file.name.toLowerCase().endsWith(".docx"))throw new Error("این نسخه فقط از فایل DOCX پشتیبانی می‌کند.");
    const staged=await backgroundOperations.stageFile(file);
    try{
     const base=file.name.replace(/\.docx$/i,"").trim()||"document";
     await backgroundOperations.enqueueWordToPdf({sourcePath:staged.sourcePath,outputName:base+"-"+Date.now()+".pdf"});
    }catch(cause){
     await backgroundOperations.deleteStagedFile(staged.sourcePath).catch(()=>undefined);
     throw cause;
    }
    setProgress(0);
    setMessage("تبدیل Word به PDF در صف عملیات پس‌زمینه ثبت شد. می‌توانید از این صفحه خارج شوید؛ پس از تکمیل، فایل PDF در پنل عملیات پس‌زمینه قابل دریافت است.");
    return;
   }
   if(file.size>MAX_FILE_SIZE)throw new Error("حجم فایل بیشتر از ۲۵ مگابایت است.");
   if(!file.name.toLowerCase().endsWith(".docx"))throw new Error("این نسخه فقط از فایل DOCX پشتیبانی می‌کند. فایل DOC قدیمی را ابتدا در Word با فرمت DOCX ذخیره کنید.");
   const [{renderAsync},html2canvas]=await Promise.all([import("docx-preview"),import("html2canvas").then(m=>m.default)]);
   setMessage("در حال بازسازی صفحات و قالب‌بندی سند...");
   await renderAsync(await file.arrayBuffer(),host,host,{
    className:"docx",
    inWrapper:true,
    breakPages:true,
    ignoreLastRenderedPageBreak:false,
    renderHeaders:true,
    renderFooters:true,
    renderFootnotes:true,
    renderEndnotes:true,
    renderComments:false,
    renderChanges:false,
    renderAltChunks:false,
    useBase64URL:true
   });
   host.querySelectorAll<HTMLElement>("*").forEach(element=>element.style.setProperty("font-family",'"Noto Sans Arabic",Vazirmatn,sans-serif',"important"));
   await document.fonts.ready;
   const pages=Array.from(host.querySelectorAll<HTMLElement>(".docx"));
   if(!pages.length)throw new Error("صفحه‌ای از سند Word قابل بازسازی نیست؛ از معتبر بودن فایل DOCX مطمئن شوید.");
   if(pages.length>MAX_PAGES)throw new Error("این نسخه حداکثر ۱۰۰ صفحه را در هر نوبت تبدیل می‌کند.");
   let output:jsPDF|null=null;
   const margin=24;
   for(let index=0;index<pages.length;index++){
    const page=pages[index];
    setMessage("در حال تبدیل صفحه "+fa(index+1)+" از "+fa(pages.length));
    setProgress(Math.round(index/pages.length*100));
    const canvas=await html2canvas(page,{
     backgroundColor:"#ffffff",
     scale:2,
     useCORS:false,
     allowTaint:false,
     logging:false,
     windowWidth:Math.max(page.scrollWidth,page.offsetWidth),
     windowHeight:Math.max(page.scrollHeight,page.offsetHeight)
    });
    if(canvas.width<2||canvas.height<2)throw new Error("ساخت تصویر صفحه "+fa(index+1)+" ناموفق بود.");
    const landscape=canvas.width>canvas.height;
    const pageWidth=landscape?842:595.28;
    const pageHeight=landscape?595.28:842;
    if(!output)output=new jsPDF({orientation:landscape?"landscape":"portrait",unit:"pt",format:"a4",compress:true});else output.addPage("a4",landscape?"landscape":"portrait");
    const availableWidth=pageWidth-margin*2;
    const availableHeight=pageHeight-margin*2;
    const scale=Math.min(availableWidth/canvas.width,availableHeight/canvas.height);
    const width=canvas.width*scale,height=canvas.height*scale;
    const x=(pageWidth-width)/2,y=(pageHeight-height)/2;
    output.addImage(canvas.toDataURL("image/jpeg",0.94),"JPEG",x,y,width,height,undefined,"FAST");
    canvas.width=1;canvas.height=1;
   }
   setProgress(100);
   if(!output)throw new Error("هیچ صفحه‌ای برای ساخت PDF وجود ندارد.");
   const base=file.name.replace(/\.docx$/i,"").trim()||"document";
   const blob=output.output("blob");
   const signature=JSON.stringify({file:[file.name,file.size,file.lastModified],pages:pages.length});
   if(quotaOperation.current.signature!==signature)quotaOperation.current={signature,id:createUsageOperationId()};
   const quota=await consumeToolUsageBundle("word-to-pdf",[{metricCode:"files",units:1}],quotaOperation.current.id);
   if(!quota.allowed){quotaOperation.current={signature:"",id:""};throw new Error(quotaErrorMessage(quota,"تبدیل Word به PDF"));}
   const saved=await saveOutputFile({toolId:"word-to-pdf",toolTitle:"تبدیل Word به PDF",fileName:base+".pdf",blob});
   quotaOperation.current={signature:"",id:""};
   setMessage(saved.message+" مسیر ذخیره‌سازی: "+saved.location+" تبدیل "+fa(pages.length)+" صفحه انجام شد. چیدمان و تصاویر تا حد پشتیبانی مرورگر بازسازی شده‌اند؛ خروجی تصویری است و متن PDF قابل انتخاب یا جست‌وجو نیست.");
  }catch(cause){
   setError(cause instanceof Error?cause.message:"تبدیل فایل Word ناموفق بود.");
   setMessage("");
  }finally{
   host.remove();
   setBusy(false);
  }
 }

 return <main dir="rtl" className="mx-auto min-h-screen max-w-3xl px-4 py-8">
  <header className="mb-6 rounded-3xl bg-[#082337] p-4 text-white sm:p-6"><div className="flex items-center gap-3"><Link href="/tools" aria-label="بازگشت به ابزارها" className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10"><ArrowRight size={18}/></Link><span className="text-2xl">📄</span><h1 className="text-xl font-black">تبدیل Word به PDF</h1></div><p className="mt-2 text-sm leading-7 text-slate-300">بازسازی سند DOCX و ساخت PDF به‌صورت محلی؛ در Android پردازش در پس‌زمینه ادامه پیدا می‌کند.</p></header>
  <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
   <button type="button" disabled={busy} onClick={()=>inputRef.current?.click()} className="flex min-h-36 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-5 text-center disabled:opacity-50"><Upload size={28}/><strong className="mt-2 break-all">{file?file.name:"انتخاب فایل Word"}</strong><span className="mt-1 text-xs text-[var(--text-muted)]">DOCX · Android تا ۱۰۰ مگابایت · وب تا ۲۵ مگابایت</span></button>
   <input ref={inputRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" disabled={busy} onChange={e=>{const selected=e.target.files?.[0]??null;setFile(selected);setMessage("");setError("");e.target.value="";}}/>
   <button type="button" disabled={!file||busy} onClick={()=>void convert()} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-50">{busy?<Loader2 size={18} className="animate-spin"/>:<Download size={18}/>}{Capacitor.isNativePlatform()&&Capacitor.getPlatform()==="android"?"شروع تبدیل در پس‌زمینه":"تبدیل و دریافت PDF"}</button>
   {busy&&<div className="mt-4"><div className="mb-2 flex justify-between text-xs"><span>{message}</span><span>{fa(progress)}٪</span></div><div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{width:progress+"%"}}/></div></div>}
   {message&&!busy&&<p aria-live="polite" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-7 text-emerald-900">{message}</p>}
   {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-800">{error}</p>}
   <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs leading-6">برای استفاده از سهمیه رایگان، ورود به حساب کاربری لازم است؛ سهمیه رایگان محدود است و توسن پلاس سهمیه نامحدود محصولی ارائه می‌کند. پردازش فایل کاملاً محلی انجام می‌شود.</div><div className="mt-5 space-y-2 text-xs leading-6 text-[var(--text-muted)]"><p>• پردازش فایل کاملاً محلی است؛ هیچ سندی بارگذاری نمی‌شود.</p><p>• نسخه فعلی DOCX را پشتیبانی می‌کند؛ فایل DOC قدیمی پشتیبانی نمی‌شود.</p><p>• برای حفظ ظاهر صفحه، هر صفحه به تصویر در PDF تبدیل می‌شود؛ متن خروجی قابل انتخاب و جست‌وجو نیست.</p><p>• فونت‌های نصب‌نشده، نمودارها، SmartArt و بعضی اجزای پیچیده ممکن است دقیقاً مانند Word نمایش داده نشوند. برای نتیجه بهتر، فونت‌های سند باید روی دستگاه موجود باشند.</p><p>• حداکثر ۱۰۰ صفحه و ۲۵ مگابایت در هر تبدیل.</p><p>• در Android تبدیل پس‌زمینه با بازسازی بومی متن و تصاویر انجام می‌شود؛ جدول‌ها و چیدمان‌های پیچیده، سرصفحه‌ها و اجزای گرافیکی ممکن است ساده‌سازی شوند.</p></div>
  </section>
 </main>;
}

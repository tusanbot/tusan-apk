"use client";

import { useState } from "react";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { Download, FileText, Loader2, Upload } from "lucide-react";

const fa=(n:number)=>new Intl.NumberFormat("fa-IR").format(n);

export default function PdfToWordWorkspace(){
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState(0);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const [includePageBreaks,setIncludePageBreaks]=useState(true);

 async function convert(){
  if(!file)return;
  setBusy(true);setError("");setMessage("در حال خواندن صفحات PDF...");setProgress(0);
  try{
   const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
   pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();
   const pdf=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise;
   const paragraphs:Paragraph[]=[];
   for(let pageNumber=1;pageNumber<=pdf.numPages;pageNumber++){
    setMessage("استخراج متن صفحه "+fa(pageNumber)+" از "+fa(pdf.numPages));
    const page=await pdf.getPage(pageNumber);
    const content=await page.getTextContent();
    const lines:string[]=[];
    let current="";let lastY:number|undefined;
    for(const item of content.items){
     if(!("str" in item))continue;
     const y=item.transform?.[5];
     if(lastY!==undefined&&typeof y==="number"&&Math.abs(y-lastY)>3&&current.trim()){lines.push(current.trim());current="";}
     current+=item.str;
     if(typeof y==="number")lastY=y;
    }
    if(current.trim())lines.push(current.trim());
    if(pageNumber>1&&includePageBreaks)paragraphs.push(new Paragraph({pageBreakBefore:true,children:[new TextRun("")]}));
    paragraphs.push(new Paragraph({heading:HeadingLevel.HEADING_2,bidirectional:true,children:[new TextRun({text:"صفحه "+fa(pageNumber),bold:true})]}));
    for(const line of lines){
      paragraphs.push(new Paragraph({bidirectional:true,alignment:"right",spacing:{after:100},children:[new TextRun({text:line})]}));
    }
    if(!lines.length)paragraphs.push(new Paragraph({bidirectional:true,alignment:"right",children:[new TextRun({text:"متن قابل استخراجی در این صفحه پیدا نشد."})]}));
    page.cleanup();setProgress(Math.round(pageNumber/pdf.numPages*100));
   }
   await pdf.destroy();
   const doc=new Document({sections:[{properties:{},children:paragraphs}]});
   const blob=await Packer.toBlob(doc);
   const url=URL.createObjectURL(blob);const a=document.createElement("a");
   a.href=url;a.download=file.name.replace(/\.pdf$/i,"")+".docx";a.click();URL.revokeObjectURL(url);
   setMessage("فایل Word ساخته شد. متن استخراج‌شده قابل ویرایش است؛ چیدمان، جدول‌ها و تصاویر PDF الزاماً مانند فایل اصلی منتقل نمی‌شوند.");
  }catch(cause){setError(cause instanceof Error?cause.message:"تبدیل PDF ناموفق بود.");setMessage("");}
  finally{setBusy(false);}
 }
 return <main dir="rtl" className="mx-auto min-h-screen max-w-3xl px-4 py-8">
  <header className="mb-6 rounded-3xl bg-[#082337] p-6 text-white"><span className="text-2xl">📄</span><h1 className="mt-3 text-2xl font-black">تبدیل PDF به Word</h1><p className="mt-2 text-sm leading-7 text-slate-300">استخراج متن PDF و ساخت سند DOCX قابل ویرایش؛ پردازش کاملاً محلی و بدون ارسال فایل.</p></header>
  <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
   <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-5 text-center"><Upload size={28}/><strong className="mt-2">{file?file.name:"انتخاب فایل PDF"}</strong><span className="mt-1 text-xs text-[var(--text-muted)]">فقط PDF متنی؛ برای PDF اسکن‌شده ابتدا از ابزار OCR استفاده کنید</span><input type="file" accept="application/pdf,.pdf" className="hidden" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]??null);setMessage("");setError("");}}/></label>
   <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={includePageBreaks} onChange={e=>setIncludePageBreaks(e.target.checked)} disabled={busy}/>شروع هر صفحه PDF در صفحه جدید Word</label>
   <button type="button" disabled={!file||busy} onClick={()=>void convert()} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-50">{busy?<Loader2 size={18} className="animate-spin"/>:<FileText size={18}/>}تبدیل و دریافت فایل Word</button>
   {busy&&<div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><div className="h-full rounded-full bg-[var(--primary)] transition-all" style={{width:progress+"%"}}/></div>}
   {message&&<p aria-live="polite" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-7 text-emerald-900">{message}</p>}
   {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-800">{error}</p>}
   <p className="mt-5 text-xs leading-6 text-[var(--text-muted)]">این نسخه متن قابل استخراج را به DOCX تبدیل می‌کند. بازسازی دقیق قالب‌بندی، تصاویر، جداول و ستون‌ها در حال توسعه است. فایل‌های اسکن‌شده نیازمند OCR هستند.</p>
  </section>
 </main>;
}

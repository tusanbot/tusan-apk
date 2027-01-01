"use client";

import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PDFDocument, PDFName } from "pdf-lib";
import { jsPDF } from "jspdf";
import { checkToolFeatureAccess, consumeToolUsageBundle, createUsageOperationId, quotaErrorMessage } from "@/lib/subscription/usage";
import { detectPaperQuad, enhanceScannedCanvas, warpPaperToA4, type ScanPreset, type PaperQuad } from "@/lib/pdf-scan-enhancer";
import { saveOutputFile } from "@/lib/tool-history";
import { Camera, Download, FileText, Image as ImageIcon, Loader2, RotateCcw, ShieldCheck, Trash2, Upload, ChevronRight, ChevronLeft, Crop, SlidersHorizontal, ScanText, Check, X, WandSparkles, Sun, Contrast, Type, Palette, Moon } from "lucide-react";
import { createWorker } from "tesseract.js";
import { backgroundOperations } from "@/lib/background/operations";

type Mode = "manager" | "merge" | "split" | "compress" | "image-to-pdf" | "pdf-to-image" | "highlight" | "remove-watermark";
type Entry = { file: File; id: string };
type UsageOperationState = Record<string, { signature: string; id: string }>;
function stableUsageOperationId(state: UsageOperationState, key: string, signature: string) {
 const current = state[key];
 if (!current || current.signature !== signature) state[key] = { signature, id: createUsageOperationId() };
 return state[key].id;
}
const fa=(n:number)=>new Intl.NumberFormat("fa-IR").format(n);
const size=(n:number)=>n<1024?(n+" بایت"):n<1048576?((n/1024).toFixed(1)+" کیلوبایت"):((n/1048576).toFixed(2)+" مگابایت");
const getMode=(path:string):Mode=>path.endsWith("/merge-pdf")?"merge":path.endsWith("/split-pdf")?"split":path.endsWith("/compress-pdf")?"compress":path.endsWith("/image-to-pdf")?"image-to-pdf":path.endsWith("/pdf-to-image")?"pdf-to-image":path.endsWith("/highlight-pdf")?"highlight":path.endsWith("/remove-watermark")?"remove-watermark":"manager";
async function loadPdfJs(){const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");pdfjs.GlobalWorkerOptions.workerSrc=new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs",import.meta.url).toString();return pdfjs;}
async function download(blob:Blob,name:string,openAfterSave=false){await saveOutputFile({toolId:"pdf-manager",toolTitle:"مدیریت PDF",fileName:name,blob,openAfterSave});}
function readImage(file:File):Promise<{data:string;width:number;height:number;type:string}>{return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error("خواندن تصویر ناموفق بود."));reader.onload=()=>{const img=new Image();img.onerror=()=>reject(new Error("فایل تصویر معتبر نیست."));img.onload=()=>resolve({data:String(reader.result),width:img.naturalWidth,height:img.naturalHeight,type:file.type});img.src=String(reader.result)};reader.readAsDataURL(file)});}
function normalizedQuad(q:PaperQuad,w:number,h:number):PaperQuad{return {tl:{x:q.tl.x/w,y:q.tl.y/h},tr:{x:q.tr.x/w,y:q.tr.y/h},br:{x:q.br.x/w,y:q.br.y/h},bl:{x:q.bl.x/w,y:q.bl.y/h}};}
function scaledQuad(q:PaperQuad,w:number,h:number):PaperQuad{return {tl:{x:q.tl.x*w,y:q.tl.y*h},tr:{x:q.tr.x*w,y:q.tr.y*h},br:{x:q.br.x*w,y:q.br.y*h},bl:{x:q.bl.x*w,y:q.bl.y*h}};}
function fullQuad(w:number,h:number):PaperQuad{return {tl:{x:0,y:0},tr:{x:w-1,y:0},br:{x:w-1,y:h-1},bl:{x:0,y:h-1}};}
function normalizePdfRotation(value:unknown):number{
 const numeric=typeof value==="number"&&Number.isFinite(value)?value:0;
 const quarterTurns=Math.round(numeric/90);
 return ((quarterTurns*90)%360+360)%360;
}
function rotateCanvasFine(source:HTMLCanvasElement,degrees:number):HTMLCanvasElement{
 const angle=degrees*Math.PI/180;if(Math.abs(degrees)<.001)return source;
 const sin=Math.abs(Math.sin(angle)),cos=Math.abs(Math.cos(angle));
 const width=Math.max(1,Math.ceil(source.width*cos+source.height*sin));
 const height=Math.max(1,Math.ceil(source.width*sin+source.height*cos));
 const out=document.createElement("canvas");out.width=width;out.height=height;
 const ctx=out.getContext("2d",{alpha:false,willReadFrequently:true});if(!ctx)throw new Error("چرخش ظریف تصویر ممکن نیست.");
 ctx.fillStyle="#fff";ctx.fillRect(0,0,width,height);ctx.translate(width/2,height/2);ctx.rotate(angle);ctx.drawImage(source,-source.width/2,-source.height/2);
 source.width=1;source.height=1;return out;
}
function cropToA4(source:HTMLCanvasElement,top:number,right:number,bottom:number,left:number):HTMLCanvasElement{
 const x=Math.round(source.width*left/100),y=Math.round(source.height*top/100),w=source.width-x-Math.round(source.width*right/100),h=source.height-y-Math.round(source.height*bottom/100);
 if(w<80||h<80)throw new Error("محدوده برش بیش از حد کوچک است.");
 // Keep only the selected pixel region instead of stretching it over the original page canvas.
 const out=document.createElement("canvas");out.width=w;out.height=h;
 const ctx=out.getContext("2d",{alpha:false});if(!ctx)throw new Error("امکان برش دستی وجود ندارد.");
 ctx.drawImage(source,x,y,w,h,0,0,w,h);return out;
}
function UploadBox({accept,multiple,onFiles,children,camera=false}:{accept:string;multiple?:boolean;onFiles:(files:File[])=>void;children:React.ReactNode;camera?:boolean}){return <div className="grid gap-2"><label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-5 text-center"><Upload size={27} className="text-[var(--primary)]"/><strong className="mt-2">{children}</strong><span className="mt-1 text-xs text-[var(--text-muted)]">فایل‌ها روی دستگاه شما پردازش می‌شوند</span><input type="file" accept={accept} multiple={multiple} className="hidden" onChange={(e:ChangeEvent<HTMLInputElement>)=>{onFiles(Array.from(e.target.files??[]));e.target.value=""}}/></label>{camera&&<label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--primary)] px-4 text-sm font-bold text-[var(--primary)]"><Camera size={17}/>عکس‌برداری با دوربین<input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e:ChangeEvent<HTMLInputElement>)=>{onFiles(Array.from(e.target.files??[]));e.target.value=""}}/></label>}</div>}

export default function PdfToolsWorkspace({path}:{path:string}){
 const mode=useMemo(()=>getMode(path),[path]);
 const previewToken=useRef(0),filterDrag=useRef<{x:number;scrollLeft:number}|null>(null),filterDragged=useRef(false),ocrQuotaOperation=useRef({fileScope:"",fileId:"",fileCharged:false,pageScope:"",pageId:""}),usageOperations=useRef<UsageOperationState>({});
 const [files,setFiles]=useState<Entry[]>([]),[fileName,setFileName]=useState(""),[currentPage,setCurrentPage]=useState(1),[scanTab,setScanTab]=useState<"adjust"|"crop"|"ocr">("adjust"),[intensityEnabled,setIntensityEnabled]=useState(true),[ocrText,setOcrText]=useState(""),[ocrBusy,setOcrBusy]=useState(false),[ocrStatus,setOcrStatus]=useState(""),[ocrProgress,setOcrProgress]=useState(0),[start,setStart]=useState("1"),[end,setEnd]=useState("1"),[pageCount,setPageCount]=useState(0),[preset,setPreset]=useState("balanced"),[rotation,setRotation]=useState(0),[cropTop,setCropTop]=useState(0),[cropRight,setCropRight]=useState(0),[cropBottom,setCropBottom]=useState(0),[cropLeft,setCropLeft]=useState(0),[backgroundStrength,setBackgroundStrength]=useState(88),[textStrength,setTextStrength]=useState(72),[noiseReduction,setNoiseReduction]=useState(36),[autoCrop,setAutoCrop]=useState(true),[scanPreset,setScanPreset]=useState<ScanPreset>("auto"),[pageScanPresets,setPageScanPresets]=useState<Record<number,ScanPreset>>({}),[filterApplyScope,setFilterApplyScope]=useState<"current"|"all">("current"),[fineRotation,setFineRotation]=useState(0),[manualQuad,setManualQuad]=useState<PaperQuad|null>(null),[dragCorner,setDragCorner]=useState<number|null>(null),[panelSnapshot,setPanelSnapshot]=useState<any>(null),[panelOpen,setPanelOpen]=useState(false),[scanPreview,setScanPreview]=useState<{source:string;before:string;after:string;width:number;height:number;quad:PaperQuad}|null>(null),[scanPreviewMode,setScanPreviewMode]=useState<"before"|"after">("after"),[scanFilterPreviews,setScanFilterPreviews]=useState<{id:ScanPreset;label:string;url:string}[]>([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[preview,setPreview]=useState<string[]>([]),[previewPageNumbers,setPreviewPageNumbers]=useState<number[]>([]);
 const [featureAccess,setFeatureAccess]=useState<Record<string,boolean>>({"pdf.batch_processing":false,"pdf.advanced_export":false,"scan.batch_processing":false,"scan.advanced_cleanup":false});
 const [exportFormat,setExportFormat]=useState<"png"|"jpeg">("png"),[exportScale,setExportScale]=useState(1.6);
 useEffect(()=>{
  let active=true;
  const codes=["pdf.batch_processing","pdf.advanced_export","scan.batch_processing","scan.advanced_cleanup"];
  Promise.all(codes.map(async code=>[code,(await checkToolFeatureAccess(code).catch(()=>({allowed:false}))).allowed] as const))
   .then(entries=>{if(active)setFeatureAccess(Object.fromEntries(entries));});
  return()=>{active=false};
 },[]);
 const canBatchPdf=featureAccess["pdf.batch_processing"]===true;
 const canBatchScan=featureAccess["scan.batch_processing"]===true;
 const canAdvancedExport=featureAccess["pdf.advanced_export"]===true;
 const canAdvancedCleanup=featureAccess["scan.advanced_cleanup"]===true;
 const currentScanPreset=pageScanPresets[currentPage]??scanPreset;
 const applyScanPreset=(next:ScanPreset)=>{
  if(!canAdvancedCleanup&&!(next==="original"||next==="auto"||next==="light"))return;
  if(filterApplyScope==="all"){setScanPreset(next);setPageScanPresets({});}
  else setPageScanPresets(old=>({...old,[currentPage]:next}));
 };
 const usageId=(key:string,signature:string)=>stableUsageOperationId(usageOperations.current,key,signature);
 const completeUsage=(key:string)=>{delete usageOperations.current[key];};
 const fileIdentity=(entry:Entry)=>({id:entry.id,name:entry.file.name,size:entry.file.size,lastModified:entry.file.lastModified,type:entry.file.type});
 useEffect(()=>()=>{preview.forEach(url=>URL.revokeObjectURL(url));if(scanPreview){URL.revokeObjectURL(scanPreview.before);URL.revokeObjectURL(scanPreview.after)}},[preview,scanPreview]);
 const title=mode==="merge"?"ادغام PDF":mode==="split"?"تقسیم PDF":mode==="compress"?"کاهش حجم PDF":mode==="image-to-pdf"?"تبدیل عکس به PDF":mode==="pdf-to-image"?"تبدیل PDF به عکس":mode==="highlight"?"بهبود اسکن PDF":mode==="remove-watermark"?"حذف واترمارک PDF":"مدیریت PDF";
 const add=(incoming:File[])=>{
  const accepted=incoming.filter(file=>{
   const isImage=file.type==="image/jpeg"||file.type==="image/png";
   const isPdf=file.type==="application/pdf"||file.name.toLowerCase().endsWith(".pdf");
   const maxPdfBytes=mode==="compress"?1024*1024*1024:mode==="merge"?250*1024*1024:100*1024*1024;
   return mode==="image-to-pdf" ? isImage&&file.size>0&&file.size<=30*1024*1024 : isPdf&&file.size>0&&file.size<=maxPdfBytes;
  });
  if(!accepted.length){setError(mode==="image-to-pdf"?"فقط JPG یا PNG معتبر تا سقف ۳۰ مگابایت انتخاب کنید.":mode==="compress"?"فقط PDF معتبر تا سقف یک گیگابایت انتخاب کنید.":mode==="merge"?"فقط PDF معتبر تا سقف ۲۵۰ مگابایت برای هر فایل انتخاب کنید.":"فقط PDF معتبر تا سقف ۱۰۰ مگابایت انتخاب کنید.");return;}
  setError("");setMessage("");setPreview([]);setPreviewPageNumbers([]);setScanPreviewMode("after");
  const batchAllowed=(mode==="highlight"&&canBatchScan)||(mode==="compress"&&canBatchPdf);
  if(mode==="merge"||mode==="image-to-pdf"||batchAllowed){
   const cap=mode==="highlight"||mode==="compress"?5:30;
   const remaining=Math.max(0,cap-files.length),selected=accepted.slice(0,remaining);
   if(!selected.length){setError("به سقف تعداد فایل‌های این نوبت رسیده‌اید.");return;}
   if(selected.length<accepted.length)setError("به‌دلیل محدودیت تعداد، بخشی از فایل‌ها اضافه نشدند.");
   const combinedBytes=files.reduce((sum,item)=>sum+item.file.size,0)+selected.reduce((sum,file)=>sum+file.size,0);
   const totalLimit=mode==="image-to-pdf"?120*1024*1024:250*1024*1024;
   if(combinedBytes>totalLimit){setError("حجم مجموع فایل‌ها از سقف امن این عملیات بیشتر است؛ تعداد یا حجم فایل‌ها را کاهش دهید.");return;}
   const next=[...files,...selected.map(file=>({file,id:crypto.randomUUID()}))];
   setFiles(next);
   if(mode==="merge"||mode==="image-to-pdf")return;
   if(!files.length){setFileName(selected[0].name.replace(/\.pdf$/i,""));setCurrentPage(1);setOcrText("");void inspect(selected[0]);}
  }else{
   setFiles([{file:accepted[0],id:crypto.randomUUID()}]);setFileName(accepted[0].name.replace(/\.pdf$/i,""));setCurrentPage(1);setOcrText("");
   if(mode==="split"||mode==="highlight"||mode==="pdf-to-image")void inspect(accepted[0]);
  }
 };
 const clear=()=>{setManualQuad(null);setDragCorner(null);setFiles([]);setFileName("");setCurrentPage(1);setScanFilterPreviews([]);setScanPreview(null);setScanPreviewMode("after");setPanelOpen(false);setPanelSnapshot(null);setOcrText("");setPageCount(0);setPreviewPageNumbers([]);setStart("1");setEnd("1");setRotation(0);setFineRotation(0);setScanPreset("auto");setPageScanPresets({});setFilterApplyScope("current");setCropTop(0);setCropRight(0);setCropBottom(0);setCropLeft(0);setBackgroundStrength(88);setTextStrength(72);setNoiseReduction(36);setMessage("");setError("");setPreview([])};
 const remove=(id:string)=>setFiles(old=>old.filter(x=>x.id!==id));
 const move=(index:number,delta:number)=>setFiles(old=>{const next=[...old],to=index+delta;if(to<0||to>=next.length)return old;[next[index],next[to]]=[next[to],next[index]];return next;});
 async function inspect(file:File){try{const doc=await PDFDocument.load(await file.arrayBuffer());setPageCount(doc.getPageCount());setStart("1");setEnd(String(doc.getPageCount()));}catch{setError("فایل PDF قابل خواندن نیست یا رمزگذاری شده است.")}}
 function closeScanPanel(commit:boolean){
  if(!commit&&panelSnapshot){
   setRotation(panelSnapshot.rotation);setFineRotation(panelSnapshot.fineRotation);setScanPreset(panelSnapshot.scanPreset??"auto");setPageScanPresets(panelSnapshot.pageScanPresets??{});setAutoCrop(panelSnapshot.autoCrop);setIntensityEnabled(panelSnapshot.intensityEnabled);setBackgroundStrength(panelSnapshot.backgroundStrength);setTextStrength(panelSnapshot.textStrength);setNoiseReduction(panelSnapshot.noiseReduction);setManualQuad(panelSnapshot.manualQuad);setCropTop(panelSnapshot.cropTop);setCropRight(panelSnapshot.cropRight);setCropBottom(panelSnapshot.cropBottom);setCropLeft(panelSnapshot.cropLeft);
  }
  setScanTab("adjust");setPanelOpen(false);setPanelSnapshot(null);setDragCorner(null);
 }
 useEffect(()=>{
  if(!panelOpen)return;
  const previous=document.body.style.overflow;
  document.body.style.overflow="hidden";
  const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")closeScanPanel(false)};
  window.addEventListener("keydown",onKey);
  return ()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",onKey)};
 },[panelOpen,panelSnapshot]);
 async function makeScanPreview(){
  if(!files[0])return;
  const token=++previewToken.current;
  const activePreset=pageScanPresets[currentPage]??scanPreset;
  try{
   const pdfjs=await loadPdfJs();const pdf=await pdfjs.getDocument({data:await files[0].file.arrayBuffer()}).promise;
   const page=await pdf.getPage(currentPage);setPageCount(pdf.numPages);const angle=normalizePdfRotation(normalizePdfRotation(page.rotate)+normalizePdfRotation(rotation));
   const viewport=page.getViewport({scale:1.15,rotation:angle});
   const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   const ctx=canvas.getContext("2d",{alpha:false,willReadFrequently:true});if(!ctx)throw new Error("ساخت پیش‌نمایش ممکن نیست.");
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);await page.render({canvasContext:ctx,viewport}).promise;
   const renderCanvas=rotateCanvasFine(canvas,fineRotation);
   if(token!==previewToken.current){await pdf.destroy();return;}
   const detected=autoCrop?detectPaperQuad(renderCanvas):null;
   const effective=manualQuad?scaledQuad(manualQuad,renderCanvas.width,renderCanvas.height):(detected??fullQuad(renderCanvas.width,renderCanvas.height));
   let corrected=warpPaperToA4(renderCanvas,effective,"preview");
   corrected=cropToA4(corrected,cropTop,cropRight,cropBottom,cropLeft);
   const before=corrected.toDataURL("image/jpeg",.84);
   const filterBase=document.createElement("canvas");filterBase.width=corrected.width;filterBase.height=corrected.height;
   const filterBaseContext=filterBase.getContext("2d");if(!filterBaseContext)throw new Error("ساخت پیش‌نمایش فیلترها ممکن نیست.");filterBaseContext.drawImage(corrected,0,0);
   enhanceScannedCanvas(corrected,{backgroundStrength:canAdvancedCleanup&&intensityEnabled?backgroundStrength:0,textStrength:canAdvancedCleanup&&intensityEnabled?textStrength:0,noiseReduction:canAdvancedCleanup&&intensityEnabled?noiseReduction:0,preset:canAdvancedCleanup||activePreset==="original"||activePreset==="auto"||activePreset==="light"?activePreset:"auto"});
   const after=corrected.toDataURL("image/jpeg",.9);
   const filterOptions: {id:ScanPreset;label:string}[]=[{id:"original",label:"اصل"},{id:"auto",label:"خودکار"},{id:"light",label:"روشن"},...(canAdvancedCleanup?[{id:"bw" as ScanPreset,label:"سیاه‌وسفید"},{id:"text" as ScanPreset,label:"متن پررنگ"},{id:"color" as ScanPreset,label:"رنگی"},{id:"negative" as ScanPreset,label:"نگاتیو"}]:[])];
   const filterCards=filterOptions.map(option=>{const thumb=document.createElement("canvas");thumb.width=260;thumb.height=Math.round(260*corrected.height/corrected.width);const tctx=thumb.getContext("2d");if(tctx){tctx.drawImage(filterBase,0,0,thumb.width,thumb.height);enhanceScannedCanvas(thumb,{backgroundStrength:canAdvancedCleanup&&intensityEnabled?backgroundStrength:0,textStrength:canAdvancedCleanup&&intensityEnabled?textStrength:0,noiseReduction:canAdvancedCleanup&&intensityEnabled?noiseReduction:0,preset:canAdvancedCleanup||option.id==="original"||option.id==="auto"||option.id==="light"?option.id:"auto"});}const url=thumb.toDataURL("image/jpeg",.72);thumb.width=1;thumb.height=1;return {...option,url};});filterBase.width=1;filterBase.height=1;
   const source=renderCanvas.toDataURL("image/jpeg",.84);
   if(token===previewToken.current){setScanPreview({source,before,after,width:renderCanvas.width,height:renderCanvas.height,quad:normalizedQuad(effective,renderCanvas.width,renderCanvas.height)});setScanFilterPreviews(filterCards);setError("");setMessage(detected||manualQuad||!autoCrop?"گوشه‌های سند را می‌توانید روی تصویر جابه‌جا کنید؛ خروجی A4 به‌صورت زنده به‌روز می‌شود.":"لبه کاغذ به‌طور خودکار تشخیص داده نشد؛ گوشه‌های کادر را روی لبه‌های کاغذ قرار دهید.");}
   corrected.width=1;corrected.height=1;renderCanvas.width=1;renderCanvas.height=1;page.cleanup();await pdf.destroy();
  }catch(cause){if(token===previewToken.current){setError(cause instanceof Error?cause.message:"ساخت پیش‌نمایش ناموفق بود.");setMessage("");}}
 }
 useEffect(()=>{
  if(mode!=="highlight"||!files.length)return;
  const timer=window.setTimeout(()=>{void makeScanPreview();},280);
  return ()=>{window.clearTimeout(timer);previewToken.current++};
 },[mode,files,currentPage,rotation,fineRotation,autoCrop,manualQuad,cropTop,cropRight,cropBottom,cropLeft,backgroundStrength,textStrength,noiseReduction,scanPreset,pageScanPresets,intensityEnabled,canAdvancedCleanup]);
  async function runSplitInBackground(){
  if(mode!=="split"||!files[0])return;
  const from=Number(start),to=Number(end),file=files[0].file;
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>pageCount){setError("بازه صفحات معتبر نیست؛ ابتدا فایل را بررسی کنید.");return;}
  if(to-from+1>500){setError("در هر عملیات پس‌زمینه حداکثر ۵۰۰ صفحه قابل استخراج است.");return;}
  setBusy(true);setError("");setMessage("خروجی در حال تولید است؛ در حال انتقال امن فایل به فضای خصوصی برنامه…");
  let stagedPath="";
  try{
   const staged=await backgroundOperations.stageFile(file);
   stagedPath=staged.sourcePath;
   const operationId=usageId("pdf-split-background",JSON.stringify({file:fileIdentity(files[0]),from,to,fileName}));const quota=await consumeToolUsageBundle("pdf-split",[{metricCode:"operations",units:1}],operationId);
   if(!quota.allowed){await backgroundOperations.deleteStagedFile(stagedPath);stagedPath="";throw new Error(quotaErrorMessage(quota,"تقسیم PDF"));}
   const base=(fileName.trim()||file.name.replace(/\.pdf$/i,"document")).replace(/[^A-Za-z0-9._-]/g,"_").slice(0,70)||"document";
   const operation=await backgroundOperations.enqueuePdfSplit(stagedPath,base+"-pages-"+from+"-"+to+".pdf",from,to);
   stagedPath="";
   setMessage("عملیات تقسیم PDF در صف پایدار اندروید ثبت شد. حتی با خروج از این صفحه، سیستم‌عامل اجرای آن را مدیریت می‌کند.");
   window.dispatchEvent(new CustomEvent("tusan-background-operation-enqueued",{detail:{id:operation.id}}));
   completeUsage("pdf-split-background");
  }catch(cause){if(stagedPath)await backgroundOperations.deleteStagedFile(stagedPath).catch(()=>{});setError(cause instanceof Error?cause.message:"ثبت عملیات پس‌زمینه PDF ناموفق بود.");setMessage("");}
  finally{setBusy(false);}
 }

 async function runCompressInBackground(){
  if(mode!=="compress"||files.length!==1)return;
  const file=files[0].file;
  const selectedPreset=preset==="strong"||preset==="light"?preset:"balanced";
  setBusy(true);setError("");setMessage("خروجی در حال تولید است؛ در حال انتقال PDF به فضای خصوصی برنامه…");
  let stagedPath="";
  try{
   const staged=await backgroundOperations.stageFile(file);
   stagedPath=staged.sourcePath;
   const operationId=usageId("pdf-compress-background",JSON.stringify({file:fileIdentity(files[0]),preset:selectedPreset,fileName}));const quota=await consumeToolUsageBundle("pdf-compress",[{metricCode:"files",units:1}],operationId);
   if(!quota.allowed){await backgroundOperations.deleteStagedFile(stagedPath);stagedPath="";throw new Error(quotaErrorMessage(quota,"فشرده‌سازی PDF"));}
   const base=(fileName.trim()||file.name.replace(/\.pdf$/i,"")||"document").replace(/[^A-Za-z0-9._-]/g,"_").slice(0,65)||"document";
   const outputName=base+"-compressed-"+Date.now()+".pdf";
   const operation=await backgroundOperations.enqueuePdfCompress(stagedPath,outputName,selectedPreset);
   stagedPath="";
   setMessage("فشرده‌سازی تصویری PDF در صف پایدار اندروید ثبت شد. متن قابل انتخاب، لینک‌ها و فرم‌های PDF در این روش حفظ نمی‌شوند.");
   window.dispatchEvent(new CustomEvent("tusan-background-operation-enqueued",{detail:{id:operation.id}}));
   completeUsage("pdf-compress-background");
  }catch(cause){if(stagedPath)await backgroundOperations.deleteStagedFile(stagedPath).catch(()=>{});setError(cause instanceof Error?cause.message:"ثبت فشرده‌سازی پس‌زمینه ناموفق بود.");setMessage("");}
  finally{setBusy(false);}
 }

 async function runMergeInBackground(){
  if(mode!=="merge"||files.length<2)return;
  if(files.length>5){setError("برای ادغام پس‌زمینه حداکثر ۵ فایل انتخاب کنید؛ ادغام عادی همچنان در دسترس است.");return;}
  const totalBytes=files.reduce((sum,entry)=>sum+entry.file.size,0);
  setBusy(true);setError("");setMessage("خروجی در حال تولید است؛ در حال انتقال فایل‌ها به فضای خصوصی برنامه…");
  const stagedPaths:string[]=[];
  try{
   for(let index=0;index<files.length;index++){
    setMessage(files[index].file.size>25*1024*1024?"برای فایل بزرگ، همان فایل را در پنجره انتخاب‌گر اندروید دوباره انتخاب کنید…":"انتقال فایل "+fa(index+1)+" از "+fa(files.length)+" به فضای امن برنامه…");
    const staged=await backgroundOperations.stageFile(files[index].file);
    stagedPaths.push(staged.sourcePath);
   }
   const operationId=usageId("pdf-merge-background",JSON.stringify({files:files.map(fileIdentity),fileName}));const quota=await consumeToolUsageBundle("pdf-merge",[{metricCode:"operations",units:1}],operationId);
   if(!quota.allowed){await Promise.all(stagedPaths.map(path=>backgroundOperations.deleteStagedFile(path).catch(()=>{})));stagedPaths.length=0;throw new Error(quotaErrorMessage(quota,"ادغام PDF"));}
   const base=(fileName.trim()||"tusan-merged").replace(/\.pdf$/i,"").replace(/[^A-Za-z0-9._-]/g,"_").slice(0,70)||"tusan-merged";
   const operation=await backgroundOperations.enqueuePdfMerge(stagedPaths,base+"-merged.pdf");
   stagedPaths.length=0;
   setMessage("ادغام PDF در صف پایدار اندروید ثبت شد. ترتیب فایل‌ها مطابق فهرست انتخاب‌شده حفظ می‌شود.");
   window.dispatchEvent(new CustomEvent("tusan-background-operation-enqueued",{detail:{id:operation.id}}));
   completeUsage("pdf-merge-background");
  }catch(cause){await Promise.all(stagedPaths.map(path=>backgroundOperations.deleteStagedFile(path).catch(()=>{})));setError(cause instanceof Error?cause.message:"ثبت عملیات ادغام پس‌زمینه ناموفق بود.");setMessage("");}
  finally{setBusy(false);}
 }

 async function runImagesToPdfInBackground(){
  if(mode!=="image-to-pdf"||files.length<1)return;
  if(files.length>30){setError("برای تبدیل پس‌زمینه حداکثر ۳۰ تصویر انتخاب کنید.");return;}
  const totalBytes=files.reduce((sum,entry)=>sum+entry.file.size,0);
  setBusy(true);setError("");setMessage("خروجی در حال تولید است؛ در حال انتقال تصاویر به فضای خصوصی برنامه…");
  const stagedPaths:string[]=[];
  try{
   for(let index=0;index<files.length;index++){
    setMessage(files[index].file.size>25*1024*1024?"برای تصویر بزرگ، همان تصویر را در پنجره انتخاب‌گر اندروید دوباره انتخاب کنید…":"انتقال تصویر "+fa(index+1)+" از "+fa(files.length)+" به فضای امن برنامه…");
    const staged=await backgroundOperations.stageFile(files[index].file);
    stagedPaths.push(staged.sourcePath);
   }
   const operationId=usageId("image-to-pdf-background",JSON.stringify({files:files.map(fileIdentity),fileName}));const quota=await consumeToolUsageBundle("image-to-pdf",[{metricCode:"operations",units:1}],operationId);
   if(!quota.allowed){await Promise.all(stagedPaths.map(path=>backgroundOperations.deleteStagedFile(path).catch(()=>{})));stagedPaths.length=0;throw new Error(quotaErrorMessage(quota,"تبدیل تصویر به PDF"));}
   const base=(fileName.trim()||"tusan-images").replace(/[^A-Za-z0-9._-]/g,"_").slice(0,65)||"tusan-images";
   const outputName=base+"-"+Date.now()+".pdf";
   const operation=await backgroundOperations.enqueueImagesToPdf(stagedPaths,outputName);
   stagedPaths.length=0;
   setMessage("تبدیل تصاویر به PDF در صف پایدار اندروید ثبت شد. ترتیب صفحات مطابق ترتیب انتخاب تصاویر حفظ می‌شود.");
   window.dispatchEvent(new CustomEvent("tusan-background-operation-enqueued",{detail:{id:operation.id}}));
   completeUsage("image-to-pdf-background");
  }catch(cause){await Promise.all(stagedPaths.map(path=>backgroundOperations.deleteStagedFile(path).catch(()=>{})));setError(cause instanceof Error?cause.message:"ثبت تبدیل تصاویر به PDF ناموفق بود.");setMessage("");}
  finally{setBusy(false);}
 }

 async function runPdfToImagesInBackground(){
  if(mode!=="pdf-to-image"||!files[0])return;
  const file=files[0].file,from=Number(start),to=Number(end);
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>pageCount){setError("بازه صفحات معتبر نیست؛ ابتدا فایل را بررسی کنید.");return;}
  if(to-from+1>20){setError("برای تبدیل پس‌زمینه حداکثر ۲۰ صفحه در هر عملیات قابل انتخاب است.");return;}
  const format=canAdvancedExport&&exportFormat==="jpeg"?"jpeg":"png";
  const scale=canAdvancedExport?exportScale:1.6;
  setBusy(true);setError("");setMessage("در حال انتقال PDF به فضای خصوصی برنامه…");
  let stagedPath="";
  try{
   const staged=await backgroundOperations.stageFile(file);
   stagedPath=staged.sourcePath;
   const operationId=usageId("pdf-to-image-background",JSON.stringify({file:fileIdentity(files[0]),from,to,format,scale,fileName}));const quota=await consumeToolUsageBundle("pdf-to-image",[{metricCode:"files",units:1}],operationId);
   if(!quota.allowed){await backgroundOperations.deleteStagedFile(stagedPath);stagedPath="";throw new Error(quotaErrorMessage(quota,"تبدیل PDF به تصویر"));}
   const base=(fileName.trim()||file.name.replace(/\.pdf$/i,"")||"document").replace(/[^A-Za-z0-9._-]/g,"_").slice(0,65)||"document";
   const outputName=base+"-images-"+Date.now()+".zip";
   const operation=await backgroundOperations.enqueuePdfToImages(stagedPath,outputName,from,to,format,scale);
   stagedPath="";
   setMessage("تبدیل صفحات به تصاویر در صف پایدار اندروید ثبت شد. خروجی به‌صورت فایل ZIP شامل تصاویر هر صفحه آماده می‌شود.");
   window.dispatchEvent(new CustomEvent("tusan-background-operation-enqueued",{detail:{id:operation.id}}));
   completeUsage("pdf-to-image-background");
  }catch(cause){if(stagedPath)await backgroundOperations.deleteStagedFile(stagedPath).catch(()=>{});setError(cause instanceof Error?cause.message:"ثبت تبدیل PDF به تصویر ناموفق بود.");setMessage("");}
  finally{setBusy(false);}
 }

 async function run(){
  if(!files.length){setError("ابتدا فایل موردنظر را انتخاب کنید.");return;}
  setBusy(true);setError("");setMessage("خروجی در حال تولید است؛ فایل در همین دستگاه پردازش می‌شود…");setPreview([]);
  try{
   if(mode==="merge"){
    if(files.length<2)throw new Error("برای ادغام حداقل دو فایل PDF لازم است.");
    const output=await PDFDocument.create();for(const entry of files){const source=await PDFDocument.load(await entry.file.arrayBuffer());const pages=await output.copyPages(source,source.getPageIndices());pages.forEach(page=>output.addPage(page));}
    const bytes=await output.save({useObjectStreams:true});const operationId=usageId("pdf-merge",JSON.stringify({files:files.map(fileIdentity)}));const quota=await consumeToolUsageBundle("pdf-merge",[{metricCode:"operations",units:1}],operationId);if(!quota.allowed)throw new Error(quotaErrorMessage(quota,"ادغام PDF"));await download(new Blob([Uint8Array.from(bytes).buffer as ArrayBuffer],{type:"application/pdf"}),"tusan-merged.pdf");completeUsage("pdf-merge");setMessage("فایل‌های PDF با حفظ ترتیب انتخاب‌شده ادغام شدند.");
   }else if(mode==="split"){
    const source=await PDFDocument.load(await files[0].file.arrayBuffer());const total=source.getPageCount();
    const from=Number(start),to=Number(end);
    if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>total)throw new Error("بازه صفحات معتبر نیست؛ شماره شروع و پایان باید عدد صحیح و در محدوده تعداد صفحات فایل باشند.");

    const output=await PDFDocument.create();const pages=await output.copyPages(source,Array.from({length:to-from+1},(_,i)=>from-1+i));pages.forEach(page=>output.addPage(page));
    const bytes=await output.save({useObjectStreams:true});const operationId=usageId("pdf-split",JSON.stringify({file:fileIdentity(files[0]),from,to}));const quota=await consumeToolUsageBundle("pdf-split",[{metricCode:"operations",units:1}],operationId);if(!quota.allowed)throw new Error(quotaErrorMessage(quota,"تقسیم PDF"));await download(new Blob([Uint8Array.from(bytes).buffer as ArrayBuffer],{type:"application/pdf"}),"tusan-pages-"+from+"-"+to+".pdf");completeUsage("pdf-split");setMessage(fa(to-from+1)+" صفحه استخراج شد.");
   }else if(mode==="image-to-pdf"){
    const output=await PDFDocument.create();
    for(const entry of files){
     const img=await readImage(entry.file);
     if(img.width*img.height>40_000_000)throw new Error("یکی از تصاویر بیش از ۴۰ مگاپیکسل است؛ لطفاً تصویر کوچک‌تری انتخاب کنید.");
     const embedded=img.type==="image/png"?await output.embedPng(img.data):await output.embedJpg(img.data);
     const landscape=img.width>img.height,pageWidth=landscape?841.89:595.28,pageHeight=landscape?595.28:841.89;
     const page=output.addPage([pageWidth,pageHeight]),margin=24;
     const scale=Math.min((pageWidth-margin*2)/embedded.width,(pageHeight-margin*2)/embedded.height);
     const w=embedded.width*scale,h=embedded.height*scale;
     page.drawImage(embedded,{x:(pageWidth-w)/2,y:(pageHeight-h)/2,width:w,height:h});
    }
    const bytes=await output.save({useObjectStreams:true});const operationId=usageId("image-to-pdf",JSON.stringify({files:files.map(fileIdentity)}));const quota=await consumeToolUsageBundle("image-to-pdf",[{metricCode:"operations",units:1}],operationId);if(!quota.allowed)throw new Error(quotaErrorMessage(quota,"تبدیل تصویر به PDF"));await download(new Blob([Uint8Array.from(bytes).buffer as ArrayBuffer],{type:"application/pdf"}),"tusan-images.pdf");completeUsage("image-to-pdf");setMessage(fa(files.length)+" تصویر با حفظ جهت افقی یا عمودی در یک PDF قرار گرفت.");
   }else if(mode==="pdf-to-image"){
    const pdfjs=await loadPdfJs();const pdf=await pdfjs.getDocument({data:await files[0].file.arrayBuffer()}).promise;const urls:string[]=[];
    try{
     const from=Number(start),to=Number(end);
     if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>pdf.numPages)throw new Error("بازه صفحات معتبر نیست؛ شماره شروع و پایان باید در محدوده فایل باشد.");
     if(to-from+1>20)throw new Error("برای کنترل حافظه دستگاه، در هر نوبت حداکثر ۲۰ صفحه را به تصویر تبدیل کنید.");
     for(let n=from;n<=to;n++){
      setMessage("در حال تبدیل صفحه "+fa(n)+" از "+fa(to)+"...");
      const page=await pdf.getPage(n);
      try{
       const requestedScale=canAdvancedExport?exportScale:1.6;const base=page.getViewport({scale:requestedScale}),pixels=base.width*base.height;
       const scale=pixels>8_000_000?requestedScale*Math.sqrt(8_000_000/pixels):requestedScale;
       const viewport=page.getViewport({scale});
       const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
       try{
        const ctx=canvas.getContext("2d");if(!ctx)throw new Error("مرورگر امکان ساخت تصویر را فراهم نکرد.");
        await page.render({canvasContext:ctx,viewport}).promise;
        const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("ساخت تصویر صفحه ناموفق بود.")),exportFormat==="jpeg"&&canAdvancedExport?"image/jpeg":"image/png",.88));
        urls.push(URL.createObjectURL(blob));
       }finally{canvas.width=1;canvas.height=1;}
      }finally{page.cleanup();}
     }
     const operationId=usageId("pdf-to-image",JSON.stringify({file:fileIdentity(files[0]),from,to,format:canAdvancedExport?exportFormat:"png",scale:canAdvancedExport?exportScale:1.6}));const quota=await consumeToolUsageBundle("pdf-to-image",[{metricCode:"files",units:1}],operationId);if(!quota.allowed)throw new Error(quotaErrorMessage(quota,"تبدیل PDF به تصویر"));setPreview(urls);setPreviewPageNumbers(Array.from({length:urls.length},(_,i)=>from+i));completeUsage("pdf-to-image");setMessage(fa(urls.length)+" صفحه به تصویر PNG تبدیل شد. هر صفحه را جداگانه ذخیره کنید.");
    }catch(error){urls.forEach(url=>URL.revokeObjectURL(url));throw error;}
    finally{await pdf.destroy();}
   }else if(mode==="compress"||mode==="highlight"){
    const pdfjs=await loadPdfJs();
    if(files.length>1&&!((mode==="compress"&&canBatchPdf)||(mode==="highlight"&&canBatchScan)))throw new Error("پردازش گروهی این ابزار در هر نوبت حداکثر ۵ فایل را می‌پذیرد.");
    if(files.length>5)throw new Error("در هر نوبت حداکثر ۵ فایل قابل پردازش است.");
    const outputs:{blob:Blob;name:string;pages:number}[]=[];
    for(let fileIndex=0;fileIndex<files.length;fileIndex++){
     const entry=files[fileIndex];
     setMessage("پردازش فایل "+fa(fileIndex+1)+" از "+fa(files.length)+"...");
     const pdf=await pdfjs.getDocument({data:await entry.file.arrayBuffer()}).promise;
     if(pdf.numPages>100){await pdf.destroy();throw new Error("برای جلوگیری از مصرف بیش از حد حافظه، هر فایل حداکثر ۱۰۰ صفحه می‌تواند داشته باشد.");}
     if(mode==="highlight"&&(cropTop+cropBottom>=90||cropLeft+cropRight>=90)){await pdf.destroy();throw new Error("مجموع برش از هر سمت باید کمتر از ۹۰ درصد باشد.");}
     const quality=mode==="highlight"?0.9:preset==="strong"?0.48:preset==="light"?0.84:0.68;
     const scale=mode==="highlight"?1.8:preset==="strong"?1:preset==="light"?1.6:1.3;
     let output:jsPDF|null=null;
     for(let n=1;n<=pdf.numPages;n++){
      setMessage("فایل "+fa(fileIndex+1)+" از "+fa(files.length)+"، صفحه "+fa(n)+" از "+fa(pdf.numPages));
      const page=await pdf.getPage(n);
      const pageRotation=mode==="highlight"?normalizePdfRotation(normalizePdfRotation(page.rotate)+normalizePdfRotation(rotation)):normalizePdfRotation(page.rotate);
      const base=page.getViewport({scale:1,rotation:pageRotation});
      const estimatedPixels=base.width*base.height*scale*scale;
      const renderScale=estimatedPixels>16_000_000?scale*Math.sqrt(16_000_000/estimatedPixels):scale;
      const viewport=page.getViewport({scale:renderScale,rotation:pageRotation});
      const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw new Error("امکان پردازش صفحه وجود ندارد.");
      ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);await page.render({canvasContext:ctx,viewport}).promise;
      let imageCanvas=mode==="highlight"?rotateCanvasFine(canvas,canAdvancedCleanup?fineRotation:0):canvas;
      let outputWidth=base.width,outputHeight=base.height;
      if(mode==="highlight"){
       const detected=autoCrop?detectPaperQuad(imageCanvas):null;
       const effective=files.length===1&&manualQuad?scaledQuad(manualQuad,imageCanvas.width,imageCanvas.height):(detected??fullQuad(imageCanvas.width,imageCanvas.height));
       const corrected=warpPaperToA4(imageCanvas,effective,"export");
       imageCanvas=cropToA4(corrected,cropTop,cropRight,cropBottom,cropLeft);
       const pagePreset=pageScanPresets[n]??scanPreset;
        enhanceScannedCanvas(imageCanvas,{backgroundStrength:canAdvancedCleanup&&intensityEnabled?backgroundStrength:0,textStrength:canAdvancedCleanup&&intensityEnabled?textStrength:0,noiseReduction:canAdvancedCleanup&&intensityEnabled?noiseReduction:0,preset:canAdvancedCleanup||pagePreset==="original"||pagePreset==="auto"||pagePreset==="light"?pagePreset:"auto"});
       const landscape=imageCanvas.width>imageCanvas.height;outputWidth=landscape?841.89:595.28;outputHeight=landscape?595.28:841.89;
      }
      const data=imageCanvas.toDataURL("image/jpeg",quality);
      if(!output)output=new jsPDF({unit:"pt",format:[outputWidth,outputHeight],compress:true});
      else output.addPage([outputWidth,outputHeight]);
      output.addImage(data,"JPEG",0,0,outputWidth,outputHeight,undefined,"FAST");
      page.cleanup();canvas.width=1;canvas.height=1;
      if(imageCanvas!==canvas)imageCanvas.width=1;
     }
     if(!output){await pdf.destroy();throw new Error("صفحه‌ای برای پردازش وجود ندارد.");}
     const blob=output.output("blob");
     outputs.push({blob,name:(entry.file.name.replace(/\.pdf$/i,"")||"document")+(mode==="highlight"?"-enhanced.pdf":"-compressed.pdf"),pages:pdf.numPages});
     await pdf.destroy();
    }
    const totalPages=outputs.reduce((sum,item)=>sum+item.pages,0);
    const usageFeature=mode==="highlight"?"pdf-scan-enhancer":"pdf-compress";
    const signature=JSON.stringify({mode,files:files.map(fileIdentity),preset,rotation,fineRotation,autoCrop,manualQuad,cropTop,cropRight,cropBottom,cropLeft,backgroundStrength,textStrength,noiseReduction,scanPreset,pageScanPresets,intensityEnabled,exportedPages:outputs.map(item=>item.pages)});
    const operationId=usageId(usageFeature,signature);
    const quota=mode==="highlight"
      ?await consumeToolUsageBundle(usageFeature,[{metricCode:"files",units:outputs.length},{metricCode:"pages",units:totalPages}],operationId)
      :await consumeToolUsageBundle(usageFeature,[{metricCode:"files",units:outputs.length}],operationId);
    if(!quota.allowed)throw new Error(quotaErrorMessage(quota,mode==="highlight"?"بهبود اسکن PDF":"فشرده‌سازی PDF"));
    await Promise.all(outputs.map(item=>download(item.blob,item.name,false)));
    completeUsage(usageFeature);
    setMessage(mode==="highlight"?fa(outputs.length)+" فایل و "+fa(totalPages)+" صفحه با تنظیمات اسکن پردازش شد. خروجی تصویری است و متن آن مانند PDF اصلی قابل انتخاب نیست.":"فشرده‌سازی "+fa(outputs.length)+" فایل PDF انجام شد.");
   }else if(mode==="remove-watermark"){
    const source=await PDFDocument.load(await files[0].file.arrayBuffer());let removed=0;
    for(const page of source.getPages()){const annots=page.node.Annots();if(!annots)continue;const indices:number[]=[];for(let i=0;i<annots.size();i++){const annotation=source.context.lookup(annots.get(i)) as any;const subtype=annotation?.get?.(PDFName.of("Subtype"))?.toString?.().toLowerCase()??"";if(subtype.includes("watermark"))indices.push(i);}indices.sort((a,b)=>b-a).forEach(i=>{annots.remove(i);removed++});}
    if(!removed)throw new Error("واترمارک استاندارد قابل حذف پیدا نشد. واترمارک‌های ادغام‌شده با تصویر یا محتوای صفحه در این روش قابل حذف نیستند.");
    const bytes=await source.save({useObjectStreams:true});download(new Blob([Uint8Array.from(bytes).buffer as ArrayBuffer],{type:"application/pdf"}),"tusan-watermark-removed.pdf");setMessage(fa(removed)+" واترمارک ساختاری حذف شد.");
   }else{throw new Error("برای استفاده از ابزار، یکی از زیرابزارهای PDF را انتخاب کنید.")}
  }catch(cause){setError(cause instanceof Error?cause.message:"پردازش فایل ناموفق بود.");setMessage("");}finally{setBusy(false)}
 }
 if(path.endsWith("/highlight-pdf")) return <main dir="rtl" className="scan-editor tool-editor-screen mx-auto max-w-3xl px-3 sm:px-5">
  <header className="scan-editor-header tool-editor-header"><Link href="/tools" aria-label="بازگشت به ابزارها" className="scan-back"><ChevronRight size={22}/></Link><strong>اصلاح و اسکن PDF</strong></header>
  {files.length===0?<section className="tool-editor-preview-pane scan-empty-upload"><UploadBox accept="application/pdf,.pdf" onFiles={add}>انتخاب فایل PDF برای اصلاح اسکن</UploadBox></section>:<><section className="tool-editor-preview-pane"><section className="scan-file-title"><FileText size={19}/><input aria-label="نام فایل" value={fileName} onChange={e=>setFileName(e.target.value)} placeholder="نام فایل"/><span>.pdf</span><button type="button" onClick={clear} aria-label="حذف فایل"><X size={17}/></button></section>
  <section className="scan-page-stage"><div className="scan-page-toolbar"><button type="button" disabled={currentPage<=1} onClick={()=>setCurrentPage(p=>Math.max(1,p-1))} aria-label="صفحه قبل"><ChevronRight/></button><strong>صفحه {fa(currentPage)} از {fa(pageCount||1)}</strong><button type="button" disabled={currentPage>=pageCount} onClick={()=>setCurrentPage(p=>Math.min(pageCount,p+1))} aria-label="صفحه بعد"><ChevronLeft/></button><input aria-label="شماره صفحه" type="number" min="1" max={pageCount} value={currentPage} onChange={e=>setCurrentPage(Math.max(1,Math.min(pageCount||1,Number(e.target.value)||1)))}/></div>{scanPreview&&<div className="scan-preview-toggle" role="group" aria-label="مقایسه قبل و بعد"><button type="button" aria-pressed={scanPreviewMode==="before"} className={scanPreviewMode==="before"?"active":""} onClick={()=>setScanPreviewMode("before")}>قبل از اصلاح</button><button type="button" aria-pressed={scanPreviewMode==="after"} className={scanPreviewMode==="after"?"active":""} onClick={()=>setScanPreviewMode("after")}>بعد از اصلاح</button></div>}{scanPreview?<img src={scanPreview[scanPreviewMode]} alt={(scanPreviewMode==="before"?"قبل از اصلاح، صفحه ":"بعد از اصلاح، صفحه ")+currentPage} className="scan-main-preview"/>:<div className="scan-preview-loading"><Loader2 className="animate-spin"/><span>در حال ساخت پیش‌نمایش صفحه...</span></div>}<div className="scan-zoom-hint">برای مشاهده جزئیات، تصویر را بزرگ‌نمایی کنید</div></section></section>
  <section className="scan-filter-section"><h3>پیش‌نمایش فیلترها</h3><div className="mb-3 flex flex-wrap items-center gap-2 text-xs"><strong>اعمال فیلتر روی:</strong><button type="button" aria-pressed={filterApplyScope==="current"} onClick={()=>setFilterApplyScope("current")} className={"rounded-lg border px-3 py-2 font-bold "+(filterApplyScope==="current"?"border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]":"border-[var(--border)]")}>صفحه فعلی</button><button type="button" aria-pressed={filterApplyScope==="all"} onClick={()=>setFilterApplyScope("all")} className={"rounded-lg border px-3 py-2 font-bold "+(filterApplyScope==="all"?"border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]":"border-[var(--border)]")}>همه صفحات</button></div><div className="scan-filter-strip" onPointerDown={e=>{if(e.pointerType!=="mouse")return;filterDragged.current=false;filterDrag.current={x:e.clientX,scrollLeft:e.currentTarget.scrollLeft};e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{if(!filterDrag.current)return;const delta=e.clientX-filterDrag.current.x;if(Math.abs(delta)>4)filterDragged.current=true;e.currentTarget.scrollLeft=filterDrag.current.scrollLeft-delta}} onPointerUp={()=>{filterDrag.current=null}} onPointerCancel={()=>{filterDrag.current=null}}>{scanFilterPreviews.map(item=>{const Icon=({original:ImageIcon,auto:WandSparkles,light:Sun,bw:Contrast,text:Type,color:Palette,negative:Moon})[item.id];return <button type="button" key={item.id} onClick={e=>{if(filterDragged.current){filterDragged.current=false;e.preventDefault();return}applyScanPreset(item.id)}} className={currentScanPreset===item.id?"selected":""} aria-label={"فیلتر "+item.label}><img src={item.url} alt=""/><span><Icon size={13}/>{item.label}</span>{scanPreset===item.id&&<Check size={14}/>}</button>})}</div></section>
  <nav className="scan-bottom-tools" aria-label="ابزارهای صفحه"><button type="button" aria-pressed={panelOpen&&scanTab==="adjust"} className={panelOpen&&scanTab==="adjust"?"active":""} onClick={()=>{if(panelOpen&&scanTab==="adjust"){closeScanPanel(true);return;}setPanelSnapshot({rotation,fineRotation,scanPreset,pageScanPresets,autoCrop,intensityEnabled,backgroundStrength,textStrength,noiseReduction,manualQuad,cropTop,cropRight,cropBottom,cropLeft});setScanTab("adjust");setPanelOpen(true)}}><SlidersHorizontal/><span>تنظیمات و چرخش</span></button><button type="button" aria-pressed={panelOpen&&scanTab==="crop"} className={panelOpen&&scanTab==="crop"?"active":""} onClick={()=>{if(panelOpen&&scanTab==="crop"){closeScanPanel(true);return;}setPanelSnapshot({rotation,fineRotation,scanPreset,pageScanPresets,autoCrop,intensityEnabled,backgroundStrength,textStrength,noiseReduction,manualQuad,cropTop,cropRight,cropBottom,cropLeft});setScanTab("crop");setPanelOpen(true)}}><Crop/><span>برش دستی</span></button><button type="button" aria-pressed={panelOpen&&scanTab==="ocr"} className={panelOpen&&scanTab==="ocr"?"active":""} onClick={()=>{if(panelOpen&&scanTab==="ocr"){closeScanPanel(true);return;}setPanelSnapshot(null);setScanTab("ocr");setPanelOpen(true)}}><ScanText/><span>استخراج متن</span></button><button type="button" disabled={busy} onClick={()=>void run()}><Download/><span>خروجی PDF</span></button></nav>
  {scanTab!=="adjust"&&scanTab!=="crop"&&null}
  {panelOpen&&(scanTab==="adjust"||scanTab==="crop"||scanTab==="ocr")&&<div className="scan-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)closeScanPanel(false)}}><section className="scan-modal-panel" role="dialog" aria-modal="true" aria-label={scanTab==="adjust"?"تنظیمات و چرخش":scanTab==="crop"?"برش دستی":"استخراج متن صفحه"}>
    <header><strong>{scanTab==="adjust"?"تنظیمات و چرخش":scanTab==="crop"?"برش چهارگوش دستی":"استخراج متن صفحه"}</strong><button type="button" aria-label="بستن" onClick={()=>closeScanPanel(false)}><X/></button></header>
    <div className="scan-modal-content">  {scanTab==="adjust"&&<section className="scan-tab-panel"><label>چرخش صفحه<select value={rotation} onChange={e=>{setRotation(Number(e.target.value));setManualQuad(null)}}><option value={0}>بدون چرخش</option><option value={90}>۹۰ درجه ساعت‌گرد</option><option value={180}>۱۸۰ درجه</option><option value={270}>۹۰ درجه پادساعت‌گرد</option></select></label>{canAdvancedCleanup&&<label>چرخش ظریف: {fa(fineRotation)} درجه<input type="range" min="-15" max="15" value={fineRotation} onChange={e=>{setFineRotation(Number(e.target.value));setManualQuad(null)}}/></label>}<label className="scan-check-row"><input type="checkbox" checked={autoCrop} onChange={e=>setAutoCrop(e.target.checked)}/>تشخیص خودکار لبه‌های کاغذ</label><button type="button" onClick={()=>applyScanPreset("auto")} className="scan-reset-filter">بازنشانی فیلتر</button>{!canAdvancedCleanup&&<p className="text-xs text-[var(--text-muted)]">تنظیم شدت اصلاح، کاهش نویز و چرخش ظریف برای همه کاربران در دسترس است.</p>}<section className="scan-intensity"><label><input type="checkbox" disabled={!canAdvancedCleanup} checked={intensityEnabled&&canAdvancedCleanup} onChange={e=>setIntensityEnabled(e.target.checked)}/><span>فعال‌سازی تنظیم شدت اصلاح</span></label>{intensityEnabled&&canAdvancedCleanup&&<div className="scan-intensity-sliders"><label>سفیدسازی پس‌زمینه <b>{fa(backgroundStrength)}٪</b><input type="range" min="0" max="100" value={backgroundStrength} onChange={e=>setBackgroundStrength(Number(e.target.value))}/></label><label>تقویت تیرگی متن و جدول <b>{fa(textStrength)}٪</b><input type="range" min="0" max="100" value={textStrength} onChange={e=>setTextStrength(Number(e.target.value))}/></label><label>کاهش لکه‌های روشن <b>{fa(noiseReduction)}٪</b><input type="range" min="0" max="100" value={noiseReduction} onChange={e=>setNoiseReduction(Number(e.target.value))}/></label></div>}</section></section>}{scanTab==="crop"&&<section className="scan-tab-panel"><div className="scan-crop-title"><strong>برش چهارگوش دستی</strong><span>گوشه‌ها را روی لبه کاغذ بکشید</span></div>{scanPreview&&<div className="scan-crop-canvas" style={{aspectRatio:scanPreview.width+"/"+scanPreview.height}}><img src={scanPreview.source} alt="صفحه اصلی برای برش"/><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" onPointerMove={e=>{if(dragCorner===null)return;const rect=e.currentTarget.getBoundingClientRect();const x=Math.max(0,Math.min(1000,(e.clientX-rect.left)/rect.width*1000));const y=Math.max(0,Math.min(1000,(e.clientY-rect.top)/rect.height*1000));setManualQuad(current=>{const next={...(current??scanPreview.quad)};const keys=["tl","tr","br","bl"] as const;next[keys[dragCorner]]={x:x/1000,y:y/1000};return next;});}} onPointerUp={()=>setDragCorner(null)} onPointerCancel={()=>setDragCorner(null)}>{(()=>{const q=manualQuad??scanPreview.quad;const pts=[q.tl,q.tr,q.br,q.bl];return <><polygon points={pts.map(p=>p.x*1000+","+p.y*1000).join(" ")} fill="rgba(16,185,129,.12)" stroke="#10b981" strokeWidth="5"/>{pts.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r="22" fill="#fff" stroke="#059669" strokeWidth="6" onPointerDown={e=>{e.preventDefault();e.stopPropagation();setDragCorner(i);e.currentTarget.setPointerCapture(e.pointerId)}}/>)}</>})()}</svg></div>}<button type="button" onClick={()=>setManualQuad(null)}>تشخیص مجدد گوشه‌ها</button><div className="scan-crop-numbers">{[{label:"بالا",value:cropTop,set:setCropTop},{label:"راست",value:cropRight,set:setCropRight},{label:"پایین",value:cropBottom,set:setCropBottom},{label:"چپ",value:cropLeft,set:setCropLeft}].map(item=><label key={item.label}>{item.label}<input type="number" min="0" max="40" value={item.value} onChange={e=>item.set(Math.max(0,Math.min(40,Number(e.target.value)||0)))}/></label>)}</div></section>}
  {scanTab==="ocr"&&<section className="scan-tab-panel"><div className="scan-ocr-head"><strong>استخراج متن صفحه {fa(currentPage)}</strong><button type="button" disabled={ocrBusy||!scanPreview} onClick={()=>void (async()=>{if(!scanPreview||ocrBusy)return;const fileScope=files[0]?.id??"";if(ocrQuotaOperation.current.fileScope!==fileScope)ocrQuotaOperation.current={fileScope,fileId:crypto.randomUUID(),fileCharged:false,pageScope:"",pageId:""};const pageScope=fileScope+":"+currentPage+":"+scanPreview.after;if(ocrQuotaOperation.current.pageScope!==pageScope){ocrQuotaOperation.current.pageScope=pageScope;ocrQuotaOperation.current.pageId=crypto.randomUUID();}setOcrBusy(true);setOcrProgress(0);setOcrStatus("در حال آماده‌سازی موتور OCR...");setOcrText("");setError("");let worker:Awaited<ReturnType<typeof createWorker>>|undefined;let timeout:number|undefined;let timedOut=false;try{const task=(async()=>{worker=await createWorker("fas+eng",1,{langPath:"https://tessdata.projectnaptha.com/4.0.0",cachePath:"tusan-ocr-v6-4.0.0",cacheMethod:"write",logger:event=>{if(event.status==="loading tesseract core")setOcrStatus("در حال بارگذاری موتور تشخیص متن...");else if(event.status==="initializing tesseract")setOcrStatus("در حال راه‌اندازی موتور...");else if(event.status==="loading language traineddata")setOcrStatus("در حال دریافت یا بارگذاری مدل فارسی و انگلیسی...");else if(event.status==="initializing api")setOcrStatus("مدل زبان آماده می‌شود...");else if(event.status==="recognizing text"){setOcrStatus("در حال تشخیص متن صفحه...");setOcrProgress(Math.round((event.progress??0)*100));}}});if(timedOut){await worker.terminate();throw new Error("زمان پردازش تمام شد؛ دوباره تلاش کنید.");}setOcrStatus("مدل زبان آماده شد؛ تصویر صفحه تحلیل می‌شود...");const img=new Image();img.src=scanPreview.after;await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(new Error("بارگذاری تصویر صفحه ناموفق بود."))});const canvas=document.createElement("canvas");canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;const ctx=canvas.getContext("2d");if(!ctx)throw new Error("ساخت تصویر OCR ناموفق بود.");ctx.drawImage(img,0,0);try{const result=await worker.recognize(canvas);const recognizedText=result.data.text.trim();if(!recognizedText)throw new Error("متنی در این صفحه شناسایی نشد؛ وضوح تصویر و کیفیت اسکن را بررسی کنید.");if(!ocrQuotaOperation.current.fileCharged){const fileQuota=await consumeToolUsageBundle("image-pdf-to-text",[{metricCode:"files",units:1}],ocrQuotaOperation.current.fileId);if(!fileQuota.allowed)throw new Error(quotaErrorMessage(fileQuota,"استخراج متن OCR از PDF"));ocrQuotaOperation.current.fileCharged=true;}const pageQuota=await consumeToolUsageBundle("image-pdf-to-text",[{metricCode:"pages",units:1}],ocrQuotaOperation.current.pageId);if(!pageQuota.allowed)throw new Error(quotaErrorMessage(pageQuota,"استخراج متن OCR از PDF"));setOcrText(recognizedText);setOcrProgress(100);setOcrStatus("تشخیص متن صفحه انجام شد.");}finally{canvas.width=1;canvas.height=1;}})();void task.catch(()=>{});await Promise.race([task,new Promise<never>((_,reject)=>{timeout=window.setTimeout(()=>{timedOut=true;reject(new Error("آماده‌سازی یا تشخیص متن بیش از ۹۰ ثانیه طول کشید. اتصال اینترنت و بارگذاری اولیه مدل زبان را بررسی کنید و دوباره تلاش کنید."))},90000)})]);}catch(e){setError(e instanceof Error?e.message:"استخراج متن ناموفق بود.");setOcrStatus("");}finally{if(timeout)window.clearTimeout(timeout);if(worker){try{await worker.terminate()}catch{}}setOcrBusy(false)}})()}>{ocrBusy?<Loader2 className="animate-spin"/>:<ScanText/>}تشخیص متن این صفحه</button></div>{ocrBusy&&<div className="scan-ocr-progress"><span>{ocrStatus}</span><b>{fa(ocrProgress)}٪</b><div><i style={{width:ocrProgress+"%"}}/></div></div>}<textarea value={ocrText} onChange={e=>setOcrText(e.target.value)} placeholder="متن استخراج‌شده از صفحه جاری اینجا نمایش داده می‌شود..." rows={7}/></section>}
</div>
    <footer><button type="button" className="scan-modal-cancel" onClick={()=>closeScanPanel(false)}>لغو</button><button type="button" className="scan-modal-confirm" onClick={()=>closeScanPanel(true)}>تأیید تغییرات</button></footer>
  </section></div>}
  <div className="scan-export-row"><button type="button" disabled={busy} onClick={()=>void run()}>{busy?<Loader2 className="animate-spin"/>:<Download/>}دریافت PDF اصلاح‌شده</button><button type="button" onClick={clear}><RotateCcw/>تعویض فایل</button></div></>}
  {message&&<p aria-live="polite" className="scan-status">{message}</p>}{error&&<p role="alert" className="scan-error">{error}</p>}
 </main>;
 return <section dir="rtl" className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
  <header className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><Link href="/tools" aria-label="بازگشت به ابزارها" className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)]"><ChevronRight size={19}/></Link><h2 className="text-xl font-black">{title}</h2></div><p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">کاملاً آفلاین؛ موتورهای پردازش همراه برنامه نصب می‌شوند و فایل شما به سرور ارسال نمی‌شود.</p></div><span className="flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800"><ShieldCheck size={14}/>پردازش محلی</span></header>
  {mode==="manager"?<div className="grid gap-3 sm:grid-cols-2">{[{href:"/tools/pdf-manager/merge-pdf",title:"ادغام PDF",desc:"ترکیب چند فایل و مرتب‌سازی صفحات"},{href:"/tools/pdf-manager/split-pdf",title:"تقسیم PDF",desc:"استخراج بازه صفحات دلخواه"},{href:"/tools/pdf-manager/compress-pdf",title:"کاهش حجم PDF",desc:"فشرده‌سازی با انتخاب کیفیت"},{href:"/tools/pdf-manager/image-to-pdf",title:"عکس به PDF",desc:"ساخت سند از چند تصویر"},{href:"/tools/pdf-manager/pdf-to-image",title:"PDF به عکس",desc:"خروجی PNG برای هر صفحه"},{href:"/tools/pdf-manager/highlight-pdf",title:"بهبود اسکن",desc:"افزایش کنتراست، چرخش و برش صفحات"} ,{href:"/tools/pdf-manager/remove-watermark",title:"حذف واترمارک",desc:"حذف واترمارک‌های استاندارد ساختاری"}].map(item=><Link key={item.href} href={item.href} className="rounded-2xl border border-[var(--border)] p-4 hover:border-[var(--primary)]"><strong>{item.title}</strong><p className="mt-1 text-xs leading-6 text-[var(--text-muted)]">{item.desc}</p></Link>)}</div>:null}
  {mode!=="manager"&&files.length===0?<UploadBox accept={mode==="image-to-pdf"?"image/jpeg,image/png,.jpg,.jpeg,.png":"application/pdf,.pdf"} multiple={mode==="merge"||mode==="image-to-pdf"||(mode==="compress"&&canBatchPdf)||(mode==="highlight"&&canBatchScan)} camera={mode==="image-to-pdf"} onFiles={add}>{mode==="image-to-pdf"?"انتخاب یک یا چند تصویر":mode==="merge"?"انتخاب چند فایل PDF":((mode==="compress"&&canBatchPdf)||(mode==="highlight"&&canBatchScan))?"انتخاب گروهی تا ۵ فایل PDF":"انتخاب فایل PDF"}</UploadBox>:<div className="space-y-2">{files.map((entry,index)=><div key={entry.id} className="flex items-center gap-2 rounded-xl border border-[var(--border)] p-3"><FileText size={19} className="shrink-0 text-[var(--primary)]"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{entry.file.name}</p><p className="text-xs text-[var(--text-muted)]">{size(entry.file.size)}</p></div>{(mode==="merge"||mode==="image-to-pdf")&&<><button type="button" disabled={index===0} onClick={()=>move(index,-1)} className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs disabled:opacity-30">↑</button><button type="button" disabled={index===files.length-1} onClick={()=>move(index,1)} className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs disabled:opacity-30">↓</button></>}<button type="button" onClick={()=>remove(entry.id)} aria-label="حذف فایل" className="rounded-lg p-2 text-red-600"><Trash2 size={16}/></button></div>)}</div>}
  {mode==="pdf-to-image"&&files.length>0&&canAdvancedExport&&<div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[var(--border)] p-3"><label className="text-sm font-bold">فرمت خروجی<select value={exportFormat} onChange={e=>setExportFormat(e.target.value as "png"|"jpeg")} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"><option value="png">PNG باکیفیت</option><option value="jpeg">JPEG کم‌حجم‌تر</option></select></label><label className="text-sm font-bold">وضوح خروجی: {fa(exportScale*100/1.6)}٪<input type="range" min="1" max="3" step=".2" value={exportScale} onChange={e=>setExportScale(Number(e.target.value))} className="mt-3 w-full"/></label><p className="col-span-2 text-xs text-[var(--text-muted)]">فرمت و وضوح خروجی را متناسب با نیازتان انتخاب کنید.</p></div>}{mode!=="manager"&&files.length>0&&(mode==="split"||mode==="pdf-to-image")&&<div className="mt-4 grid grid-cols-2 gap-3"><label className="text-sm font-bold">از صفحه<input type="number" min="1" max={pageCount||undefined} value={start} onChange={e=>setStart(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="text-sm font-bold">تا صفحه<input type="number" min="1" max={pageCount||undefined} value={end} onChange={e=>setEnd(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>{pageCount>0&&<p className="col-span-2 text-xs text-[var(--text-muted)]">تعداد صفحات فایل: {fa(pageCount)}</p>}</div>}
  {mode!=="manager"&&files.length>0&&mode==="compress"&&<><p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-6 text-amber-900">فشرده‌سازی پس‌زمینه با تبدیل هر صفحه به تصویر JPEG انجام می‌شود؛ متن قابل انتخاب، پیوندها، فرم‌ها و لایه‌های برداری حفظ نمی‌شوند. برای اسناد متنی حساس، نسخه اصلی را نگه دارید.</p><label className="mt-4 block text-sm font-bold">شدت فشرده‌سازی<select value={preset} onChange={e=>setPreset(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"><option value="light">کم · کیفیت بالاتر</option><option value="balanced">متعادل</option><option value="strong">قوی · حجم کمتر، افت کیفیت بیشتر</option></select></label></>}{mode==="highlight"&&files.length>0&&<div className="mt-4 space-y-3 rounded-2xl border border-[var(--border)] p-4"><h3 className="font-black">تنظیمات اصلاح اسکن</h3>{!canAdvancedCleanup&&<p className="text-xs text-[var(--text-muted)]">تمام تنظیمات اصلاح اسکن بدون اشتراک در دسترس هستند.</p>}{canBatchScan&&<p className="text-xs text-[var(--primary)]">پردازش گروهی تا ۵ فایل در این حساب فعال است.</p>}<label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={autoCrop} onChange={e=>setAutoCrop(e.target.checked)} className="size-4 accent-[var(--primary)]"/>تشخیص و برش خودکار محدوده کاغذ</label><p className="text-xs leading-6 text-[var(--text-muted)]">پیش‌نمایش صفحه اول با تغییر هر تنظیم به‌صورت خودکار به‌روز می‌شود. در صورت تشخیص‌ندادن گوشه‌ها، برش دستی را تنظیم کنید.</p>{canAdvancedCleanup?<><label className="block text-sm font-bold">سفیدسازی پس‌زمینه: {fa(backgroundStrength)}٪<input type="range" min="0" max="100" step="1" value={backgroundStrength} onChange={e=>setBackgroundStrength(Number(e.target.value))} className="mt-2 w-full accent-[var(--primary)]"/></label><label className="block text-sm font-bold">تقویت تیرگی متن و جدول: {fa(textStrength)}٪<input type="range" min="0" max="100" step="1" value={textStrength} onChange={e=>setTextStrength(Number(e.target.value))} className="mt-2 w-full accent-[var(--primary)]"/></label><label className="block text-sm font-bold">کاهش لکه‌های روشن: {fa(noiseReduction)}٪<input type="range" min="0" max="100" step="1" value={noiseReduction} onChange={e=>setNoiseReduction(Number(e.target.value))} className="mt-2 w-full accent-[var(--primary)]"/></label></>:<p className="rounded-lg bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-muted)]">تنظیمات پیشرفته اصلاح اسکن در دسترس هستند.</p>}<label className="block text-sm font-bold">چرخش ۹۰ درجه‌ای<select value={rotation} onChange={e=>{setRotation(Number(e.target.value));setManualQuad(null)}} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"><option value={0}>بدون چرخش</option><option value={90}>۹۰ درجه ساعت‌گرد</option><option value={180}>۱۸۰ درجه</option><option value={270}>۹۰ درجه پادساعت‌گرد</option></select></label>{canAdvancedCleanup&&<label className="block text-sm font-bold">چرخش دستی: {fa(fineRotation)} درجه<input type="range" min="-15" max="15" step="1" value={fineRotation} onChange={e=>{setFineRotation(Number(e.target.value));setManualQuad(null)}} className="mt-2 w-full accent-[var(--primary)]"/></label>}<p className="text-xs text-[var(--text-muted)]">مقدار برش هر ضلع را به درصد وارد کنید؛ پیش‌نمایش و خروجی هم‌زمان اصلاح می‌شوند.</p><div className="grid grid-cols-2 gap-3">{[{label:"بالا",value:cropTop,set:setCropTop},{label:"راست",value:cropRight,set:setCropRight},{label:"پایین",value:cropBottom,set:setCropBottom},{label:"چپ",value:cropLeft,set:setCropLeft}].map(item=><label key={item.label} className="text-sm font-bold">{item.label} (%)<input type="number" min="0" max="40" value={item.value} onChange={e=>item.set(Math.max(0,Math.min(40,Number(e.target.value)||0)))} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>)}</div><div className="space-y-2"><strong className="text-sm">فیلترهای آماده اسکن</strong><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[{id:"original",label:"اصل تصویر"},{id:"auto",label:"اصلاح خودکار"},{id:"light",label:"اسکن روشن"},...(canAdvancedCleanup?[{id:"bw",label:"سیاه‌وسفید تمیز"},{id:"text",label:"متن پررنگ"},{id:"color",label:"سند رنگی"}]:[])].map(item=><button key={item.id} type="button" onClick={()=>applyScanPreset(item.id as ScanPreset)} className={"min-h-10 rounded-xl border px-3 text-xs font-bold "+(scanPreset===item.id?"border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]":"border-[var(--border)]")}>{item.label}</button>)}</div></div></div>}
  {mode!=="manager"&&files.length>0&&<div className="mt-4 flex flex-wrap gap-2"><><button type="button" disabled={busy} onClick={()=>void run()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-60">{busy?<Loader2 size={18} className="animate-spin"/>:<Download size={18}/>}شروع پردازش</button></>{mode==="split"&&backgroundOperations.isAvailable()&&files[0]?.file.size<=100*1024*1024&&<button type="button" disabled={busy} onClick={()=>void runSplitInBackground()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--primary)] px-4 text-sm font-black text-[var(--primary)] disabled:opacity-50">اجرای تقسیم در پس‌زمینه اندروید</button>}{mode==="merge"&&backgroundOperations.isAvailable()&&files.length>=2&&files.length<=5&&files.reduce((sum,entry)=>sum+entry.file.size,0)<=250*1024*1024&&<button type="button" disabled={busy} onClick={()=>void runMergeInBackground()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--primary)] px-4 text-sm font-black text-[var(--primary)] disabled:opacity-50">اجرای ادغام در پس‌زمینه اندروید</button>}{mode==="compress"&&backgroundOperations.isAvailable()&&files.length===1&&files[0].file.size<=1024*1024*1024&&<button type="button" disabled={busy} onClick={()=>void runCompressInBackground()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--primary)] px-4 text-sm font-black text-[var(--primary)] disabled:opacity-50">اجرای فشرده‌سازی در پس‌زمینه اندروید</button>}{mode==="image-to-pdf"&&backgroundOperations.isAvailable()&&files.length>=1&&files.length<=30&&files.reduce((sum,entry)=>sum+entry.file.size,0)<=120*1024*1024&&<button type="button" disabled={busy} onClick={()=>void runImagesToPdfInBackground()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--primary)] px-4 text-sm font-black text-[var(--primary)] disabled:opacity-50">اجرای تبدیل تصاویر در پس‌زمینه اندروید</button>}{mode==="pdf-to-image"&&backgroundOperations.isAvailable()&&files.length===1&&files[0].file.size<=100*1024*1024&&<button type="button" disabled={busy} onClick={()=>void runPdfToImagesInBackground()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--primary)] px-4 text-sm font-black text-[var(--primary)] disabled:opacity-50">اجرای تبدیل به تصویر در پس‌زمینه اندروید</button>}<button type="button" disabled={busy} onClick={clear} className="flex min-h-12 items-center gap-2 rounded-xl border border-[var(--border)] px-4 text-sm font-bold"><RotateCcw size={16}/>پاک‌سازی</button></div>}
  {busy&&<div className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><div className="h-full w-2/3 animate-pulse rounded-full bg-[var(--primary)]"/></div>}
  {message&&<p aria-live="polite" className="fixed left-3 right-3 top-3 z-[100] mx-auto max-w-xl rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm leading-7 shadow-xl">{message}</p>}
  {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-7 text-red-800">{error}</p>}
  {scanPreview&&mode==="highlight"&&<div className="mt-5 grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-[var(--border)] p-2"><strong className="mb-2 block text-sm">تنظیم گوشه‌های سند</strong><p className="mb-2 text-xs text-[var(--text-muted)]">هر چهار دستگیره را دقیقاً روی گوشه‌های کاغذ بکشید. برای راحتی لمس، دایره‌ها بزرگ و قابل‌گرفتن هستند.</p><div className="relative mx-auto w-full touch-none overflow-hidden rounded-lg bg-neutral-200" style={{aspectRatio:scanPreview.width+"/"+scanPreview.height}}><img src={scanPreview.source} alt="تصویر اصلی برای تعیین گوشه‌های سند" draggable={false} className="absolute inset-0 h-full w-full select-none object-fill"/><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full touch-none" onPointerMove={e=>{if(dragCorner===null)return;const rect=e.currentTarget.getBoundingClientRect();const x=Math.max(0,Math.min(1000,(e.clientX-rect.left)/rect.width*1000));const y=Math.max(0,Math.min(1000,(e.clientY-rect.top)/rect.height*1000));setManualQuad(current=>{const base=current??scanPreview.quad;const next={...base};const keys=["tl","tr","br","bl"] as const;const key=keys[dragCorner];next[key]={x:x/1000,y:y/1000};return next;});}} onPointerUp={()=>setDragCorner(null)} onPointerCancel={()=>setDragCorner(null)}>{(()=>{const q=manualQuad??scanPreview.quad;const pts=[q.tl,q.tr,q.br,q.bl];const poly=pts.map(p=>(p.x*1000)+","+(p.y*1000)).join(" ");return <><polygon points={poly} fill="rgba(16,185,129,.10)" stroke="#10b981" strokeWidth="5" vectorEffect="non-scaling-stroke"/>{pts.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r="18" fill="#fff" stroke="#059669" strokeWidth="5" vectorEffect="non-scaling-stroke" className="cursor-move" onPointerDown={e=>{e.preventDefault();e.stopPropagation();setDragCorner(i);e.currentTarget.setPointerCapture(e.pointerId);}}/> )}</>;})()}</svg></div><button type="button" onClick={()=>setManualQuad(null)} className="mt-2 min-h-10 w-full rounded-lg border border-[var(--border)] px-3 text-xs font-bold">تشخیص مجدد گوشه‌ها</button></div><div className="rounded-xl border border-[var(--border)] p-2"><strong className="mb-2 block text-sm">خروجی زنده A4</strong><img src={scanPreview.after} alt="پیش‌نمایش زنده اصلاح‌شده" className="max-h-[65vh] w-full rounded-lg object-contain"/><p className="mt-2 text-xs text-[var(--text-muted)]">هر تغییری در گوشه‌ها، فیلترها یا چرخش، در این قسمت اعمال می‌شود.</p></div></div>}
  {preview.length>0&&<div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">{preview.map((url,i)=>{const pageNo=previewPageNumbers[i]??i+1;return <div key={url} className="rounded-xl border border-[var(--border)] p-2"><img src={url} alt={"صفحه "+pageNo} className="w-full rounded-lg"/><a href={url} download={"tusan-page-"+pageNo+"."+(canAdvancedExport&&exportFormat==="jpeg"?"jpg":"png")} className="mt-2 flex items-center justify-center gap-1 rounded-lg bg-[var(--surface-muted)] p-2 text-xs font-bold"><Download size={13}/>ذخیره صفحه {fa(pageNo)}</a></div>})}</div>}
  <p className="mt-5 flex items-center gap-2 text-xs text-[var(--text-muted)]"><ImageIcon size={14}/>در ابزار فشرده‌سازی و بهبود اسکن، صفحات به تصویر تبدیل می‌شوند؛ متن قابل جست‌وجو ممکن است از بین برود.</p>
 </section>;
}

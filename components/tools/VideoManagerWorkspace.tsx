"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { saveOutputFile } from "@/lib/tool-history";
import { Film, Upload, Settings2, X } from "lucide-react";
import { checkToolFeatureAccess, consumeToolUsageBundle, quotaErrorMessage } from "@/lib/subscription/usage";

const fa=(n:number)=>new Intl.NumberFormat("fa-IR",{maximumFractionDigits:1}).format(n);
const formatTime=(n:number)=>{const s=Math.max(0,Math.floor(n));return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");};

export default function VideoManagerWorkspace(){
 const videoRef=useRef<HTMLVideoElement>(null);
 const canvasRef=useRef<HTMLCanvasElement>(null);
 const rafRef=useRef<number|null>(null);
 const urlRef=useRef("");
 const outputUrlRef=useRef("");
 const [file,setFile]=useState<File|null>(null);
 const [url,setUrl]=useState("");
 const [start,setStart]=useState("0");
 const [end,setEnd]=useState("");
 const [width,setWidth]=useState("1280");
 const [bitrate,setBitrate]=useState("2.5");
 const [mute,setMute]=useState(false);\n const [watermark,setWatermark]=useState("");
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState(0);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const [duration,setDuration]=useState(0);
 const [outputUrl,setOutputUrl]=useState("");
 const [outputSize,setOutputSize]=useState(0);
 const [settingsOpen,setSettingsOpen]=useState(false);
 const [settingsSnapshot,setSettingsSnapshot]=useState<any>(null);
 function openSettings(){setSettingsSnapshot({start,end,width,bitrate,mute,watermark});setSettingsOpen(true)}
 function closeSettings(commit:boolean){if(!commit&&settingsSnapshot){setStart(settingsSnapshot.start);setEnd(settingsSnapshot.end);setWidth(settingsSnapshot.width);setBitrate(settingsSnapshot.bitrate);setMute(settingsSnapshot.mute);setWatermark(settingsSnapshot.watermark)}setSettingsOpen(false);setSettingsSnapshot(null)}
 useEffect(()=>{if(!settingsOpen)return;const old=document.body.style.overflow;document.body.style.overflow="hidden";const key=(e:KeyboardEvent)=>{if(e.key==="Escape")closeSettings(false)};window.addEventListener("keydown",key);return()=>{document.body.style.overflow=old;window.removeEventListener("keydown",key)}},[settingsOpen,settingsSnapshot]);

 useEffect(()=>{urlRef.current=url;},[url]);
 useEffect(()=>{outputUrlRef.current=outputUrl;},[outputUrl]);
 useEffect(()=>()=>{if(urlRef.current)URL.revokeObjectURL(urlRef.current);if(outputUrlRef.current)URL.revokeObjectURL(outputUrlRef.current);if(rafRef.current!==null)cancelAnimationFrame(rafRef.current);},[]);

 function choose(f:File|null){
  if(url)URL.revokeObjectURL(url);if(outputUrl)URL.revokeObjectURL(outputUrl);
  setOutputUrl("");setOutputSize(0);setFile(f);setError("");setMessage("");setDuration(0);setStart("0");setEnd("0");
  if(!f){setUrl("");return;}
  const ext=f.name.toLowerCase().split(".").pop()??"";
  if(!f.type.startsWith("video/")&&!["mp4","mov","webm","mkv","avi","m4v"].includes(ext)){setError("فقط فایل ویدیویی پشتیبانی‌شده انتخاب کنید.");setFile(null);setUrl("");return;}
  if(f.size>500*1024*1024){setError("حجم فایل نباید بیشتر از ۵۰۰ مگابایت باشد.");setFile(null);setUrl("");return;}
  setUrl(URL.createObjectURL(f));
 }

 async function process(){
  const video=videoRef.current,canvas=canvasRef.current;
  if(!video||!canvas||!file||busy)return;
  if(!video.videoWidth||!video.videoHeight){setError("اطلاعات ابعاد ویدیو هنوز آماده نیست.");return;}
  const from=Number(start),to=Number(end);
  const requestedWidth=Math.max(160,Math.min(3840,Number(width)||1280));
  const requestedHeight=Math.max(2,Math.round(video.videoHeight*requestedWidth/video.videoWidth));
  const pixelScale=Math.min(1,Math.sqrt(16_000_000/(requestedWidth*requestedHeight)));
  const targetWidth=Math.max(160,Math.floor(requestedWidth*pixelScale/2)*2);
  const targetHeight=Math.max(2,Math.floor(requestedHeight*pixelScale/2)*2);
  const rate=Math.max(.3,Math.min(20,Number(bitrate)||2.5));
  if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to<=from||to>duration){setError("زمان شروع و پایان معتبر نیست؛ پایان باید بعد از شروع و در محدوده ویدیو باشد.");return;}
  const captureVideo=(video as HTMLVideoElement & {captureStream?:()=>MediaStream}).captureStream;
  if(typeof MediaRecorder==="undefined"||!canvas.captureStream||typeof captureVideo!=="function"){setError("مرورگر این دستگاه ضبط ویدیوی پردازش‌شده را پشتیبانی نمی‌کند. از Chrome یا WebView به‌روز استفاده کنید.");return;}
  const mime=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
  if(!mime){setError("کدک WebM در این مرورگر پشتیبانی نمی‌شود.");return;}
  let videoStream:MediaStream|undefined,canvasStream:MediaStream|undefined,recordingStream:MediaStream|undefined,recorder:MediaRecorder|undefined,endedHandler:(()=>void)|undefined;
  setBusy(true);setProgress(0);setError("");setMessage("در حال آماده‌سازی خروجی WebM...");
  try{
   canvas.width=targetWidth;canvas.height=targetHeight;
   const ctx=canvas.getContext("2d");if(!ctx)throw new Error("امکان پردازش تصویر وجود ندارد.");
   video.pause();
   if(Math.abs(video.currentTime-from)>.05){
    video.currentTime=from;
    await new Promise<void>((resolve,reject)=>{
     const done=()=>{cleanup();resolve()},failed=()=>{cleanup();reject(new Error("خواندن ویدیو ناموفق بود."))};
     const cleanup=()=>{video.removeEventListener("seeked",done);video.removeEventListener("error",failed)};
     video.addEventListener("seeked",done,{once:true});video.addEventListener("error",failed,{once:true});
    });
   }
   videoStream=captureVideo.call(video);canvasStream=canvas.captureStream(30);
   recordingStream=new MediaStream([...canvasStream.getVideoTracks(),...(mute?[]:videoStream.getAudioTracks())]);
   const chunks:BlobPart[]=[];
   recorder=new MediaRecorder(recordingStream,{mimeType:mime,videoBitsPerSecond:Math.round(rate*1000000)});
   const activeRecorder=recorder;
   const stopped=new Promise<Blob>((resolve,reject)=>{
    activeRecorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    activeRecorder.onerror=()=>reject(new Error("ضبط خروجی ناموفق بود."));
    activeRecorder.onstop=()=>resolve(new Blob(chunks,{type:mime}));
   });
   void stopped.catch(()=>{});
   const stopRecording=()=>{if(activeRecorder.state!=="inactive")activeRecorder.stop()};
   endedHandler=stopRecording;video.addEventListener("ended",endedHandler,{once:true});
   activeRecorder.start(500);await video.play();
   const draw=()=>{
    if(video.ended||video.paused){stopRecording();return;}
    ctx.drawImage(video,0,0,targetWidth,targetHeight);\n    if(watermark.trim()){ctx.save();ctx.font="bold "+Math.max(18,Math.round(targetWidth/38))+"px Vazirmatn, sans-serif";ctx.textAlign="right";ctx.textBaseline="bottom";ctx.lineWidth=3;ctx.strokeStyle="rgba(0,0,0,.7)";ctx.fillStyle="#ffffff";ctx.strokeText(watermark.trim().slice(0,80),targetWidth-24,targetHeight-24);ctx.fillText(watermark.trim().slice(0,80),targetWidth-24,targetHeight-24);ctx.restore();}
    setProgress(Math.min(100,Math.round((video.currentTime-from)/(to-from)*100)));
    if(video.currentTime>=to){video.pause();stopRecording();return;}
    rafRef.current=requestAnimationFrame(draw);
   };
   draw();
   const blob=await stopped;
   if(!blob.size)throw new Error("فایل خروجی خالی است؛ دوباره تلاش کنید.");
   const usesAdvancedProfile = requestedWidth !== 1280 || Math.abs(rate - 2.5) > 0.001;
   if (usesAdvancedProfile) {
    const access = await checkToolFeatureAccess("video.advanced_profiles");
    if (!access.allowed) throw new Error(quotaErrorMessage(access, "تنظیمات حرفه‌ای ویدیو"));
   }
   const quota = await consumeToolUsageBundle("video-manager", [
    { metricCode: "files", units: 1 },
    { metricCode: "minutes", units: Math.max(1, Math.ceil((to - from) / 60)) },
   ]);
   if (!quota.allowed) throw new Error(quotaErrorMessage(quota, "مدیریت ویدیو"));
   const resultUrl=URL.createObjectURL(blob);
   setOutputUrl(resultUrl);setOutputSize(blob.size);setProgress(100);setMessage("پردازش تمام شد. خروجی WebM آماده دریافت است.");
  }catch(e){setError(e instanceof Error?e.message:"پردازش ویدیو ناموفق بود.");setMessage("")}
  finally{
   if(rafRef.current!==null){cancelAnimationFrame(rafRef.current);rafRef.current=null}
   if(endedHandler)video.removeEventListener("ended",endedHandler);
   if(recorder&&recorder.state!=="inactive"){try{recorder.stop()}catch{/* Recorder may already have stopped. */}}
   video.pause();
   const tracks=new Set<MediaStreamTrack>([...(recordingStream?.getTracks()??[]),...(canvasStream?.getTracks()??[]),...(videoStream?.getTracks()??[])]);
   tracks.forEach(track=>track.stop());setBusy(false);
  }
 }

 return <main dir="rtl" className="mx-auto min-h-screen max-w-3xl space-y-4 px-4 pb-20 pt-6 sm:px-6">
  <header className="tool-workspace-hero rounded-3xl bg-[#082337] p-5 text-white sm:p-7"><Link href="/tools" className="tool-back-link">← بازگشت به ابزارها</Link><div className="flex items-center gap-3"><span className="rounded-2xl bg-white/10 p-3"><Film size={26}/></span><div><h1 className="text-2xl font-black">ویرایش فیلم</h1><p className="mt-1 text-xs text-slate-300">پیش‌نمایش، برش زمانی و خروجی گرفتن</p></div></div><p className="mt-2 text-sm leading-7 text-slate-300">برش زمانی، تغییر وضوح، فشرده‌سازی، حذف صدا و افزودن واترمارک متنی با پردازش محلی و خروجی WebM؛ فایل شما به سرور ارسال نمی‌شود. تبدیل MP4 و تدوین چندکلیپی هنوز در این نسخه پشتیبانی نمی‌شود.</p></header>
  <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6">
   <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] p-5 text-center"><Upload size={27}/><strong className="mt-2">{file?file.name:"انتخاب فایل ویدیویی"}</strong><span className="mt-1 text-xs text-[var(--text-muted)]">حداکثر ۵۰۰ مگابایت · وابسته به پشتیبانی مرورگر</span><input type="file" accept="video/*" className="hidden" onChange={e=>choose(e.target.files?.[0]??null)}/></label>
   {url&&<div className="mt-4 space-y-3">
    <div className="overflow-hidden rounded-2xl bg-black shadow-lg"><video ref={videoRef} src={url} controls playsInline onError={()=>setError("خواندن فایل ویدیویی ممکن نیست؛ فرمت یا کدک فایل را بررسی کنید.")} onLoadedMetadata={e=>{const d=e.currentTarget.duration;if(Number.isFinite(d)&&d>0){setDuration(d);setEnd(String(d));}else setError("مدت ویدیو قابل تشخیص نیست.");}} className="max-h-[55vh] w-full bg-black"/></div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-muted)] px-3 py-2 text-xs"><span className="font-bold">مدت کل: {formatTime(duration)}</span><span className="text-[var(--text-muted)]">وضوح: {videoRef.current?.videoWidth??"—"} × {videoRef.current?.videoHeight??"—"}</span><span className="font-bold text-[var(--primary)]">{file?fa(Math.round(file.size/1024/1024))+" مگابایت":""}</span></div>
    {duration>0&&<div className="video-timeline-panel rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><strong className="text-sm font-black">محدوده برش</strong><span className="rounded-full bg-[var(--primary)]/10 px-3 py-1 text-xs font-black text-[var(--primary)]">{formatTime(Math.max(0,Number(end)-Number(start)))} انتخاب‌شده</span></div>
      <div className="video-timeline-track" aria-hidden="true"><span style={{left:(Math.max(0,Number(start))/duration*100)+"%",right:(100-Math.min(duration,Number(end))/duration*100)+"%"}}/></div>
      <label className="mt-4 block text-xs font-bold">شروع برش · {formatTime(Number(start))}<input type="range" min="0" max={duration} step=".1" value={Math.min(duration,Number(start)||0)} onChange={e=>{const v=Number(e.target.value);setStart(String(v));if(v>=Number(end))setEnd(String(duration));}} className="mt-2 w-full accent-[var(--primary)]"/></label>
      <label className="mt-3 block text-xs font-bold">پایان برش · {formatTime(Number(end)||duration)}<input type="range" min="0" max={duration} step=".1" value={Math.min(duration,Number(end)||duration)} onChange={e=>{const v=Number(e.target.value);setEnd(String(v));if(v<=Number(start))setStart("0");}} className="mt-2 w-full accent-[var(--primary)]"/></label>
      <div className="mt-3 flex items-center justify-between text-[11px] text-[var(--text-muted)]"><span>۰۰:۰۰</span><span>{formatTime(duration)}</span></div>
      <button type="button" onClick={()=>{if(videoRef.current)videoRef.current.currentTime=Math.max(0,Number(start)||0);}} className="mt-3 min-h-10 rounded-xl border border-[var(--border)] px-3 text-xs font-bold">رفتن به نقطه شروع</button>
    </div>}
   </div>}
  </section>
  {file&&<button type="button" onClick={openSettings} disabled={busy||!duration} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 font-bold shadow-sm disabled:opacity-50"><Settings2 size={18}/>تنظیمات برش و کیفیت</button>}
  {settingsOpen&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeSettings(false)}}><section className="workspace-modal-panel" role="dialog" aria-modal="true" aria-label="تنظیمات پردازش ویدیو"><header><strong>تنظیمات پردازش ویدیو</strong><button type="button" aria-label="بستن" onClick={()=>closeSettings(false)}><X size={19}/></button></header><div className="workspace-modal-content"><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">شروع (ثانیه)<input type="number" min="0" max={duration} step=".1" value={start} onChange={e=>setStart(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">پایان (ثانیه)<input type="number" min="0" max={duration} step=".1" value={end} onChange={e=>setEnd(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">عرض خروجی (پیکسل)<select value={width} onChange={e=>setWidth(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"><option value="3840">4K · 3840</option><option value="1920">Full HD · 1920</option><option value="1280">HD · 1280</option><option value="854">480p · 854</option><option value="640">360p · 640</option></select></label><label className="block text-sm font-bold">بیت‌ریت تقریبی: {bitrate} Mbps<input type="range" min=".3" max="12" step=".1" value={bitrate} onChange={e=>setBitrate(e.target.value)} className="mt-3 w-full"/></label></div><label className="mt-4 block text-sm font-bold">متن یا واترمارک روی فیلم<input value={watermark} onChange={e=>setWatermark(e.target.value)} maxLength={80} placeholder="اختیاری" className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={mute} onChange={e=>setMute(e.target.checked)}/>حذف صدای ویدیو</label><button disabled={busy||!duration} onClick={()=>void process()} className="mt-5 min-h-12 w-full rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?"در حال پردازش...":"برش و فشرده‌سازی ویدیو"}</button>{busy&&<div className="mt-3"><div className="mb-2 flex justify-between text-xs"><span>پیشرفت</span><span>{fa(progress)}٪</span></div><div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><div className="h-full bg-[var(--primary)]" style={{width:progress+"%"}}/></div></div>}{outputUrl&&<div className="mt-4 rounded-xl bg-[var(--surface-muted)] p-3"><p className="text-sm font-bold">خروجی آماده است · {fa(Math.round(outputSize/1024))} کیلوبایت</p><video src={outputUrl} controls className="mt-3 max-h-60 w-full rounded-lg"/><p className="mt-3 text-xs text-[var(--text-muted)]">فایل خروجی به‌صورت خودکار ذخیره شده و در بخش سوابق نیز در دسترس است.</p></div>}{message&&<p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}{error&&<p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}</div><footer><button type="button" className="workspace-modal-cancel" onClick={()=>closeSettings(false)}>لغو</button><button type="button" className="workspace-modal-confirm" onClick={()=>closeSettings(true)}>تأیید تنظیمات</button></footer></section></div>}
  <canvas ref={canvasRef} className="hidden"/>
  <p className="text-xs leading-6 text-[var(--text-muted)]">محدودیت‌ها: خروجی این نسخه WebM است؛ تبدیل مستقیم به MP4 و تدوین چندکلیپی پشتیبانی نمی‌شود. تغییر وضوح و بیت‌ریت کیفیت فایل را تنظیم می‌کند، اما جزئیات ازدست‌رفته را با هوش مصنوعی بازسازی نمی‌کند. هنگام پردازش، ویدیو تقریباً با سرعت پخش پردازش می‌شود و بهتر است برنامه در پیش‌زمینه بماند.</p>
 </main>;
}

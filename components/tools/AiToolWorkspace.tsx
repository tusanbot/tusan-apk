"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, Copy, Download, FileAudio, LoaderCircle, Mic, Play, Sparkles, Upload, Volume2, Wifi, Settings2, X } from "lucide-react";
import type { ToolEntry } from "@/lib/tool-catalog";
import { getAppSupabase } from "@/lib/supabase/client";
import { VoiceRecorder } from "capacitor-voice-recorder";
import { Capacitor } from "@capacitor/core";
import { saveOutputFile } from "@/lib/tool-history";

type Result = { error?: string; models?: string[]; content?: string; text?: string; audioBase64?: string; contentType?: string; model?: string; groq?: { configured?: boolean }; ditfaSpeech?: { configured?: boolean }; };

function normalizePersianSpeechText(value: string) {
  return value.normalize("NFC").replace(/[يى]/g, "ی").replace(/ك/g, "ک").replace(/[\u00a0\u2009\u202f]/g, " ").replace(/[ \t]+([،؛؟.!:])/g, "$1").replace(/([،؛؟.!:])(?=\S)/g, "$1 ").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

async function gatewayErrorMessage(error: unknown, fallback: string): Promise<string> {
 if(error&&typeof error==="object"&&"context" in error){const context=(error as {context?:unknown}).context;if(context instanceof Response){try{const payload=await context.clone().json() as Result;if(typeof payload.error==="string"&&payload.error.trim())return payload.error;}catch{/* use SDK fallback */}}}
 return error instanceof Error?error.message:fallback;
}

const instructions: Record<string, string> = {
  "official-letter-ai": "نقش کارشناس مکاتبات اداری فارسی را داری. بر اساس اطلاعات کاربر نامه‌ای رسمی، دقیق، مؤدبانه و آماده استفاده بنویس. اگر اطلاعات ضروری کم است، با جای‌خالی مشخص کن و چیزی را جعل نکن.",
  "thesis-idea-ai": "نقش مشاور پژوهش دانشگاهی را داری. ایده‌های پژوهشی نو، قابل اجرا و محدود ارائه بده؛ برای هر ایده عنوان، مسئله، پرسش اصلی، روش پیشنهادی، جامعه/داده و کلیدواژه‌ها را مشخص کن. ادعای منبع یا مقاله ساختگی نکن.",
  "writing-correction-ai": "متن فارسی کاربر را از نظر املا، دستور، نشانه‌گذاری، انسجام و روانی اصلاح کن. معنای متن و لحن نویسنده را حفظ کن. ابتدا نسخه اصلاح‌شده را بده و در صورت نیاز تغییرات مهم را کوتاه فهرست کن.",
  "ai-documents": "نقش تحلیلگر اسناد را داری. متن ارائه‌شده را ساختاریافته خلاصه کن، نکات کلیدی، تاریخ‌ها، تعهدات، اعداد و ابهام‌ها را جدا کن و فقط بر اساس محتوای سند پاسخ بده. اگر پاسخ در سند نیست، صریح بگو.",
  "ai-study": "نقش معلم خصوصی صبور و دقیق را داری. مسئله را مرحله‌به‌مرحله حل کن، دلیل هر مرحله را توضیح بده، از پرش در محاسبات خودداری کن و در پایان یک جمع‌بندی کوتاه و یک تمرین مشابه ارائه کن.",
  "ai-prompt": "نقش مهندس پرامپت را داری. ایده خام کاربر را به یک پرامپت روشن، دقیق و قابل اجرا تبدیل کن؛ هدف، زمینه، ورودی‌ها، محدودیت‌ها، قالب خروجی و معیار کیفیت را مشخص کن. اگر لازم است نسخه کوتاه و حرفه‌ای هم بده.",
};

export default function AiToolWorkspace({ tool }: { tool: ToolEntry }) {
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("");
  const [input, setInput] = useState("");
  const [letterRecipient, setLetterRecipient] = useState("");
  const [letterSender, setLetterSender] = useState("");
  const [letterSubject, setLetterSubject] = useState("");
  const [letterType, setLetterType] = useState("درخواست");
  const [letterTone, setLetterTone] = useState("رسمی و محترمانه");
  const [researchField, setResearchField] = useState("");
  const [researchLevel, setResearchLevel] = useState("کارشناسی ارشد");
  const [researchInterests, setResearchInterests] = useState("");
  const [researchMethod, setResearchMethod] = useState("پیشنهاد روش مناسب");
  const [researchConstraints, setResearchConstraints] = useState("");
  const [correctionTone, setCorrectionTone] = useState("حفظ لحن فعلی");
  const [correctionScope, setCorrectionScope] = useState("اصلاح کامل املا، دستور و نشانه‌گذاری");
  const [documentTask, setDocumentTask] = useState("خلاصه‌سازی ساختاریافته");
  const [documentFocus, setDocumentFocus] = useState("");
  const [studySubject, setStudySubject] = useState("");
  const [studyLevel, setStudyLevel] = useState("متوسطه");
  const [studyStyle, setStudyStyle] = useState("توضیح مرحله‌به‌مرحله");
  const [promptGoal, setPromptGoal] = useState("");
  const [promptPlatform, setPromptPlatform] = useState("مدل زبانی عمومی");
  const [promptFormat, setPromptFormat] = useState("ساختاریافته");
  const [promptConstraints, setPromptConstraints] = useState("");
  const [output, setOutput] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [extractingDocument, setExtractingDocument] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [recordedAudioUrl, setRecordedAudioUrl] = useState("");
  const [ditfaSpeechConfigured, setDitfaSpeechConfigured] = useState(false);
  const [speechProvider, setSpeechProvider] = useState<"ditfa" | "groq" | "">("");
  const [groqSpeechConfigured, setGroqSpeechConfigured] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [nativeRecording, setNativeRecording] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [liveSessionStarted, setLiveSessionStarted] = useState(false);
  const [liveProcessing, setLiveProcessing] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const liveModeRef = useRef(false);
  const nativeChunkFinishingRef = useRef(false);
  const nativeStopRequestedRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const nativeLiveModeRef = useRef(false);
  const recorderStreamRef = useRef<MediaStream | null>(null);
  const recorderChunksRef = useRef<Blob[]>([]);
  const liveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveTranscriptRef = useRef("");
  const transcriptionCorrectedRef = useRef(false);
  const [modelSettingsOpen,setModelSettingsOpen]=useState(false);
  const [savedModel,setSavedModel]=useState("");
  function openModelSettings(){setSavedModel(model);setModelSettingsOpen(true)}
  function closeModelSettings(commit:boolean){if(!commit)setModel(savedModel);setModelSettingsOpen(false)}
  useEffect(()=>{if(!modelSettingsOpen)return;const old=document.body.style.overflow;document.body.style.overflow="hidden";const key=(e:KeyboardEvent)=>{if(e.key==="Escape")closeModelSettings(false)};window.addEventListener("keydown",key);return()=>{document.body.style.overflow=old;window.removeEventListener("keydown",key)}},[modelSettingsOpen,savedModel]);

  const supabase = getAppSupabase();
  const chatModels = useMemo(() => models.filter((id) => !/(whisper|tts|orpheus|prompt-guard)/i.test(id)), [models]);

  useEffect(() => {
    let active = true;
    if (!supabase) { setNotice("اتصال به سرویس حساب کاربری پیکربندی نشده است."); return; }
    if (tool.id === "speech-to-text" || tool.id === "text-to-speech-ai") {
      supabase.functions.invoke("ai-gateway", { body: { action: "provider_status" } }).then(async ({ data, error }) => {
        if (!active) return;
        const result = (data ?? {}) as Result;
        const groqConfigured = !error && result.groq?.configured === true;
        const ditfaConfigured = !error && result.ditfaSpeech?.configured === true;
        setGroqSpeechConfigured(groqConfigured);
        setDitfaSpeechConfigured(ditfaConfigured);
        const configured = tool.id === "speech-to-text" ? groqConfigured : ditfaConfigured;
        setSpeechProvider(tool.id === "speech-to-text" && groqConfigured ? "groq" : tool.id === "text-to-speech-ai" && ditfaConfigured ? "ditfa" : "");
        if (groqConfigured) {
          try {
            const modelResult = await supabase.functions.invoke("ai-gateway", { body: { action: "models" } });
            const available = Array.isArray((modelResult.data as Result | null)?.models) ? (modelResult.data as Result).models ?? [] : [];
            const firstChat = available.find(id => !/(whisper|tts|orpheus|prompt-guard)/i.test(id));
            if (active && firstChat) { setModels(available); setModel(firstChat); }
            else if (active) setNotice("مدل اصلاح املایی Groq در دسترس نیست؛ تبدیل گفتار یا صوت با اصلاح فاصله‌گذاری پایه ادامه می‌یابد.");
          } catch {
            if (active) setNotice("مدل اصلاح املایی Groq در دسترس نیست؛ تبدیل صوت با اصلاح فاصله‌گذاری پایه انجام می‌شود.");
          }
        }
        if (!configured) setNotice(tool.id === "speech-to-text" ? "برای استفاده از تبدیل گفتار، ابتدا کلید Groq را در پروفایل هوش مصنوعی ثبت کنید." : "برای استفاده از تبدیل متن به صوت فارسی، کلید Ditfa را در پروفایل هوش مصنوعی ثبت کنید.");
      });
      return () => { active = false; };
    }
    supabase.functions.invoke("ai-gateway", { body: { action: "models" } }).then(({ data, error }) => {
      if (!active) return;
      const result = (data ?? {}) as Result;
      if (error || result.error) setNotice(result.error || "برای دریافت مدل‌ها وارد پروفایل شوید و کلید Groq را ثبت کنید.");
      else {
        const available = Array.isArray(result.models) ? result.models : [];
        setModels(available);
        const firstChat = available.find((id) => !/(whisper|tts|orpheus|prompt-guard)/i.test(id));
        setModel(firstChat ?? "");
      }
    });
    return () => { active = false; };
  }, [supabase, tool.id]);

  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);
  useEffect(() => {
    if (!file) { setRecordedAudioUrl(""); return; }
    const url = URL.createObjectURL(file);
    setRecordedAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => () => { if (liveTimerRef.current) clearTimeout(liveTimerRef.current); if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop(); recorderStreamRef.current?.getTracks().forEach(track => track.stop()); }, []);

  function buildPrompt() {
    const source = input.trim();
    const lines: string[] = [];
    switch (tool.id) {
      case "official-letter-ai":
        lines.push("نوع نامه: " + letterType, "گیرنده: " + (letterRecipient || "مشخص نشده"), "فرستنده: " + (letterSender || "مشخص نشده"), "موضوع: " + (letterSubject || "با توجه به شرح درخواست تعیین شود"), "لحن: " + letterTone, "شرح درخواست و اطلاعات واقعی:", source, "نامه را با موضوع، متن، درخواست روشن، پایان‌بندی و محل امضا آماده کن. اطلاعات نامعلوم را داخل کروشه مشخص کن.");
        break;
      case "thesis-idea-ai":
        lines.push("رشته/حوزه: " + researchField, "مقطع: " + researchLevel, "علاقه‌مندی‌ها: " + researchInterests, "روش ترجیحی: " + researchMethod, "محدودیت‌ها: " + researchConstraints, "شرح بیشتر: " + source, "حداقل ۵ موضوع محدود و قابل اجرا پیشنهاد بده و برای هرکدام مسئله، پرسش، نوآوری احتمالی، روش، داده موردنیاز و ریسک اجرا را بنویس. منبع ساختگی نده.");
        break;
      case "writing-correction-ai":
        lines.push("دامنه اصلاح: " + correctionScope, "لحن خروجی: " + correctionTone, "متن برای اصلاح:", source, "ابتدا نسخه نهایی را کامل ارائه کن؛ سپس تغییرات مهم را خلاصه کن.");
        break;
      case "ai-documents":
        lines.push("نوع تحلیل: " + documentTask, "تمرکز ویژه: " + (documentFocus || "تمام نکات مهم"), "متن سند:", source, "اطلاعات را فقط از متن استخراج کن، موارد ناموجود را حدس نزن و اعداد/تاریخ‌ها/تعهدات را دقیق نقل کن.");
        break;
      case "ai-study":
        lines.push("درس یا موضوع: " + studySubject, "سطح آموزشی: " + studyLevel, "سبک آموزش: " + studyStyle, "سؤال یا مبحث:", source, "راه‌حل را متناسب با سطح مخاطب مرحله‌به‌مرحله توضیح بده و در پایان پاسخ نهایی و یک تمرین مشابه ارائه کن.");
        break;
      case "ai-prompt":
        lines.push("هدف پرامپت: " + (promptGoal || source), "پلتفرم مقصد: " + promptPlatform, "قالب خروجی مطلوب: " + promptFormat, "محدودیت‌ها: " + promptConstraints, "زمینه و جزئیات تکمیلی: " + source, "یک پرامپت کامل با نقش، هدف، زمینه، ورودی‌ها، مراحل، محدودیت‌ها و قالب خروجی بساز.");
        break;
      default:
        return source;
    }
    return lines.join("\n");
  }

  async function extractDocument() {
    if (!documentFile) return;
    if(documentFile.size>25*1024*1024){setNotice("حجم سند نباید بیشتر از ۲۵ مگابایت باشد.");return;}
    setExtractingDocument(true); setNotice("");
    try {
      const ext = documentFile.name.toLowerCase().split(".").pop();
      let extracted = "";
      if (ext === "txt" || documentFile.type === "text/plain") {
        extracted = await documentFile.text();
      } else if (ext === "pdf" || documentFile.type === "application/pdf") {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
        const pdf = await pdfjs.getDocument({ data: await documentFile.arrayBuffer() }).promise;
        try {
          if (pdf.numPages > 100) throw new Error("فایل PDF بیش از ۱۰۰ صفحه دارد. لطفاً نسخه کوتاه‌تری انتخاب کنید.");
          const pages: string[] = [];
          for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
            const page = await pdf.getPage(pageNo);
            try {
              const content = await page.getTextContent();
              pages.push(content.items.map(item => "str" in item ? item.str : "").join(" "));
            } finally { page.cleanup(); }
          }
          extracted = pages.join("\n\n");
        } finally { await pdf.destroy(); }
      } else {
        throw new Error("در حال حاضر فایل‌های PDF و TXT پشتیبانی می‌شوند. فایل Word را ابتدا به PDF یا TXT تبدیل کنید.");
      }
      if (!extracted.trim()) throw new Error("متنی از فایل استخراج نشد؛ ممکن است PDF اسکن‌شده باشد. برای آن از ابزار OCR استفاده کنید.");
      setInput(extracted.slice(0, 30000));
      setNotice(extracted.length > 30000 ? "متن استخراج شد؛ به دلیل محدودیت درخواست، فقط ۳۰ هزار نویسه نخست بارگذاری شد." : "متن فایل استخراج و در کادر تحلیل قرار گرفت.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "استخراج متن فایل ناموفق بود.");
    } finally { setExtractingDocument(false); }
  }

  async function runText() {
    const prompt = buildPrompt();
    if (!supabase || !prompt.trim()) return;
    if(prompt.length>30000){setNotice("متن نهایی درخواست از سقف ۳۰ هزار نویسه بیشتر است؛ متن یا جزئیات فرم را کوتاه‌تر کنید.");return;}
    setBusy(true); setNotice(""); setOutput("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { action: "chat", model, messages: [
          { role: "system", content: instructions[tool.id] ?? "به فارسی دقیق، روشن و کاربردی پاسخ بده." },
          { role: "user", content: prompt },
        ], maxTokens: 2400 },
      });
      const result = (data ?? {}) as Result;
      if (error || result.error) throw new Error(result.error || error?.message || "درخواست ناموفق بود.");
      setOutput(result.content ?? "پاسخی دریافت نشد.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "ارتباط با هوش مصنوعی ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function getAudioDuration(file:File):Promise<number|null> {
    const url=URL.createObjectURL(file);
    try {
      return await new Promise<number|null>(resolve=>{
        const audio=new Audio();
        let timer:number|undefined;
        const finish=(duration:number|null)=>{if(timer!==undefined)window.clearTimeout(timer);audio.onloadedmetadata=null;audio.onerror=null;audio.removeAttribute("src");audio.load();resolve(duration);};
        audio.preload="metadata";
        audio.onloadedmetadata=()=>finish(Number.isFinite(audio.duration)?audio.duration:null);
        audio.onerror=()=>finish(null);
        timer=window.setTimeout(()=>finish(null),10000);
        audio.src=url;
      });
    } finally { URL.revokeObjectURL(url); }
  }

  async function transcribeAudioBlob(blob: Blob, filename: string, append = false) {
    if (!supabase || speechProvider !== "groq") throw new Error("اتصال Groq آماده نیست.");
    if (blob.size < 1 || blob.size > 24 * 1024 * 1024) throw new Error("حجم فایل صوتی باید کمتر از ۲۴ مگابایت باشد.");
    const form = new FormData();
    form.append("action", "transcribe");
    form.append("model", "whisper-large-v3-turbo");
    form.append("language", "fa");
    if (append && liveTranscriptRef.current) form.append("prompt", liveTranscriptRef.current.slice(-700));
    form.append("file", new File([blob], filename, { type: blob.type || "audio/webm" }), filename);
    const { data, error } = await supabase.functions.invoke("ai-gateway", { body: form });
    const result = (data ?? {}) as Result;
    if (error || result.error) throw new Error(result.error || await gatewayErrorMessage(error, "تبدیل گفتار انجام نشد."));
    const rawText = (result.text ?? "").trim();
    let text = normalizePersianSpeechText(rawText);
    if (rawText !== text) transcriptionCorrectedRef.current = true;
    if (text && groqSpeechConfigured && model) {
      try {
        const correction = await supabase.functions.invoke("ai-gateway", {
          body: {
            action: "chat",
            model,
            temperature: 0.1,
            maxTokens: Math.min(1800, Math.max(300, text.length * 2)),
            messages: [
              { role: "system", content: "متن زیر خروجی خام تشخیص گفتار فارسی است. فقط غلط‌های املایی کاملاً روشن، فاصله‌گذاری، نیم‌فاصله و نشانه‌گذاری را اصلاح کن. واژه‌ها را با مترادف جایگزین نکن، جمله‌ها را بازنویسی یا خلاصه نکن و ترتیب گفتار را تغییر نده. اگر واژه یا عبارت مبهم است، همان شکل خام را حفظ کن. نام اشخاص و مکان‌ها، اعداد و محتوای گفته‌شده باید دقیقاً حفظ شوند. هیچ کلمه یا جمله‌ای اضافه نکن؛ فقط متن اصلاح‌شده را برگردان." },
              { role: "user", content: text }
            ]
          },
        });
        const corrected = (correction.data as Result | null)?.content?.trim();
        if (!correction.error && corrected) {
          const normalized = normalizePersianSpeechText(corrected);
          if (normalized !== text) transcriptionCorrectedRef.current = true;
          text = normalized;
        }
      } catch { /* Keep the normalized Whisper transcript if correction is unavailable. */ }
    }
    if (text) {
      if (append) {
        liveTranscriptRef.current = [liveTranscriptRef.current, text].filter(Boolean).join(" ").trim();
        setOutput(liveTranscriptRef.current);
      } else setOutput(text);
    }
    return text;
  }

  async function transcribe() {
    if (!supabase || !file || !speechProvider) return;
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    const allowed = ["wav", "mp3", "m4a", "ogg", "webm", "flac", "mp4", "mpeg", "mpga"].includes(ext);
    if (!allowed || file.size < 1 || file.size > 24 * 1024 * 1024) {
      setNotice("فرمت مجاز: WAV، MP3، M4A، OGG، WEBM، FLAC یا MP4؛ حداکثر حجم ۲۴ مگابایت.");
      return;
    }
    setBusy(true); setNotice(""); setOutput(""); transcriptionCorrectedRef.current = false;
    try {
      const text = await transcribeAudioBlob(file, file.name, false);
      if (text) setNotice("تبدیل انجام شد. متن را بررسی و در صورت نیاز ویرایش کنید؛ برای ذخیره، از دکمه «ذخیره متن» استفاده کنید." + (transcriptionCorrectedRef.current ? " املا، فاصله‌گذاری و نیم‌فاصله نیز بازبینی شد." : ""));
      else setNotice("از فایل صوتی متن قابل تشخیصی دریافت نشد؛ کیفیت صدا یا فایل را بررسی کنید.");
    } catch (error) { setNotice(await gatewayErrorMessage(error, "تبدیل گفتار ناموفق بود.")); }
    finally { setBusy(false); }
  }

  function createRecorder(stream: MediaStream, live: boolean) {
    const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(type => MediaRecorder.isTypeSupported(type));
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    recorderChunksRef.current = [];
    recorder.ondataavailable = event => { if (event.data.size) recorderChunksRef.current.push(event.data); };
    recorder.onstop = async () => {
      const type = recorder.mimeType || "audio/webm";
      const ext = type.includes("mp4") ? "m4a" : "webm";
      const blob = new Blob(recorderChunksRef.current, { type });
      if (live) {
        if (blob.size) {
          setLiveProcessing(true); setLiveStatus("در حال تبدیل گفتار به متن…");
          try { const transcript = await transcribeAudioBlob(blob, `live-recording.${ext}`, true); setLiveStatus(transcript ? "متن گفتار دریافت شد؛ ضبط ادامه دارد." : "در این بخش گفتار قابل تشخیصی دریافت نشد؛ ضبط ادامه دارد."); }
          catch (error) { setNotice(error instanceof Error ? error.message : "پردازش بخش زنده ناموفق بود."); setLiveStatus("پردازش این بخش ناموفق بود؛ ضبط ادامه دارد."); }
          finally { setLiveProcessing(false); }
        } else setLiveStatus("از این بخش صدای قابل پردازشی دریافت نشد.");
        if (liveModeRef.current && recorderStreamRef.current?.active) createRecorder(stream, true);
        else {
          stream.getTracks().forEach(track => track.stop());
          recorderStreamRef.current = null;
          setIsRecording(false);
          setLiveMode(false);
          setLiveSessionStarted(false);
          if (liveTranscriptRef.current) {
            setNotice("تبدیل زنده متوقف شد و متن نهایی در همین صفحه آماده و قابل ویرایش است. برای نگهداری آن، از دکمه «ذخیره متن» استفاده کنید." + (transcriptionCorrectedRef.current ? " املا و فاصله‌گذاری نیز بازبینی شد." : ""));
          }
        }
      } else {
        if (blob.size) {
          setFile(new File([blob], `recording.${ext}`, { type }));
          setNotice("ضبط صدا آماده شد؛ برای تبدیل آن به متن، دکمه تبدیل را بزنید.");
        }
        stream.getTracks().forEach(track => track.stop());
        recorderStreamRef.current = null;
        setIsRecording(false);
      }
    };
    recorderRef.current = recorder;
    recorder.start();
    if (live) liveTimerRef.current = setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, 10000);
  }

  async function startNativeLiveChunk() {
    await VoiceRecorder.startRecording();
    setLiveStatus("در حال ضبط… متن پس از پردازش اولین بخش در همین پنجره نمایش داده می‌شود.");
    liveTimerRef.current = setTimeout(() => { void finishNativeLiveChunk(true); }, 10000);
  }

  async function finishNativeLiveChunk(restart: boolean) {
    if (nativeChunkFinishingRef.current) {
      if (!restart) {
        nativeStopRequestedRef.current = true;
        liveModeRef.current = false;
        setLiveMode(false);
        setLiveStatus("درخواست توقف ثبت شد؛ پس از پایان پردازش همین بخش، ضبط متوقف می‌شود.");
      }
      return;
    }
    nativeChunkFinishingRef.current = true;
    if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
    liveTimerRef.current = null;
    setLiveProcessing(true); setLiveStatus("در حال ارسال صدای ضبط‌شده به Groq و دریافت متن…");
    try {
      const result = await VoiceRecorder.stopRecording();
      const value = result.value as { recordDataBase64?: string; mimeType?: string };
      if (!value.recordDataBase64) throw new Error("از میکروفون داده صوتی دریافت نشد؛ ضبط را دوباره شروع کنید.");
      const binary = atob(value.recordDataBase64);
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      const mimeType = value.mimeType || "audio/mp4";
      const transcript = await transcribeAudioBlob(new Blob([bytes], { type: mimeType }), "live-recording.m4a", true);
      setLiveStatus(transcript ? "متن گفتار دریافت شد." : "این بخش ضبط شد اما گفتار قابل تشخیصی در آن پیدا نشد.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "پردازش بخش زنده ناموفق بود.";
      setNotice(message); setLiveStatus("تبدیل این بخش ناموفق بود: " + message);
    } finally {
      setLiveProcessing(false); nativeChunkFinishingRef.current = false;
    }
    if (restart && liveModeRef.current && !nativeStopRequestedRef.current) {
      try { await startNativeLiveChunk(); }
      catch (error) { liveModeRef.current = false; nativeLiveModeRef.current = false; setNativeRecording(false); setLiveMode(false); setIsRecording(false); setLiveStatus("ادامه ضبط ناموفق بود."); setNotice(error instanceof Error ? error.message : "ادامه ضبط زنده ناموفق بود."); }
    } else {
      nativeLiveModeRef.current = false; nativeStopRequestedRef.current = false; setNativeRecording(false); setLiveMode(false); setIsRecording(false); setLiveSessionStarted(false);
      setLiveStatus(liveTranscriptRef.current ? "ضبط متوقف شد؛ متن نهایی در کادر زیر قابل ویرایش و ذخیره است." : "ضبط متوقف شد اما متنی دریافت نشد. پیام خطا یا کیفیت صدای ضبط‌شده را بررسی کنید.");
      if (liveTranscriptRef.current) setNotice("تبدیل زنده متوقف شد؛ متن نهایی در همین صفحه قابل ویرایش و ذخیره است.");
    }
  }

  async function startRecording(live = false) {
    try {
      const permission = await VoiceRecorder.requestAudioRecordingPermission();
      if (!permission.value) {
        setNotice("مجوز میکروفون از طریق سیستم‌عامل تأیید نشد. مجوز برنامه را در تنظیمات Android بررسی کنید.");
        return;
      }
      setFile(null);
      setOutput("");
      setLiveSessionStarted(live);
      setLiveStatus(live ? "در حال آماده‌سازی میکروفون…" : "");
      nativeStopRequestedRef.current = false;
      if (live && Capacitor.isNativePlatform()) {
        liveTranscriptRef.current = "";
        liveModeRef.current = true;
        nativeLiveModeRef.current = true;
        setLiveMode(true); setNativeRecording(true);
        await startNativeLiveChunk();
        setIsRecording(true);
        setNotice("تبدیل زنده فعال شد؛ ضبط بومی Android هر ۱۰ ثانیه به Groq ارسال می‌شود.");
        setLiveStatus("در حال ضبط…");
        return;
      }
      if (!live) {
        await VoiceRecorder.startRecording();
        setNativeRecording(true);
        setIsRecording(true);
        setNotice("ضبط صدا شروع شد.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setNotice("تبدیل زنده در این دستگاه پشتیبانی نمی‌شود؛ از ضبط معمولی استفاده کنید.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      recorderStreamRef.current = stream;
      setNotice("تبدیل زنده فعال شد؛ متن هر بخش پس از پردازش در پنجره زنده نمایش داده می‌شود.");
      setLiveStatus("در حال ضبط…");
      liveTranscriptRef.current = "";
      liveModeRef.current = true;
      setLiveMode(true);
      setIsRecording(true);
      createRecorder(stream, true);
    } catch (error) {
      liveModeRef.current = false;
      nativeLiveModeRef.current = false;
      nativeStopRequestedRef.current = false;
      recorderStreamRef.current?.getTracks().forEach(track => track.stop());
      recorderStreamRef.current = null;
      setNativeRecording(false);
      setLiveMode(false);
      setIsRecording(false);
      setLiveSessionStarted(false);
      const name = error instanceof Error ? error.name : "";
      const message = error instanceof Error ? error.message : "";
      setNotice(name === "NotAllowedError" || /MISSING_PERMISSION|PERMISSION_DENIED/i.test(message)
        ? "مجوز میکروفون توسط Android یا مرورگر رد شد. از تنظیمات برنامه، دسترسی میکروفون را روی «هنگام استفاده از برنامه» قرار دهید و دوباره تلاش کنید."
        : /MICROPHONE_BEING_USED|MICROPHONE_IN_USE/i.test(message)
          ? "میکروفون در برنامه دیگری در حال استفاده است؛ آن برنامه را ببندید و دوباره تلاش کنید."
          : "راه‌اندازی میکروفون ناموفق بود. یک‌بار مجوز را بررسی کنید و در صورت ادامه مشکل، ضبط را پس از بستن برنامه‌های تماس امتحان کنید.");
    }
  }

  async function stopRecording() {
    liveModeRef.current = false;
    setLiveMode(false);
    if (nativeLiveModeRef.current) {
      await finishNativeLiveChunk(false);
      return;
    }
    if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
    liveTimerRef.current = null;
    if (nativeRecording) {
      try {
        const result = await VoiceRecorder.stopRecording();
        const value = result.value as { recordDataBase64?: string; mimeType?: string; msDuration?: number };
        if (!value.recordDataBase64) throw new Error("empty_recording");
        const binary = atob(value.recordDataBase64);
        const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
        const mimeType = value.mimeType || "audio/mp4";
        const ext = mimeType.includes("webm") ? "webm" : mimeType.includes("wav") ? "wav" : "m4a";
        const recordedBlob = new Blob([bytes], { type: mimeType });
        setFile(new File([recordedBlob], "recording." + ext, { type: mimeType }));
        setNotice("ضبط صدا آماده پخش و بررسی است. پس از شنیدن فایل، دکمه «تبدیل گفتار به متن» را بزنید.");
      } catch {
        setNotice("دریافت فایل ضبط‌شده ناموفق بود؛ دوباره ضبط کنید.");
      } finally {
        setNativeRecording(false);
        setIsRecording(false);
      }
      return;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else {
      recorderStreamRef.current?.getTracks().forEach(track => track.stop());
      recorderStreamRef.current = null;
      setIsRecording(false);
    }
    if (liveTranscriptRef.current) setNotice("ضبط زنده متوقف شد؛ متن نهایی در پایین آماده است.");
  }

  async function copyOutput() {
    try {
      if(!navigator.clipboard?.writeText)throw new Error("clipboard");
      await navigator.clipboard.writeText(output);
      setNotice("پاسخ کپی شد.");
    } catch { setNotice("کپی خودکار در این مرورگر در دسترس نیست؛ متن پاسخ را انتخاب و کپی کنید."); }
  }

  async function saveAudioOutput() {
    if (!audioUrl) return;
    try {
      const blob = await (await fetch(audioUrl)).blob();
      const ext = blob.type.includes("wav") ? "wav" : blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "mp3";
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: "tusan-speech." + ext, blob });
      setNotice(saved.message + " مسیر ذخیره‌سازی: " + saved.location);
    } catch { setNotice("ذخیره فایل صوتی ناموفق بود."); }
  }

  async function saveTextOutput() {
    if (!output) return;
    try {
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: isStt ? "tusan-transcription.txt" : "tusan-ai-output.txt", blob: new Blob([output], { type: "text/plain;charset=utf-8" }) });
      setNotice(saved.message + " مسیر ذخیره‌سازی: " + saved.location);
    } catch { setNotice("ذخیره متن خروجی ناموفق بود."); }
  }

  async function synthesize() {
    if (!supabase || !input.trim() || !speechProvider) return;
    setBusy(true); setNotice(""); setOutput("");
    try {
      // Send exactly the normalized user input to TTS; no LLM rewrite or explanatory text.
      const spokenText = normalizePersianSpeechText(input);
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { action: "ditfa_speech", input: spokenText },
      });
      const result = (data ?? {}) as Result;
      if (error || result.error || !result.audioBase64) throw new Error(result.error || error?.message || "تولید صوت انجام نشد.");
      const binary = atob(result.audioBase64);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const contentType = result.contentType || "audio/mpeg";
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: contentType });
      setAudioUrl(URL.createObjectURL(blob));
      setOutput("متن نهایی برای خوانش:\n" + spokenText + "\n\nفایل صوتی آماده شد. می‌توانید آن را پخش یا ذخیره کنید.");
      setNotice("فقط متن واردشده شما به سرویس گفتار ارسال شد و هیچ توضیح اضافه‌ای به متن یا صوت افزوده نمی‌شود.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "تولید صوت ناموفق بود."); }
    finally { setBusy(false); }
  }

  const isStt = tool.id === "speech-to-text";
  const isTts = tool.id === "text-to-speech-ai";
  const isSpeechTool = isStt || isTts;
  const isDocs = tool.id === "ai-documents";
  const isLetter = tool.id === "official-letter-ai";
  const isThesis = tool.id === "thesis-idea-ai";
  const isCorrection = tool.id === "writing-correction-ai";
  const isStudy = tool.id === "ai-study";
  const isPrompt = tool.id === "ai-prompt";
  const hasModels = isStt ? groqSpeechConfigured : isTts ? ditfaSpeechConfigured : chatModels.length > 0;
  const options = chatModels;

  return <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-20 pt-6 sm:px-6">
    <header className="tool-workspace-hero mb-6 rounded-3xl bg-[#082337] p-4 text-white sm:p-6">
      <div className="flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><Link href="/tools" aria-label="بازگشت به ابزارها" className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white"><ArrowRight size={18}/></Link><span className="workspace-ai-mark rounded-2xl bg-white/10 p-3">{isStt ? <Mic size={26}/> : isTts ? <Volume2 size={26}/> : <Bot size={26}/>}</span><span className="flex items-center gap-1 rounded-full bg-sky-400/15 px-3 py-1 text-xs font-bold text-sky-100"><Wifi size={13}/>{isStt ? "تبدیل گفتار با Groq Whisper" : isTts ? "تبدیل متن به صوت با Ditfa" : "پردازش آنلاین با Groq"}</span></div>
      <h1 className="min-w-0 truncate text-xl font-black">{tool.title}</h1></div></div>
      <p className="mt-3 text-sm leading-7 text-slate-300">{tool.description}</p>
    </header>

    <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
      <div className="rounded-xl bg-[var(--surface-muted)] p-3 text-sm leading-7">
        {isStt ? "فایل صوتی فارسی را انتخاب کنید یا با میکروفون ضبط کنید. تبدیل با مدل چندزبانه Groq Whisper انجام می‌شود؛ حداکثر حجم فایل ۲۴ مگابایت." : isTts ? "متن فارسی با مدل Ditfa به گفتار تبدیل می‌شود؛ حداکثر ۴۰۹۶ نویسه در هر درخواست." : "برای استفاده، یک مدل متنی سازگار با Chat Completions از کلید ثبت‌شده Groq انتخاب می‌شود."}
      </div>
      {!hasModels && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
        {isStt ? "کلید Groq هنوز ثبت نشده است." : isTts ? "کلید Ditfa هنوز ثبت نشده است." : "مدل متنی سازگار در کلید Groq پیدا نشد."} ابتدا وارد <Link className="font-black underline" href="/tools/ai-profile">پروفایل هوش مصنوعی</Link> شوید و اتصال مربوط را تنظیم کنید.
      </div>}
      {!isSpeechTool && hasModels && <button type="button" onClick={openModelSettings} className="flex min-h-10 items-center gap-2 self-start rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-sm font-bold"><Settings2 size={16}/>مدل فعال: <span dir="ltr">{model}</span></button>}
      {isStt ? <div className="space-y-3"><label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] p-5 text-center"><FileAudio size={28}/><strong className="mt-2">{file?.name ?? "انتخاب فایل صوتی"}</strong><span className="mt-1 text-xs text-[var(--text-muted)]">WAV · MP3 · M4A · OGG · WEBM · FLAC · MP4 (حداکثر ۲۴ مگابایت)</span><input type="file" accept=".wav,.mp3,.m4a,.ogg,.webm,.flac,.mp4,.mpeg,.mpga,audio/*,video/mp4" className="hidden" onChange={(e) => {setFile(e.target.files?.[0] ?? null);setOutput("");setNotice("");e.currentTarget.value="";}}/></label><div className="grid grid-cols-2 gap-2"><button type="button" disabled={!hasModels||isRecording||busy} onClick={()=>void startRecording(false)} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-sm font-bold disabled:opacity-50"><Mic size={17}/>ضبط صدا</button><button type="button" disabled={!hasModels||isRecording||busy} onClick={()=>void startRecording(true)} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 text-sm font-bold text-white disabled:opacity-50"><Wifi size={17}/>تبدیل زنده</button></div>{isRecording&&<div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900"><span className="flex items-center gap-2 font-bold"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-600"/>{liveMode?"در حال تبدیل زنده":"در حال ضبط صدا"}</span><button type="button" onClick={stopRecording} className="rounded-lg bg-rose-600 px-4 py-2 font-bold text-white">توقف</button></div>}{file&&recordedAudioUrl&&<div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3"><div className="flex items-center justify-between gap-2"><strong className="text-sm">پیش‌نمایش صدای ضبط‌شده</strong><span className="text-xs text-[var(--text-muted)]">{(file.size/1024).toFixed(0)} KB</span></div><audio controls preload="metadata" src={recordedAudioUrl} className="w-full"/><p className="text-xs leading-6 text-[var(--text-muted)]">ابتدا صدای ضبط‌شده را پخش و بررسی کنید؛ سپس تبدیل را اجرا کنید. فایل بدون درخواست شما دانلود یا ذخیره نمی‌شود.</p></div>}{liveSessionStarted&&<section className="space-y-2 rounded-2xl border border-[var(--primary)]/40 bg-[var(--surface-muted)] p-3" aria-live="polite"><div className="flex items-center justify-between gap-2"><strong className="text-sm">متن تبدیل زنده</strong><span className="text-xs font-bold text-[var(--primary)]">{liveProcessing?"در حال پردازش":liveMode?"در حال ضبط":"متوقف‌شده"}</span></div><p className="text-xs leading-6 text-[var(--text-muted)]">{liveStatus || "متن تشخیص‌داده‌شده در این کادر قرار می‌گیرد."}</p><textarea aria-label="متن زنده گفتار؛ قابل ویرایش" value={output} onChange={e=>{setOutput(e.target.value);liveTranscriptRef.current=e.target.value;}} rows={7} placeholder="پس از تشخیص اولین بخش گفتار، متن واقعی اینجا نمایش داده می‌شود…" className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm leading-8 outline-none focus:border-[var(--primary)]"/>{output&&<div className="flex flex-wrap gap-2"><button type="button" onClick={()=>void saveTextOutput()} className="rounded-lg bg-[var(--primary)] px-3 py-2 text-xs font-bold text-white">ذخیره متن</button><button type="button" onClick={()=>void copyOutput()} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">کپی متن</button></div>}</section>}</div> :
      <>{isLetter && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">نوع نامه<select value={letterType} onChange={e=>setLetterType(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["درخواست","اعتراض","پیگیری","پاسخ به نامه","معرفی","گزارش","استعفا","تقدیر و تشکر"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">لحن<select value={letterTone} onChange={e=>setLetterTone(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>رسمی و محترمانه</option><option>بسیار رسمی و سازمانی</option><option>کوتاه و مستقیم</option></select></label><label className="block text-sm font-bold">گیرنده نامه<input value={letterRecipient} onChange={e=>setLetterRecipient(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">فرستنده نامه<input value={letterSender} onChange={e=>setLetterSender(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold sm:col-span-2">موضوع نامه<input value={letterSubject} onChange={e=>setLetterSubject(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label></div>}
      {isThesis && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">رشته / حوزه پژوهش<input value={researchField} onChange={e=>setResearchField(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">مقطع<select value={researchLevel} onChange={e=>setResearchLevel(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["کارشناسی","کارشناسی ارشد","دکتری","پژوهش مستقل"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">علاقه‌مندی‌ها<input value={researchInterests} onChange={e=>setResearchInterests(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">روش تحقیق<input value={researchMethod} onChange={e=>setResearchMethod(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold sm:col-span-2">محدودیت‌ها<input value={researchConstraints} onChange={e=>setResearchConstraints(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3" placeholder="داده، زمان، دسترسی و..."/></label></div>}
      {isCorrection && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">دامنه اصلاح<select value={correctionScope} onChange={e=>setCorrectionScope(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>اصلاح کامل املا، دستور و نشانه‌گذاری</option><option>فقط غلط‌های املایی</option><option>بازنویسی و روان‌سازی</option><option>رسمی‌سازی متن</option></select></label><label className="block text-sm font-bold">لحن خروجی<select value={correctionTone} onChange={e=>setCorrectionTone(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>حفظ لحن فعلی</option><option>رسمی</option><option>ساده و روان</option><option>دانشگاهی</option></select></label></div>}
      {isDocs && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">نوع تحلیل<select value={documentTask} onChange={e=>setDocumentTask(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["خلاصه‌سازی ساختاریافته","استخراج تاریخ‌ها و مهلت‌ها","استخراج تعهدات و بندهای مهم","بررسی اعداد و مبالغ","پرسش و پاسخ از متن","شناسایی ابهام‌ها و ریسک‌ها"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">تمرکز ویژه<input value={documentFocus} onChange={e=>setDocumentFocus(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3" placeholder="اختیاری"/></label></div>}
      {isStudy && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">درس / موضوع<input value={studySubject} onChange={e=>setStudySubject(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">سطح آموزشی<select value={studyLevel} onChange={e=>setStudyLevel(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["ابتدایی","متوسطه","کنکور","دانشگاه","پیشرفته"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">سبک توضیح<select value={studyStyle} onChange={e=>setStudyStyle(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>توضیح مرحله‌به‌مرحله</option><option>پاسخ کوتاه و مستقیم</option><option>آموزش از پایه با مثال</option><option>حل تشریحی و اثبات</option></select></label></div>}
      {isPrompt && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">هدف پرامپت<input value={promptGoal} onChange={e=>setPromptGoal(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">پلتفرم مقصد<select value={promptPlatform} onChange={e=>setPromptPlatform(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["مدل زبانی عمومی","ChatGPT","Claude","Gemini","مدل تولید تصویر","مدل تولید ویدیو","ابزار برنامه‌نویسی"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">قالب خروجی<select value={promptFormat} onChange={e=>setPromptFormat(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>ساختاریافته</option><option>JSON</option><option>Markdown</option><option>فهرست مرحله‌ای</option></select></label><label className="block text-sm font-bold">محدودیت‌ها<input value={promptConstraints} onChange={e=>setPromptConstraints(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label></div>}
      {isDocs && <div className="rounded-xl border border-[var(--border)] p-3"><label className="flex cursor-pointer items-center gap-3 text-sm font-bold"><Upload size={19}/>انتخاب سند PDF یا TXT<input type="file" accept=".pdf,.txt,application/pdf,text/plain" className="hidden" onChange={e=>setDocumentFile(e.target.files?.[0]??null)}/></label>{documentFile&&<p className="mt-2 text-xs text-[var(--text-muted)]">{documentFile.name} · {(documentFile.size/1024/1024).toFixed(2)} MB</p>}<button type="button" disabled={!documentFile||extractingDocument} onClick={()=>void extractDocument()} className="mt-3 min-h-10 rounded-lg bg-[var(--surface-muted)] px-3 text-sm font-bold disabled:opacity-50">{extractingDocument?"در حال استخراج...":"استخراج متن فایل و انتقال به کادر تحلیل"}</button></div>}
      <label className="block text-sm font-bold">{isTts ? "متن برای تبدیل به گفتار" : isDocs ? "متن سند یا محتوای استخراج‌شده" : isLetter ? "شرح درخواست و جزئیات واقعی" : isThesis ? "شرح مسئله یا زمینه پژوهش" : isCorrection ? "متن برای اصلاح" : isStudy ? "سؤال یا مبحث درسی" : isPrompt ? "شرح ایده و جزئیات تکمیلی" : "درخواست شما"}<textarea value={input} onChange={(e) => setInput(e.target.value)} rows={isDocs || isCorrection ? 12 : 7} maxLength={isTts ? 4096 : 30000} placeholder={isTts ? "متن موردنظر برای خواندن..." : isDocs ? "متن سند را اینجا جای‌گذاری کنید..." : "اطلاعات و جزئیات را اینجا وارد کنید..."} className="mt-2 w-full rounded-2xl border border-[var(--border)] bg-transparent p-4 leading-8 outline-none focus:border-[var(--primary)]"/></label>
      {!isStt&&<div className="ai-input-meta flex items-center justify-between gap-3 text-[11px] text-[var(--text-muted)]"><span>{isTts?"متن آماده تبدیل به صدا": "هرچه جزئیات دقیق‌تری وارد کنید، نتیجه کاربردی‌تر خواهد بود."}</span><strong dir="ltr">{input.length.toLocaleString("fa-IR")} / {(isTts?4096:30000).toLocaleString("fa-IR")}</strong></div>}
      {isTts && <p className="text-xs leading-6 text-[var(--text-muted)]">صدای پیش‌فرض فارسی Ditfa؛ سقف هر درخواست ۴۰۹۶ نویسه.</p>}</>}
      <button disabled={busy || !hasModels || (isStt ? !file : !(input.trim() || (isPrompt && promptGoal.trim())))} onClick={isStt ? transcribe : isTts ? synthesize : runText} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3 font-black text-white disabled:opacity-50">{busy ? <><LoaderCircle className="animate-spin"/>در حال پردازش...</> : <><Sparkles size={18}/>{isStt ? "تبدیل گفتار به متن" : isTts ? "تولید فایل صوتی" : "اجرای ابزار هوشمند"}</>}</button>
      {notice && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm leading-7 text-amber-950">{notice}</p>}
      {output && !liveSessionStarted && <div className="ai-output-card overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-muted)] p-3"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]"><Bot size={19}/></span><div><h2 className="text-sm font-black">پاسخ هوش مصنوعی</h2><p className="text-[10px] text-[var(--text-muted)]">{output.length.toLocaleString("fa-IR")} نویسه</p></div></div><span className="rounded-full bg-[var(--success)]/10 px-3 py-1 text-[10px] font-bold text-[var(--success)]">آماده</span></div>
        <div className="ai-output-content p-4">{isStt ? <textarea aria-label="متن پیاده‌سازی‌شده؛ قابل ویرایش" value={output} onChange={e=>setOutput(e.target.value)} rows={Math.min(18,Math.max(6,output.split("\\n").length+2))} className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-sm leading-8 outline-none focus:border-[var(--primary)]"/> : <p dir="auto" className="whitespace-pre-wrap break-words text-sm leading-8">{output}</p>}</div>
        {audioUrl && <div className="space-y-3 border-t border-[var(--border)] p-4"><audio controls src={audioUrl} className="w-full"/><button type="button" onClick={()=>void saveAudioOutput()} className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-bold text-white"><Play size={15}/>ذخیره فایل صوتی</button></div>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface-muted)] p-3"><button type="button" onClick={()=>void saveTextOutput()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold"><Download size={15}/>ذخیره متن</button><button type="button" onClick={()=>void copyOutput()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold"><Copy size={15}/>کپی پاسخ</button></div>
      </div>}
    </section>
    <p className="mt-5 text-center text-xs text-[var(--text-muted)]">{isStt ? "تبدیل گفتار با Groq Whisper و کلید شخصی شما انجام می‌شود؛ کلید API در دستگاه یا این صفحه نمایش داده نمی‌شود." : isTts ? "تبدیل متن به صوت فارسی از طریق Ditfa انجام می‌شود؛ کلید API در دستگاه یا این صفحه نمایش داده نمی‌شود." : "مدل‌های قابل انتخاب از فهرست واقعی کلید Groq شما دریافت می‌شوند؛ کلید API در دستگاه یا این صفحه نمایش داده نمی‌شود."}</p>
    {modelSettingsOpen&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeModelSettings(false)}}><section className="workspace-modal-panel" role="dialog" aria-modal="true" aria-label="تنظیم مدل هوش مصنوعی"><header><strong>تنظیم مدل هوش مصنوعی</strong><button type="button" aria-label="بستن" onClick={()=>closeModelSettings(false)}><X size={19}/></button></header><div className="workspace-modal-content"><label className="block text-sm font-bold">مدل فعال<select value={model} onChange={e=>setModel(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" dir="ltr">{options.map(id=><option key={id} value={id}>{id}</option>)}</select></label><p className="text-xs leading-6 text-[var(--text-muted)]">فهرست مدل‌ها از کلید Groq ثبت‌شده در پروفایل دریافت شده است.</p></div><footer><button type="button" className="workspace-modal-cancel" onClick={()=>closeModelSettings(false)}>لغو</button><button type="button" className="workspace-modal-confirm" onClick={()=>closeModelSettings(true)}>تأیید</button></footer></section></div>}
  </main>;
}

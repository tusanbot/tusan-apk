"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, Copy, FileAudio, LoaderCircle, Mic, Play, Sparkles, Upload, Volume2, Wifi, Settings2, X } from "lucide-react";
import type { ToolEntry } from "@/lib/tool-catalog";
import { getAppSupabase } from "@/lib/supabase/client";

type Result = { error?: string; models?: string[]; content?: string; text?: string; audioBase64?: string; contentType?: string; model?: string; azureSpeech?: { configured?: boolean }; ditfaSpeech?: { configured?: boolean }; };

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
  const [voice, setVoice] = useState("fa-IR-DilaraNeural");
  const [azureSpeechConfigured, setAzureSpeechConfigured] = useState(false);
  const [ditfaSpeechConfigured, setDitfaSpeechConfigured] = useState(false);
  const [speechProvider, setSpeechProvider] = useState<"ditfa" | "azure" | "">("");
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
      supabase.functions.invoke("ai-gateway", { body: { action: "provider_status" } }).then(({ data, error }) => {
        if (!active) return;
        const result = (data ?? {}) as Result;
        const ditfaConfigured = !error && result.ditfaSpeech?.configured === true;
        const azureConfigured = !error && result.azureSpeech?.configured === true;
        setDitfaSpeechConfigured(ditfaConfigured);
        setAzureSpeechConfigured(azureConfigured);
        setSpeechProvider(ditfaConfigured ? "ditfa" : azureConfigured ? "azure" : "");
        setVoice(ditfaConfigured ? "default" : "fa-IR-DilaraNeural");
        if (!ditfaConfigured && !azureConfigured) setNotice("برای استفاده از ابزار صوت فارسی، کلید Ditfa یا Azure Speech را در پروفایل هوش مصنوعی ثبت کنید.");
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

  async function transcribe() {
    if (!supabase || !file || !speechProvider) return;
    if (file.size < 1 || file.size > (speechProvider === "ditfa" ? 25 : 24) * 1024 * 1024) {
      setNotice(speechProvider === "ditfa" ? "حجم فایل باید حداکثر ۲۵ مگابایت باشد." : "حجم فایل باید کمتر از ۲۴ مگابایت باشد.");
      return;
    }
    const ext = file.name.toLowerCase().split(".").pop() ?? "";
    const allowed = speechProvider === "ditfa"
      ? ["wav", "mp3", "m4a", "ogg", "webm", "flac"].includes(ext)
      : ["wav", "ogg"].includes(ext);
    if (!allowed) {
      setNotice(speechProvider === "ditfa" ? "فرمت مجاز: WAV، MP3، M4A، OGG، WEBM یا FLAC." : "برای Azure فقط WAV یا OGG با کدک پشتیبانی‌شده انتخاب کنید.");
      return;
    }
    setBusy(true); setNotice(""); setOutput("");
    try {
      const form = new FormData();
      form.append("action", speechProvider === "ditfa" ? "ditfa_transcribe" : "azure_transcribe");
      form.append("file", file, file.name);
      const { data, error } = await supabase.functions.invoke("ai-gateway", { body: form });
      const result = (data ?? {}) as Result;
      if (error || result.error) throw new Error(result.error || error?.message || "تبدیل گفتار انجام نشد.");
      setOutput(result.text ?? "");
    } catch (error) { setNotice(error instanceof Error ? error.message : "تبدیل گفتار ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function copyOutput() {
    try {
      if(!navigator.clipboard?.writeText)throw new Error("clipboard");
      await navigator.clipboard.writeText(output);
      setNotice("پاسخ کپی شد.");
    } catch { setNotice("کپی خودکار در این مرورگر در دسترس نیست؛ متن پاسخ را انتخاب و کپی کنید."); }
  }

  async function synthesize() {
    if (!supabase || !input.trim() || !speechProvider) return;
    setBusy(true); setNotice(""); setOutput("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { action: speechProvider === "ditfa" ? "ditfa_speech" : "azure_speech", input: input.trim(), voice: speechProvider === "ditfa" ? "default" : voice },
      });
      const result = (data ?? {}) as Result;
      if (error || result.error || !result.audioBase64) throw new Error(result.error || error?.message || "تولید صوت انجام نشد.");
      const binary = atob(result.audioBase64);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: result.contentType || "audio/wav" });
      setAudioUrl(URL.createObjectURL(blob));
      setOutput("فایل صوتی آماده شد. می‌توانید آن را پخش یا ذخیره کنید.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "تولید صوت ناموفق بود."); }
    finally { setBusy(false); }
  }

  const isStt = tool.id === "speech-to-text";
  const isTts = tool.id === "text-to-speech-ai";
  const isAzureSpeechTool = isStt || isTts;
  const isDocs = tool.id === "ai-documents";
  const isLetter = tool.id === "official-letter-ai";
  const isThesis = tool.id === "thesis-idea-ai";
  const isCorrection = tool.id === "writing-correction-ai";
  const isStudy = tool.id === "ai-study";
  const isPrompt = tool.id === "ai-prompt";
  const voiceOptions = ["fa-IR-DilaraNeural", "fa-IR-FaridNeural"];
  const hasModels = isAzureSpeechTool ? (ditfaSpeechConfigured || azureSpeechConfigured) : chatModels.length > 0;
  const options = chatModels;

  return <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-20 pt-6 sm:px-6">
    <header className="tool-workspace-hero mb-6 rounded-3xl bg-[#082337] p-5 text-white sm:p-7">
      <Link href="/tools" className="inline-flex items-center gap-2 text-sm text-slate-300"><ArrowRight size={16}/>بازگشت به ابزارها</Link>
      <div className="mt-5 flex items-center justify-between"><span className="workspace-ai-mark rounded-2xl bg-white/10 p-3">{isStt ? <Mic size={26}/> : isTts ? <Volume2 size={26}/> : <Bot size={26}/>}</span><span className="flex items-center gap-1 rounded-full bg-sky-400/15 px-3 py-1 text-xs font-bold text-sky-100"><Wifi size={13}/>{isAzureSpeechTool ? `پردازش آنلاین با ${speechProvider === "ditfa" ? "Ditfa" : "Azure Speech"}` : "پردازش آنلاین با Groq"}</span></div>
      <h1 className="mt-4 text-2xl font-black">{tool.title}</h1>
      <p className="mt-2 text-sm leading-7 text-slate-300">{tool.description}</p>
    </header>

    <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
      <div className="rounded-xl bg-[var(--surface-muted)] p-3 text-sm leading-7">
        {isStt ? (speechProvider === "ditfa" ? "فایل صوتی فارسی را انتخاب کنید. Ditfa فرمت‌های WAV، MP3، M4A، OGG، WEBM و FLAC را تا ۲۵ مگابایت می‌پذیرد." : "فایل صوتی فارسی را انتخاب کنید. Azure Speech در این نسخه WAV با PCM مونو ۱۶ کیلوهرتز یا OGG با کدک Opus را می‌پذیرد.") : isTts ? (speechProvider === "ditfa" ? "متن فارسی با مدل Ditfa به گفتار تبدیل می‌شود؛ حداکثر ۴۰۹۶ نویسه در هر درخواست." : "متن فارسی با صداهای Dilara و Farid در Azure Speech خوانده می‌شود.") : "برای استفاده، یک مدل متنی سازگار با Chat Completions از کلید ثبت‌شده Groq انتخاب می‌شود."}
      </div>
      {!hasModels && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
        {isAzureSpeechTool ? "کلید Ditfa یا Azure Speech هنوز ثبت نشده است." : "مدل متنی سازگار در کلید Groq پیدا نشد."} ابتدا وارد <Link className="font-black underline" href="/tools/ai-profile">پروفایل هوش مصنوعی</Link> شوید و اتصال مربوط را تنظیم کنید.
      </div>}
      {!isAzureSpeechTool && hasModels && <button type="button" onClick={openModelSettings} className="flex min-h-10 items-center gap-2 self-start rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-sm font-bold"><Settings2 size={16}/>مدل فعال: <span dir="ltr">{model}</span></button>}
      {isStt ? <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] p-5 text-center"><FileAudio size={28}/><strong className="mt-2">{file?.name ?? "انتخاب فایل صوتی"}</strong><span className="mt-1 text-xs text-[var(--text-muted)]">{speechProvider === "ditfa" ? "WAV · MP3 · M4A · OGG · WEBM · FLAC (حداکثر ۲۵ مگابایت)" : "WAV · OGG"}</span><input type="file" accept={speechProvider === "ditfa" ? ".wav,.mp3,.m4a,.ogg,.webm,.flac,audio/*" : ".wav,.ogg,audio/wav,audio/ogg"} className="hidden" onChange={(e) => {setFile(e.target.files?.[0] ?? null);setOutput("");setNotice("");e.currentTarget.value="";}}/></label> :
      <>{isLetter && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">نوع نامه<select value={letterType} onChange={e=>setLetterType(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["درخواست","اعتراض","پیگیری","پاسخ به نامه","معرفی","گزارش","استعفا","تقدیر و تشکر"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">لحن<select value={letterTone} onChange={e=>setLetterTone(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>رسمی و محترمانه</option><option>بسیار رسمی و سازمانی</option><option>کوتاه و مستقیم</option></select></label><label className="block text-sm font-bold">گیرنده نامه<input value={letterRecipient} onChange={e=>setLetterRecipient(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">فرستنده نامه<input value={letterSender} onChange={e=>setLetterSender(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold sm:col-span-2">موضوع نامه<input value={letterSubject} onChange={e=>setLetterSubject(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label></div>}
      {isThesis && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">رشته / حوزه پژوهش<input value={researchField} onChange={e=>setResearchField(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">مقطع<select value={researchLevel} onChange={e=>setResearchLevel(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["کارشناسی","کارشناسی ارشد","دکتری","پژوهش مستقل"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">علاقه‌مندی‌ها<input value={researchInterests} onChange={e=>setResearchInterests(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">روش تحقیق<input value={researchMethod} onChange={e=>setResearchMethod(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold sm:col-span-2">محدودیت‌ها<input value={researchConstraints} onChange={e=>setResearchConstraints(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3" placeholder="داده، زمان، دسترسی و..."/></label></div>}
      {isCorrection && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">دامنه اصلاح<select value={correctionScope} onChange={e=>setCorrectionScope(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>اصلاح کامل املا، دستور و نشانه‌گذاری</option><option>فقط غلط‌های املایی</option><option>بازنویسی و روان‌سازی</option><option>رسمی‌سازی متن</option></select></label><label className="block text-sm font-bold">لحن خروجی<select value={correctionTone} onChange={e=>setCorrectionTone(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>حفظ لحن فعلی</option><option>رسمی</option><option>ساده و روان</option><option>دانشگاهی</option></select></label></div>}
      {isDocs && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">نوع تحلیل<select value={documentTask} onChange={e=>setDocumentTask(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["خلاصه‌سازی ساختاریافته","استخراج تاریخ‌ها و مهلت‌ها","استخراج تعهدات و بندهای مهم","بررسی اعداد و مبالغ","پرسش و پاسخ از متن","شناسایی ابهام‌ها و ریسک‌ها"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">تمرکز ویژه<input value={documentFocus} onChange={e=>setDocumentFocus(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3" placeholder="اختیاری"/></label></div>}
      {isStudy && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">درس / موضوع<input value={studySubject} onChange={e=>setStudySubject(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">سطح آموزشی<select value={studyLevel} onChange={e=>setStudyLevel(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["ابتدایی","متوسطه","کنکور","دانشگاه","پیشرفته"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">سبک توضیح<select value={studyStyle} onChange={e=>setStudyStyle(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>توضیح مرحله‌به‌مرحله</option><option>پاسخ کوتاه و مستقیم</option><option>آموزش از پایه با مثال</option><option>حل تشریحی و اثبات</option></select></label></div>}
      {isPrompt && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">هدف پرامپت<input value={promptGoal} onChange={e=>setPromptGoal(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><label className="block text-sm font-bold">پلتفرم مقصد<select value={promptPlatform} onChange={e=>setPromptPlatform(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{["مدل زبانی عمومی","ChatGPT","Claude","Gemini","مدل تولید تصویر","مدل تولید ویدیو","ابزار برنامه‌نویسی"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-sm font-bold">قالب خروجی<select value={promptFormat} onChange={e=>setPromptFormat(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option>ساختاریافته</option><option>JSON</option><option>Markdown</option><option>فهرست مرحله‌ای</option></select></label><label className="block text-sm font-bold">محدودیت‌ها<input value={promptConstraints} onChange={e=>setPromptConstraints(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label></div>}
      {isDocs && <div className="rounded-xl border border-[var(--border)] p-3"><label className="flex cursor-pointer items-center gap-3 text-sm font-bold"><Upload size={19}/>انتخاب سند PDF یا TXT<input type="file" accept=".pdf,.txt,application/pdf,text/plain" className="hidden" onChange={e=>setDocumentFile(e.target.files?.[0]??null)}/></label>{documentFile&&<p className="mt-2 text-xs text-[var(--text-muted)]">{documentFile.name} · {(documentFile.size/1024/1024).toFixed(2)} MB</p>}<button type="button" disabled={!documentFile||extractingDocument} onClick={()=>void extractDocument()} className="mt-3 min-h-10 rounded-lg bg-[var(--surface-muted)] px-3 text-sm font-bold disabled:opacity-50">{extractingDocument?"در حال استخراج...":"استخراج متن فایل و انتقال به کادر تحلیل"}</button></div>}
      <label className="block text-sm font-bold">{isTts ? "متن برای تبدیل به گفتار" : isDocs ? "متن سند یا محتوای استخراج‌شده" : isLetter ? "شرح درخواست و جزئیات واقعی" : isThesis ? "شرح مسئله یا زمینه پژوهش" : isCorrection ? "متن برای اصلاح" : isStudy ? "سؤال یا مبحث درسی" : isPrompt ? "شرح ایده و جزئیات تکمیلی" : "درخواست شما"}<textarea value={input} onChange={(e) => setInput(e.target.value)} rows={isDocs || isCorrection ? 12 : 7} maxLength={isTts ? (speechProvider === "ditfa" ? 4096 : 5000) : 30000} placeholder={isTts ? "متن موردنظر برای خواندن..." : isDocs ? "متن سند را اینجا جای‌گذاری کنید..." : "اطلاعات و جزئیات را اینجا وارد کنید..."} className="mt-2 w-full rounded-2xl border border-[var(--border)] bg-transparent p-4 leading-8 outline-none focus:border-[var(--primary)]"/></label>
      {!isStt&&<div className="ai-input-meta flex items-center justify-between gap-3 text-[11px] text-[var(--text-muted)]"><span>{isTts?"متن آماده تبدیل به صدا": "هرچه جزئیات دقیق‌تری وارد کنید، نتیجه کاربردی‌تر خواهد بود."}</span><strong dir="ltr">{input.length.toLocaleString("fa-IR")} / {(isTts?(speechProvider==="ditfa"?4096:5000):30000).toLocaleString("fa-IR")}</strong></div>}
      {isTts && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">صدای فارسی<select value={voice} onChange={(e) => setVoice(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" dir="ltr">{(speechProvider === "ditfa" ? ["default"] : voiceOptions).map((item) => <option key={item} value={item}>{item === "default" ? "صدای پیش‌فرض Ditfa" : item === "fa-IR-DilaraNeural" ? "Dilara · زن" : "Farid · مرد"}</option>)}</select></label><p className="self-end text-xs leading-6 text-[var(--text-muted)]">{speechProvider === "ditfa" ? "صدای پیش‌فرض فارسی؛ سقف هر درخواست ۴۰۹۶ نویسه." : "دو صدای فارسی ایران؛ سقف هر درخواست ۵۰۰۰ نویسه."}</p></div>}</>}
      <button disabled={busy || !hasModels || (isStt ? !file : !(input.trim() || (isPrompt && promptGoal.trim())))} onClick={isStt ? transcribe : isTts ? synthesize : runText} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3 font-black text-white disabled:opacity-50">{busy ? <><LoaderCircle className="animate-spin"/>در حال پردازش...</> : <><Sparkles size={18}/>{isStt ? "تبدیل گفتار به متن" : isTts ? "تولید فایل صوتی" : "اجرای ابزار هوشمند"}</>}</button>
      {notice && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm leading-7 text-amber-950">{notice}</p>}
      {output && <div className="ai-output-card overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-muted)] p-3"><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--primary)]/10 text-[var(--primary)]"><Bot size={19}/></span><div><h2 className="text-sm font-black">پاسخ هوش مصنوعی</h2><p className="text-[10px] text-[var(--text-muted)]">{output.length.toLocaleString("fa-IR")} نویسه</p></div></div><span className="rounded-full bg-[var(--success)]/10 px-3 py-1 text-[10px] font-bold text-[var(--success)]">آماده</span></div>
        <div className="ai-output-content p-4"><p dir="auto" className="whitespace-pre-wrap break-words text-sm leading-8">{output}</p></div>
        {audioUrl && <div className="space-y-3 border-t border-[var(--border)] p-4"><audio controls src={audioUrl} className="w-full"/><a href={audioUrl} download="tusan-speech.mp3" className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-bold text-white"><Play size={15}/>ذخیره فایل صوتی</a></div>}
        <div className="flex justify-end border-t border-[var(--border)] bg-[var(--surface-muted)] p-3"><button type="button" onClick={()=>void copyOutput()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold"><Copy size={15}/>کپی پاسخ</button></div>
      </div>}
    </section>
    <p className="mt-5 text-center text-xs text-[var(--text-muted)]">{isAzureSpeechTool ? `پردازش گفتار از طریق ${speechProvider === "ditfa" ? "Ditfa" : "Azure Speech"} انجام می‌شود؛ کلید API در دستگاه یا این صفحه نمایش داده نمی‌شود.` : "مدل‌های قابل انتخاب از فهرست واقعی کلید Groq شما دریافت می‌شوند؛ کلید API در دستگاه یا این صفحه نمایش داده نمی‌شود."}</p>
    {modelSettingsOpen&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeModelSettings(false)}}><section className="workspace-modal-panel" role="dialog" aria-modal="true" aria-label="تنظیم مدل هوش مصنوعی"><header><strong>تنظیم مدل هوش مصنوعی</strong><button type="button" aria-label="بستن" onClick={()=>closeModelSettings(false)}><X size={19}/></button></header><div className="workspace-modal-content"><label className="block text-sm font-bold">مدل فعال<select value={model} onChange={e=>setModel(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" dir="ltr">{options.map(id=><option key={id} value={id}>{id}</option>)}</select></label><p className="text-xs leading-6 text-[var(--text-muted)]">فهرست مدل‌ها از کلید Groq ثبت‌شده در پروفایل دریافت شده است.</p></div><footer><button type="button" className="workspace-modal-cancel" onClick={()=>closeModelSettings(false)}>لغو</button><button type="button" className="workspace-modal-confirm" onClick={()=>closeModelSettings(true)}>تأیید</button></footer></section></div>}
  </main>;
}

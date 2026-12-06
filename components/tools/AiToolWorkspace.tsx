"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bot, FileAudio, LoaderCircle, Mic, Play, Sparkles, Volume2, Wifi } from "lucide-react";
import type { ToolEntry } from "@/lib/tool-catalog";
import { getAppSupabase } from "@/lib/supabase/client";

type Result = { error?: string; models?: string[]; content?: string; text?: string; audioBase64?: string; contentType?: string; model?: string; azureSpeech?: { configured?: boolean }; };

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
  const [output, setOutput] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [voice, setVoice] = useState("fa-IR-DilaraNeural");
  const [azureSpeechConfigured, setAzureSpeechConfigured] = useState(false);

  const supabase = getAppSupabase();
  const chatModels = useMemo(() => models.filter((id) => !/(whisper|tts|orpheus|prompt-guard)/i.test(id)), [models]);
  const audioModels = useMemo(() => models.filter((id) => /whisper/i.test(id)), [models]);
  const ttsModels = useMemo(() => models.filter((id) => /^canopylabs\/orpheus-(v1-english|arabic-saudi)$/.test(id)), [models]);

  useEffect(() => {
    let active = true;
    if (!supabase) { setNotice("اتصال به سرویس حساب کاربری پیکربندی نشده است."); return; }
    if (tool.id === "speech-to-text" || tool.id === "text-to-speech-ai") {
      supabase.functions.invoke("ai-gateway", { body: { action: "provider_status" } }).then(({ data, error }) => {
        if (!active) return;
        const result = (data ?? {}) as Result;
        const configured = !error && result.azureSpeech?.configured === true;
        setAzureSpeechConfigured(configured);
        if (!configured) setNotice("برای استفاده از ابزار صوت فارسی، ابتدا کلید Azure Speech را در پروفایل هوش مصنوعی ثبت کنید.");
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

  async function runText() {
    if (!supabase || !input.trim() || !model) return;
    setBusy(true); setNotice(""); setOutput("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { action: "chat", model, messages: [
          { role: "system", content: instructions[tool.id] ?? "به فارسی دقیق، روشن و کاربردی پاسخ بده." },
          { role: "user", content: input.trim() },
        ], maxTokens: 2400 },
      });
      const result = (data ?? {}) as Result;
      if (error || result.error) throw new Error(result.error || error?.message || "درخواست ناموفق بود.");
      setOutput(result.content ?? "پاسخی دریافت نشد.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "ارتباط با هوش مصنوعی ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function transcribe() {
    if (!supabase || !file || !model) return;
    setBusy(true); setNotice(""); setOutput("");
    try {
      const form = new FormData();
      form.append("action", "transcribe");
      form.append("model", model);
      form.append("language", "fa"); 
      form.append("file", file, file.name);
      const { data, error } = await supabase.functions.invoke("ai-gateway", { body: form });
      const result = (data ?? {}) as Result;
      if (error || result.error) throw new Error(result.error || error?.message || "تبدیل گفتار انجام نشد.");
      setOutput(result.text ?? "");
    } catch (error) { setNotice(error instanceof Error ? error.message : "تبدیل گفتار ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function synthesize() {
    if (!supabase || !input.trim() || !model) return;
    setBusy(true); setNotice(""); setOutput("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { action: "speech", model, input: input.trim(), voice },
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
  const isDocs = tool.id === "ai-documents";
  const isArabicTts = /arabic/i.test(model);
  const voiceOptions = isArabicTts ? ["Abdullah", "Fahad", "Sultan", "Lulwa", "Noura", "Aisha"] : ["troy", "hannah", "austin"];
  const hasModels = isStt ? audioModels.length > 0 : isTts ? ttsModels.length > 0 : chatModels.length > 0;
  const options = isStt ? audioModels : isTts ? ttsModels : chatModels;

  return <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-20 pt-6 sm:px-6">
    <header className="mb-6 rounded-3xl bg-[#082337] p-5 text-white sm:p-7">
      <Link href="/tools" className="inline-flex items-center gap-2 text-sm text-slate-300"><ArrowRight size={16}/>بازگشت به ابزارها</Link>
      <div className="mt-5 flex items-center justify-between"><span className="rounded-xl bg-white/10 p-3">{isStt ? <Mic size={26}/> : isTts ? <Volume2 size={26}/> : <Bot size={26}/>}</span><span className="flex items-center gap-1 rounded-full bg-sky-400/15 px-3 py-1 text-xs font-bold text-sky-100"><Wifi size={13}/>پردازش آنلاین با Groq</span></div>
      <h1 className="mt-4 text-2xl font-black">{tool.title}</h1>
      <p className="mt-2 text-sm leading-7 text-slate-300">{tool.description}</p>
    </header>

    <section className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm sm:p-6">
      <div className="rounded-xl bg-[var(--surface-muted)] p-3 text-sm leading-7">
        {isStt ? "فایل صوتی یا ویدیویی را انتخاب کنید. گفتار با مدل Whisper پردازش می‌شود؛ حداکثر حجم فایل در این نسخه ۲۴ مگابایت است." : isTts ? "تولید صوت فقط با مدل‌های TTS موجود در حساب انجام می‌شود. زبان و صدا به مدل انتخابی وابسته است؛ مدل‌های فعلی Groq فارسی را تضمین نمی‌کنند." : "برای استفاده، یک مدل متنی سازگار با Chat Completions از کلید ثبت‌شده شما انتخاب می‌شود."}
      </div>
      {!hasModels && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-7 text-amber-950">
        مدل سازگار برای این ابزار در فهرست کلید فعلی پیدا نشد یا کلید در دسترس نیست. ابتدا وارد <Link className="font-black underline" href="/tools/ai-profile">پروفایل هوش مصنوعی</Link> شوید و مدل‌ها را بررسی کنید.
      </div>}
      {hasModels && <label className="block text-sm font-bold">مدل فعال<select value={model} onChange={(e) => { const next = e.target.value; setModel(next); if (isTts) setVoice(/arabic/i.test(next) ? "Abdullah" : "troy"); }} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" dir="ltr">{options.map((id) => <option key={id} value={id}>{id}</option>)}</select></label>}
      {isStt ? <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border)] p-5 text-center"><FileAudio size={28}/><strong className="mt-2">{file?.name ?? "انتخاب فایل صوتی"}</strong><span className="mt-1 text-xs text-[var(--text-muted)]">mp3 · wav · m4a · ogg · webm · mp4</span><input type="file" accept="audio/*,video/mp4,video/webm" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)}/></label> :
      <><label className="block text-sm font-bold">{isTts ? "متن برای تبدیل به گفتار" : isDocs ? "متن سند یا محتوای استخراج‌شده" : "درخواست شما"}<textarea value={input} onChange={(e) => setInput(e.target.value)} rows={isDocs ? 12 : 7} maxLength={isTts ? (isArabicTts ? 200 : 5000) : 30000} placeholder={isTts ? "متن موردنظر برای خواندن..." : isDocs ? "متن سند را اینجا جای‌گذاری کنید..." : "درخواست خود را با جزئیات بنویسید..."} className="mt-2 w-full rounded-2xl border border-[var(--border)] bg-transparent p-4 leading-8 outline-none focus:border-[var(--primary)]"/></label>
      {isTts && <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">صدا<select value={voice} onChange={(e) => setVoice(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" dir="ltr">{voiceOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><p className="self-end text-xs leading-6 text-[var(--text-muted)]">{isArabicTts ? "این مدل فقط عربی با لهجه سعودی تولید می‌کند؛ سقف هر درخواست ۲۰۰ نویسه است." : "این مدل برای تولید گفتار انگلیسی است و فارسی را پشتیبانی نمی‌کند."}</p></div>}</>}
      <button disabled={busy || !hasModels || (isStt ? !file : !input.trim())} onClick={isStt ? transcribe : isTts ? synthesize : runText} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3 font-black text-white disabled:opacity-50">{busy ? <><LoaderCircle className="animate-spin"/>در حال پردازش...</> : <><Sparkles size={18}/>{isStt ? "تبدیل گفتار به متن" : isTts ? "تولید فایل صوتی" : "اجرای ابزار هوشمند"}</>}</button>
      {notice && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm leading-7 text-amber-950">{notice}</p>}
      {output && <div className="rounded-2xl bg-[var(--surface-muted)] p-4"><h2 className="mb-2 font-black">نتیجه</h2><p className="whitespace-pre-wrap text-sm leading-8">{output}</p>{audioUrl && <div className="mt-3 space-y-3"><audio controls src={audioUrl} className="w-full"/><a href={audioUrl} download="tusan-speech.wav" className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-bold text-white"><Play size={15}/>ذخیره فایل صوتی</a></div>}<button onClick={() => navigator.clipboard.writeText(output)} className="mt-3 rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-bold">کپی نتیجه</button></div>}
    </section>
    <p className="mt-5 text-center text-xs text-[var(--text-muted)]">مدل‌های قابل انتخاب از فهرست واقعی کلید Groq شما دریافت می‌شوند؛ کلید API در دستگاه یا این صفحه نمایش داده نمی‌شود.</p>
  </main>;
}

"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { ArrowRight, Bot, CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, LogOut, RefreshCw, ShieldCheck, Trash2, UserRound, Wifi, X, Settings2, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { getAppSupabase } from "@/lib/supabase/client";

type GatewayResult = { error?: string; models?: string[]; fingerprint?: string; voices?: string[]; content?: string; model?: string; usage?: { prompt_tokens?: number; completion_tokens?: number } | null; azureSpeech?: { configured?: boolean; fingerprint?: string }; ditfaSpeech?: { configured?: boolean; fingerprint?: string }; };

function ProfilePanel({title,children}:{title:string;children:React.ReactNode}) {
 const [open,setOpen]=useState(false);
 useEffect(()=>{if(!open)return;const old=document.body.style.overflow;document.body.style.overflow="hidden";const key=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false)};window.addEventListener("keydown",key);return()=>{document.body.style.overflow=old;window.removeEventListener("keydown",key)}},[open]);
 return <><button type="button" onClick={()=>setOpen(true)} className="group flex min-h-[76px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-right shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--primary)] hover:shadow-md"><span className="flex min-w-0 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--primary)]"><Settings2 size={19}/></span><span className="min-w-0"><strong className="block text-sm font-black">{title}</strong><small className="mt-1 block text-xs text-[var(--text-muted)]">مدیریت تنظیمات و اطلاعات</small></span></span><ChevronLeft size={18} className="text-[var(--text-muted)]"/></button>{open&&<div className="workspace-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setOpen(false)}}><section className="workspace-modal-panel" role="dialog" aria-modal="true" aria-label={title}><header><strong>{title}</strong><button type="button" aria-label="بستن" onClick={()=>setOpen(false)}><X size={19}/></button></header><div className="workspace-modal-content">{children}</div><footer><button type="button" className="workspace-modal-confirm" onClick={()=>setOpen(false)}>بستن و بازگشت</button></footer></section></div>}</>;
}

async function gatewayErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === "object" && "context" in error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      try {
        const payload = await context.clone().json() as GatewayResult;
        if (typeof payload.error === "string" && payload.error.trim()) return payload.error;
      } catch {
        // Fall through to the SDK error message.
      }
    }
  }
  return error instanceof Error ? error.message : fallback;
}

export default function AiProfileWorkspace() {
  const [configured, setConfigured] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [ditfaApiKey, setDitfaApiKey] = useState("");
  const [ditfaFingerprint, setDitfaFingerprint] = useState("");
  const [azureSpeechKey, setAzureSpeechKey] = useState("");
  const [azureRegion, setAzureRegion] = useState("");
  const [azureSpeechFingerprint, setAzureSpeechFingerprint] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [fingerprint, setFingerprint] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const supabase = getAppSupabase();
    if (!supabase) {
      setConfigured(false);
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    const supabase = getAppSupabase();
    if (!supabase) return;
    let active = true;
    supabase.from("app_profiles").select("display_name").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => { if (active && data?.display_name) setDisplayName(data.display_name); });
    supabase.functions.invoke("ai-gateway", { body: { action: "provider_status" } })
      .then(({ data, error }) => {
        if (!active || error) return;
        const status = (data ?? {}) as GatewayResult;
        setAzureSpeechFingerprint(status.azureSpeech?.fingerprint ?? "");
        setDitfaFingerprint(status.ditfaSpeech?.fingerprint ?? "");
      });
    supabase.functions.invoke("ai-gateway", { body: { action: "models" } })
      .then(({ data, error }) => {
        if (!active) return;
        const result = (data ?? {}) as GatewayResult;
        if (!error && Array.isArray(result.models)) {
          setFingerprint(result.fingerprint ?? "");
          setModels(result.models);
          setSelectedModel(result.models.includes("llama-3.3-70b-versatile") ? "llama-3.3-70b-versatile" : result.models[0] ?? "");
        }
      });
    return () => { active = false; };
  }, [user]);

  async function submitAuth() {
    const supabase = getAppSupabase();
    if (!supabase) return;
    setBusy(true); setNotice("");
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: displayName.trim() } } });
        if (error) throw error;
        if (data.user && data.session) {
          await supabase.from("app_profiles").upsert({ user_id: data.user.id, display_name: displayName.trim() || null });
          setUser(data.user);
        } else {
          setNotice("حساب ایجاد شد. اگر تأیید ایمیل فعال باشد، لینک ورود را از ایمیل خود باز کنید.");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        setUser(data.user);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "ورود یا ثبت‌نام انجام نشد.");
    } finally { setBusy(false); }
  }

  async function saveProfile() {
    const supabase = getAppSupabase();
    if (!supabase || !user) return;
    setBusy(true); setNotice("");
    const { error } = await supabase.from("app_profiles").upsert({ user_id: user.id, display_name: displayName.trim() || null, updated_at: new Date().toISOString() });
    setNotice(error ? error.message : "پروفایل ذخیره شد.");
    setBusy(false);
  }

  async function saveKey() {
    const supabase = getAppSupabase();
    if (!supabase || !apiKey.trim()) return;
    setBusy(true); setNotice("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", { body: { action: "save_key", apiKey: apiKey.trim() } });
      const result = (data ?? {}) as GatewayResult;
      if (error || result.error) throw new Error(result.error || error?.message || "ثبت کلید انجام نشد.");
      setFingerprint(result.fingerprint ?? "");
      setModels(result.models ?? []);
      setSelectedModel(result.models?.[0] ?? "");
      setApiKey("");
      setNotice("کلید Groq اعتبارسنجی و به‌صورت رمزگذاری‌شده ذخیره شد.");
    } catch (error) {
      setNotice(await gatewayErrorMessage(error, "ثبت کلید انجام نشد."));
    } finally { setBusy(false); }
  }



  async function saveDitfaKey() {
    const supabase = getAppSupabase();
    if (!supabase || !ditfaApiKey.trim()) return;
    setBusy(true); setNotice("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { action: "save_ditfa_key", apiKey: ditfaApiKey.trim() },
      });
      const result = (data ?? {}) as GatewayResult;
      if (error || result.error) throw new Error(result.error || error?.message || "ثبت کلید Ditfa انجام نشد.");
      setDitfaFingerprint(result.fingerprint ?? "");
      setDitfaApiKey("");
      setNotice("کلید Ditfa اعتبارسنجی و به‌صورت رمزگذاری‌شده ذخیره شد.");
    } catch (error) {
      setNotice(await gatewayErrorMessage(error, "ثبت کلید Ditfa انجام نشد."));
    } finally { setBusy(false); }
  }

  async function deleteDitfaKey() {
    const supabase = getAppSupabase();
    if (!supabase || !window.confirm("کلید Ditfa ذخیره‌شده حذف شود؟")) return;
    setBusy(true); setNotice("");
    const { data, error } = await supabase.functions.invoke("ai-gateway", { body: { action: "delete_ditfa_key" } });
    const result = (data ?? {}) as GatewayResult;
    if (!error && !result.error) setDitfaFingerprint("");
    setNotice(error ? (result.error || await gatewayErrorMessage(error, "حذف کلید Ditfa انجام نشد.")) : "کلید Ditfa حذف شد.");
    setBusy(false);
  }

  async function saveAzureSpeechKey() {
    const supabase = getAppSupabase();
    if (!supabase || !azureSpeechKey.trim() || !azureRegion.trim()) return;
    setBusy(true); setNotice("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { action: "save_azure_speech_key", apiKey: azureSpeechKey.trim(), region: azureRegion.trim() },
      });
      const result = (data ?? {}) as GatewayResult;
      if (error || result.error) throw new Error(result.error || error?.message || "ثبت Azure Speech انجام نشد.");
      setAzureSpeechFingerprint(result.fingerprint ?? "");
      setAzureSpeechKey("");
      setNotice("کلید Azure Speech اعتبارسنجی شد؛ صداهای فارسی شناسایی و تنظیمات به‌صورت رمزگذاری‌شده ذخیره شدند.");
    } catch (error) {
      setNotice(await gatewayErrorMessage(error, "ثبت Azure Speech انجام نشد."));
    } finally { setBusy(false); }
  }

  async function deleteAzureSpeechKey() {
    const supabase = getAppSupabase();
    if (!supabase || !window.confirm("تنظیمات Azure Speech ذخیره‌شده حذف شود؟")) return;
    setBusy(true); setNotice("");
    const { data, error } = await supabase.functions.invoke("ai-gateway", { body: { action: "delete_azure_speech_key" } });
    const result = (data ?? {}) as GatewayResult;
    if (!error && !result.error) setAzureSpeechFingerprint("");
    setNotice(error ? (result.error || await gatewayErrorMessage(error, "حذف تنظیمات انجام نشد.")) : "تنظیمات Azure Speech حذف شد.");
    setBusy(false);
  }

  async function deleteKey() {
    const supabase = getAppSupabase();
    if (!supabase || !window.confirm("کلید Groq ذخیره‌شده حذف شود؟")) return;
    setBusy(true); setNotice("");
    const { data, error } = await supabase.functions.invoke("ai-gateway", { body: { action: "delete_key" } });
    const result = (data ?? {}) as GatewayResult;
    setModels([]); setSelectedModel(""); setFingerprint("");
    setNotice(error ? (result.error || await gatewayErrorMessage(error, "حذف کلید انجام نشد.")) : "کلید ذخیره‌شده حذف شد.");
    setBusy(false);
  }

  async function refreshModels() {
    const supabase = getAppSupabase();
    if (!supabase) return;
    setBusy(true); setNotice("");
    const { data, error } = await supabase.functions.invoke("ai-gateway", { body: { action: "models" } });
    const result = (data ?? {}) as GatewayResult;
    if (error || result.error) setNotice(result.error || await gatewayErrorMessage(error, "دریافت مدل‌ها انجام نشد."));
    else {
      setModels(result.models ?? []);
      setSelectedModel(result.models?.includes(selectedModel) ? selectedModel : result.models?.[0] ?? "");
      setNotice("فهرست مدل‌ها به‌روزرسانی شد.");
    }
    setBusy(false);
  }

  async function runPrompt() {
    const supabase = getAppSupabase();
    if (!supabase || !prompt.trim() || !selectedModel) return;
    setBusy(true); setNotice(""); setAnswer("");
    const { data, error } = await supabase.functions.invoke("ai-gateway", {
      body: { action: "chat", model: selectedModel, messages: [{ role: "user", content: prompt.trim() }], maxTokens: 1200 },
    });
    const result = (data ?? {}) as GatewayResult;
    if (error || result.error) setNotice(result.error || await gatewayErrorMessage(error, "پاسخی دریافت نشد."));
    else setAnswer(result.content ?? "");
    setBusy(false);
  }

  async function signOut() {
    const supabase = getAppSupabase();
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null); setModels([]); setFingerprint(""); setAnswer(""); setNotice("از حساب خارج شدید.");
  }

  return <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-20 pt-6 sm:px-6">
    <header className="tool-workspace-hero mb-6 rounded-3xl bg-[#082337] p-5 text-white sm:p-7">
      <Link href="/tools" className="inline-flex items-center gap-2 text-sm text-slate-300"><ArrowRight size={16}/>بازگشت به ابزارها</Link>
      <div className="mt-5 flex items-center justify-between"><span className="rounded-xl bg-white/10 p-3"><Bot size={26}/></span><span className="flex items-center gap-1 rounded-full bg-sky-400/15 px-3 py-1 text-xs font-bold text-sky-100"><Wifi size={13}/>حساب و هوش مصنوعی آنلاین</span></div>
      <h1 className="mt-4 text-2xl font-black">پروفایل هوش مصنوعی</h1>
      <p className="mt-2 text-sm leading-7 text-slate-300">حساب مستقل اپلیکیشن توسن و مدیریت امن کلیدهای Groq، Ditfa و Azure؛ بدون اتصال به حساب سایت.</p>
    </header>

    {!configured ? <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm leading-8 text-amber-950">
      <strong>اتصال پایگاه داده هنوز پیکربندی نشده است.</strong>
      <p>پس از انتخاب پروژه مستقل Supabase، نشانی پروژه و کلید عمومی آن باید در متغیرهای زمان ساخت اپ تنظیم شوند.</p>
      <code dir="ltr" className="mt-3 block overflow-x-auto rounded-lg bg-white p-3 text-xs">NEXT_PUBLIC_SUPABASE_URL</code>
      <code dir="ltr" className="mt-2 block overflow-x-auto rounded-lg bg-white p-3 text-xs">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>
    </section> : loading ? <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--border)] p-8"><LoaderCircle className="animate-spin"/>در حال بررسی حساب...</div> : !user ? <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7">
      <div className="mb-5 flex gap-2 rounded-xl bg-[var(--surface-muted)] p-1"><button onClick={()=>setMode("signin")} className={`flex-1 rounded-lg p-3 text-sm font-bold ${mode==="signin"?"bg-[var(--surface)] shadow-sm":""}`}>ورود</button><button onClick={()=>setMode("signup")} className={`flex-1 rounded-lg p-3 text-sm font-bold ${mode==="signup"?"bg-[var(--surface)] shadow-sm":""}`}>ایجاد حساب</button></div>
      {mode==="signup"&&<label className="mb-3 block text-sm font-bold">نام نمایشی<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={80} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>}
      <label className="mb-3 block text-sm font-bold">ایمیل<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>
      <label className="block text-sm font-bold">رمز عبور<div className="mt-2 flex min-h-12 items-center rounded-xl border border-[var(--border)]"><input type={showPassword?"text":"password"} autoComplete={mode==="signup"?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} className="min-w-0 flex-1 bg-transparent px-3 outline-none"/><button type="button" onClick={()=>setShowPassword(!showPassword)} className="px-3 text-[var(--text-muted)]" aria-label="نمایش رمز عبور">{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
      <button disabled={busy||!email.trim()||password.length<6} onClick={submitAuth} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin"/>:mode==="signup"?"ایجاد حساب مستقل":"ورود به حساب"}</button>
    </section> : <div className="space-y-4">
      <ProfilePanel title="پروفایل اپلیکیشن">
        <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-black"><UserRound size={19}/>پروفایل اپلیکیشن</h2><button onClick={signOut} className="flex items-center gap-1 text-xs font-bold text-[var(--text-muted)]"><LogOut size={15}/>خروج</button></div>
        <p dir="ltr" className="mt-2 break-all text-left text-xs text-[var(--text-muted)]">{user.email}</p>
        <label className="mt-4 block text-sm font-bold">نام نمایشی<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={80} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>
        <button disabled={busy} onClick={saveProfile} className="mt-3 rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-sm font-bold">ذخیره پروفایل</button>
      </ProfilePanel>



      <ProfilePanel title="Ditfa · سرویس رایگان صوت فارسی">
        <h2 className="flex items-center gap-2 font-black"><KeyRound size={19}/>Ditfa · سرویس رایگان صوت فارسی</h2>
        <p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">کلید API درگاه Ditfa را وارد کنید. اتصال با API واقعی اعتبارسنجی و سپس با AES-GCM در سرور ذخیره می‌شود. کلید باید با sk-dp- شروع شود؛ نیازی به Region نیست.</p>
        {ditfaFingerprint && <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><ShieldCheck size={18}/>Ditfa متصل است · شناسه {ditfaFingerprint}</div>}
        <label className="mt-4 block text-sm font-bold">Ditfa API Key<input dir="ltr" autoComplete="off" spellCheck={false} type="password" value={ditfaApiKey} onChange={e=>setDitfaApiKey(e.target.value)} placeholder="sk-dp-..." className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>
        <button disabled={busy||!ditfaApiKey.trim()} onClick={saveDitfaKey} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin"/>:"اعتبارسنجی و ذخیره امن کلید Ditfa"}</button>
        {ditfaFingerprint && <button onClick={deleteDitfaKey} disabled={busy} className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-red-600"><Trash2 size={15}/>حذف کلید Ditfa</button>}
        <p className="mt-3 text-xs leading-6 text-[var(--text-muted)]">مدل‌های گفتار فارسی Ditfa در سطح رایگان سهمیه روزانه دارند؛ سهمیه و محدودیت هر مدل تابع حساب Ditfa است.</p>
      </ProfilePanel>

      <ProfilePanel title="Azure AI Speech · سرویس صوت فارسی">
        <h2 className="flex items-center gap-2 font-black"><KeyRound size={19}/>Azure AI Speech · سرویس صوت فارسی</h2>
        <p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">کلید منبع Speech و منطقه‌ای را که هنگام ساخت منبع در Azure انتخاب کرده‌اید وارد کنید. پیش از ذخیره، کلید با سرویس Microsoft اعتبارسنجی می‌شود و وجود دو صدای فارسی Dilara و Farid بررسی خواهد شد.</p>
        {azureSpeechFingerprint && <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><ShieldCheck size={18}/>Azure Speech متصل است · شناسه {azureSpeechFingerprint}</div>}
        <label className="mt-4 block text-sm font-bold">Azure Speech API Key<input dir="ltr" autoComplete="off" spellCheck={false} type="password" value={azureSpeechKey} onChange={e=>setAzureSpeechKey(e.target.value)} placeholder="کلید منبع Speech" className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>
        <label className="mt-3 block text-sm font-bold">منطقه Azure (Region)<input dir="ltr" autoComplete="off" value={azureRegion} onChange={e=>setAzureRegion(e.target.value)} placeholder="مثلاً westeurope یا germanywestcentral" className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>
        <button disabled={busy||!azureSpeechKey.trim()||!azureRegion.trim()} onClick={saveAzureSpeechKey} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin"/>:"اعتبارسنجی و ذخیره امن Azure Speech"}</button>
        {azureSpeechFingerprint && <button onClick={deleteAzureSpeechKey} disabled={busy} className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-red-600"><Trash2 size={15}/>حذف تنظیمات Azure Speech</button>}
        <p className="mt-3 text-xs leading-6 text-[var(--text-muted)]">کلید خام در دستگاه ذخیره نمی‌شود. سرویس فقط برای قابلیت‌های صوتی فارسی استفاده می‌شود.</p>
      </ProfilePanel>

      <ProfilePanel title="کلید شخصی Groq">
        <h2 className="flex items-center gap-2 font-black"><KeyRound size={19}/>کلید شخصی Groq</h2>
        <p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">کلید فقط برای اعتبارسنجی از دستگاه ارسال و سپس در سرور با AES-GCM رمزگذاری می‌شود. کلید خام در مرورگر یا APK نگهداری نمی‌شود.</p>
        {fingerprint&&<div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><ShieldCheck size={18}/>کلید ثبت‌شده · شناسه {fingerprint}</div>}
        <label className="mt-4 block text-sm font-bold">Groq API Key<div className="mt-2 flex min-h-12 items-center rounded-xl border border-[var(--border)]"><input dir="ltr" autoComplete="off" spellCheck={false} type={showKey?"text":"password"} value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder="gsk_..." className="min-w-0 flex-1 bg-transparent px-3 outline-none"/><button type="button" onClick={()=>setShowKey(!showKey)} className="px-3 text-[var(--text-muted)]" aria-label="نمایش کلید">{showKey?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
        <button disabled={busy||!apiKey.trim()} onClick={saveKey} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin"/>:"اعتبارسنجی و ذخیره امن کلید"}</button>
        {(fingerprint||models.length>0)&&<div className="mt-3 flex flex-wrap items-center justify-between gap-2"><button onClick={refreshModels} disabled={busy} className="flex items-center gap-2 rounded-xl bg-[var(--surface-muted)] px-3 py-2 text-sm font-bold"><RefreshCw size={15}/>به‌روزرسانی مدل‌ها</button><button onClick={deleteKey} disabled={busy} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-red-600"><Trash2 size={15}/>حذف کلید</button></div>}
      </ProfilePanel>

      <ProfilePanel title="آزمایش اتصال Groq">
        <h2 className="flex items-center gap-2 font-black"><Bot size={19}/>آزمایش اتصال Groq</h2>
        <label className="mt-4 block text-sm font-bold">مدل<select value={selectedModel} onChange={e=>setSelectedModel(e.target.value)} disabled={!models.length} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option value="">ابتدا کلید را ثبت کنید</option>{models.map(model=><option key={model} value={model}>{model}</option>)}</select></label>
        <label className="mt-3 block text-sm font-bold">پیام آزمایشی<textarea value={prompt} onChange={e=>setPrompt(e.target.value)} rows={4} placeholder="یک درخواست کوتاه بنویسید..." className="mt-2 w-full rounded-xl border border-[var(--border)] bg-transparent p-3 leading-7"/></label>
        <button disabled={busy||!prompt.trim()||!selectedModel} onClick={runPrompt} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 font-black text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin"/>:"ارسال درخواست آزمایشی"}</button>
        {answer&&<div className="mt-4 whitespace-pre-wrap rounded-xl bg-[var(--surface-muted)] p-4 text-sm leading-8">{answer}</div>}
      </ProfilePanel>
      <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm leading-7 text-sky-950"><div className="flex items-center gap-2 font-black"><CheckCircle2 size={18}/>آماده‌سازی اشتراک مستقل</div><p className="mt-1">ساختار حساب، اشتراک و ثبت مصرف در پایگاه داده آماده شده است. اعتبار رایگان و خرید اشتراک تا زمان پیاده‌سازی کنترل سهمیه و پرداخت، فعال نیست.</p></section>
    </div>}
    {notice&&<p role="status" className="mt-4 rounded-xl bg-[var(--surface-muted)] p-3 text-sm leading-7">{notice}</p>}
    <p className="mt-6 text-center text-xs text-[var(--text-muted)]">حساب این بخش مستقل از حساب کاربری سایت tusancn.ir است.</p>
  </main>;
}

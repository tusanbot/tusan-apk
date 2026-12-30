"use client";

import { useEffect, useRef, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { User } from "@supabase/supabase-js";
import { ArrowRight, Bot, CheckCircle2, Eye, EyeOff, KeyRound, LoaderCircle, LogOut, RefreshCw, ShieldCheck, Trash2, UserRound, Wifi, X, Settings2, ChevronLeft } from "lucide-react";
import Link from "next/link";
import { clearPendingNativePasswordRecovery, getAppSupabase, getNativeAuthCallbackError, hasPendingNativePasswordRecovery, prepareNativeAuthCallbacks } from "@/lib/supabase/client";
import QuotaDashboard from "@/components/tools/QuotaDashboard";

interface NativeBazaarUpdaterPlugin {
  getNewVersionState(): Promise<{ state: string; error?: string }>;
  getAutoUpdateState(): Promise<{ state: string; error?: string }>;
  updateApplication(): Promise<void>;
  enableAutoUpdate(): Promise<void>;
  installDownloadedUpdate(): Promise<{ opened: boolean; message?: string }>;
}
const BazaarUpdaterBridge = registerPlugin<NativeBazaarUpdaterPlugin>("TosanBazaarUpdater");


interface NativeAuthBrowserPlugin { open(options: { url: string }): Promise<void>; }
const NativeAuthBrowser = registerPlugin<NativeAuthBrowserPlugin>("TosanAuthBrowser");

type GatewayResult = { error?: string; models?: string[]; fingerprint?: string; voices?: string[]; content?: string; model?: string; usage?: { prompt_tokens?: number; completion_tokens?: number } | null; ditfaSpeech?: { configured?: boolean; fingerprint?: string }; };

const ALLOWED_SIGNUP_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "yahoo.com", "yahoo.co.uk", "icloud.com", "me.com", "mac.com", "proton.me",
  "protonmail.com", "protonmail.ch", "pm.me", "fastmail.com", "gmx.com", "gmx.de",
  "zoho.com", "yandex.com", "yandex.ru", "tuta.com", "tutanota.com",
  "iran.ir", "mail.iran.ir", "post.ir", "mail.post.ir", "chmail.ir", "mailfa.com",
]);

function isAllowedSignupEmail(email: string) {
  const parts = email.trim().toLowerCase().split("@");
  return parts.length === 2 && ALLOWED_SIGNUP_EMAIL_DOMAINS.has(parts[1]);
}

function getAuthRedirectUrl() {
 if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
  return "ir.tusancn.tools://auth/callback";
 }
 const configuredSite = process.env.NEXT_PUBLIC_SITE_URL;
 const base = configuredSite || window.location.origin;
 return new URL("/tools/ai-profile", base).toString();
}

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

function authErrorMessage(error: unknown, fallback: string): string {
  const candidate = error && typeof error === "object"
    ? error as { message?: unknown; code?: unknown; status?: unknown }
    : {};
  const message = typeof candidate.message === "string" ? candidate.message : "";
  const code = typeof candidate.code === "string" ? candidate.code.toLowerCase() : "";
  const combined = `${code} ${message}`.toLowerCase();

  if (/redirect_to_not_allowed|redirect url.*not allowed|redirect.*allow.?list/.test(combined)) {
    return "تنظیم پیوند بازگشت برنامه کامل نیست. نشانی ir.tusancn.tools://auth/callback باید در فهرست پیوندهای مجاز احراز هویت ثبت شود.";
  }
  if (/email_not_confirmed/.test(combined)) {
    return "ایمیل حساب هنوز تأیید نشده است. لینک تأیید را از صندوق ورودی یا پوشه هرزنامه باز کنید.";
  }
  if (/email_exists|user_already_exists|already registered/.test(combined)) {
    return "برای این ایمیل قبلاً حسابی ایجاد شده است. وارد حساب شوید یا از گزینه فراموشی رمز عبور استفاده کنید.";
  }
  if (/over_email_send_rate_limit|email.*rate.?limit|too many requests/.test(combined)) {
    return "تعداد درخواست‌های ارسال ایمیل بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.";
  }
  if (/weak_password|password.*(too short|at least)/.test(combined)) {
    return "رمز عبور باید حداقل ۸ نویسه داشته باشد.";
  }
  if (/email_address_invalid|invalid email/.test(combined)) {
    return "نشانی ایمیل معتبر نیست. آن را بررسی و دوباره وارد کنید.";
  }
  if (/signup_disabled|email_provider_disabled/.test(combined)) {
    return "ثبت‌نام با ایمیل در حال حاضر در دسترس نیست. تنظیمات احراز هویت باید بررسی شود.";
  }
  if (/دامنه ایمیل شما پشتیبانی نمی‌شود|برای ثبت‌نام باید از یک نشانی ایمیل معتبر/.test(message)) {
    return message;
  }
  if (/database error saving new user|error saving new user|database error/.test(combined)) {
    return "ثبت حساب در پایگاه داده کامل نشد. اگر از ایمیل پشتیبانی‌شده استفاده می‌کنید، دوباره تلاش کنید؛ در صورت تکرار، با پشتیبانی تماس بگیرید.";
  }
  if (message && /[\u0600-\u06FF]/.test(message)) return message;
  return fallback;
}

export default function AiProfileWorkspace() {
  const [configured, setConfigured] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [ditfaApiKey, setDitfaApiKey] = useState("");
  const [ditfaFingerprint, setDitfaFingerprint] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [fingerprint, setFingerprint] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState("");
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [notice, setNotice] = useState("");
  const [bazaarDiagnostic, setBazaarDiagnostic] = useState<Record<string, unknown> | null>(null);
  const [bazaarUpdateStatus, setBazaarUpdateStatus] = useState<{ version: string; automatic: string; error: string }>({ version: "UNKNOWN", automatic: "NOT_SUPPORTED", error: "" });
  const [checkingBazaarUpdate, setCheckingBazaarUpdate] = useState(false);


  const authEventObserved = useRef(false);

  useEffect(() => {
    const onNativeAuthError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setNotice(detail?.message || "ورود گوگل کامل نشد. دوباره تلاش کنید.");
      setBusy(false);
    };
    window.addEventListener("tusan:native-auth-error", onNativeAuthError);
    const previousNativeAuthError = getNativeAuthCallbackError();
    if (previousNativeAuthError) setNotice(previousNativeAuthError);

    const supabase = getAppSupabase();
    if (!supabase) {
      setConfigured(false);
      setLoading(false);
      return () => window.removeEventListener("tusan:native-auth-error", onNativeAuthError);
    }

    // Subscribe before reading the initial session. This prevents a slower
    // getSession() result from overwriting a newer sign-in/refresh event.
    void hasPendingNativePasswordRecovery().then((pending) => {
      if (pending) setRecoveryMode(true);
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      authEventObserved.current = true;
      setUser(session?.user ?? null);
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
      if (event === "SIGNED_OUT") {
        setModels([]);
        setFingerprint("");
        setDitfaFingerprint("");
        setAnswer("");
      }
    });

    void supabase.auth.getSession().then(({ data: sessionData, error }) => {
      if (!authEventObserved.current) {
        setUser(sessionData.session?.user ?? null);
      }
      if (error) {
        // A temporary/offline error is not proof that the user signed out.
        setNotice("بازیابی نشست کامل نشد؛ با اتصال اینترنت دوباره تلاش می‌کنیم.");
      }
      setLoading(false);
    }).catch(() => {
      if (!authEventObserved.current) {
        setNotice("بازیابی نشست انجام نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.");
      }
      setLoading(false);
    });

    return () => { data.subscription.unsubscribe(); window.removeEventListener("tusan:native-auth-error", onNativeAuthError); };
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
        setDitfaFingerprint(status.ditfaSpeech?.fingerprint ?? "");
      });
    supabase.functions.invoke("ai-gateway", { body: { action: "models" } })
      .then(({ data, error }) => {
        if (!active) return;
        const result = (data ?? {}) as GatewayResult;
        if (!error && Array.isArray(result.models)) {
          setFingerprint(result.fingerprint ?? "");
          setModels(result.models);
          setSelectedModel(result.models.includes("openai/gpt-oss-120b") ? "openai/gpt-oss-120b" : result.models[0] ?? "");
        }
      });
    return () => { active = false; };
  }, [user]);

  async function submitAuth() {
    const supabase = getAppSupabase();
    if (!supabase) return;
    const normalizedEmail=email.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)){setNotice("نشانی ایمیل معتبر وارد کنید.");return;}
    if(mode==="signup"&&!isAllowedSignupEmail(normalizedEmail)){setNotice("برای ایجاد حساب، از ایمیل‌های معتبر پشتیبانی‌شده مانند Gmail، Outlook، Yahoo، iCloud، Proton یا سرویس‌های ایرانی چاپار، میل‌فا، ایمیل ملی و پست استفاده کنید.");return;}
    if(mode==="signup"&&password.length<8){setNotice("رمز عبور برای حساب جدید باید حداقل ۸ نویسه باشد.");return;}
    if(mode==="signin"&&password.length<6){setNotice("رمز عبور را کامل وارد کنید.");return;}
    setBusy(true); setNotice("");
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: normalizedEmail, password, options: { emailRedirectTo: getAuthRedirectUrl(), data: { display_name: displayName.trim() } } });
        if (error) throw error;
        if (data.user && data.session) {
          const { error: profileError } = await supabase.from("app_profiles").upsert({
            user_id: data.user.id,
            display_name: displayName.trim() || null,
          });
          if (profileError) console.warn("New account profile could not be initialized.", profileError.message);
          setUser(data.user);
          setPendingConfirmation(false);
        } else {
          // With email confirmation enabled, Supabase intentionally returns no
          // session until the confirmation link is opened. Existing confirmed
          // accounts may also receive an obfuscated user response.
          setPendingConfirmation(true);
          setNotice(data.user
            ? "حساب ایجاد شد. لینک تأیید را از ایمیل خود باز کنید؛ صندوق هرزنامه را هم بررسی کنید."
            : "اگر این ایمیل قبلاً حساب نداشته باشد، لینک تأیید ارسال می‌شود. صندوق ورودی و هرزنامه را بررسی کنید.");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
        if (error) throw error;
        setUser(data.user);
        setPendingConfirmation(false);
      }
    } catch (error) {
      const candidate = error && typeof error === "object"
        ? error as { message?: unknown; code?: unknown }
        : {};
      const rawMessage = typeof candidate.message === "string" ? candidate.message : "";
      if (/email_not_confirmed|email not confirmed/i.test(`${candidate.code ?? ""} ${rawMessage}`)) {
        setPendingConfirmation(true);
        setNotice("ایمیل حساب هنوز تأیید نشده است. لینک تأیید را دوباره ارسال کنید.");
      } else if (/invalid login credentials/i.test(rawMessage)) {
        setNotice("ایمیل یا رمز عبور صحیح نیست.");
      } else {
        setNotice(authErrorMessage(error, "ورود یا ایجاد حساب انجام نشد. اتصال اینترنت و اطلاعات واردشده را بررسی کنید."));
      }
    } finally { setBusy(false); }
  }

  async function signInWithGoogle() {
    const supabase = getAppSupabase();
    if (!supabase) return;
    setBusy(true);
    setNotice("");
    try {
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
        // Register the deep-link listener before the browser can return from Google.
        await prepareNativeAuthCallbacks();
      }
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: getAuthRedirectUrl(),
          skipBrowserRedirect: true,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error) throw error;
      if (!data.url || !data.url.startsWith("https://")) {
        throw new Error("نشانی امن ورود گوگل دریافت نشد.");
      }
      if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
        await NativeAuthBrowser.open({ url: data.url });
        setNotice("صفحه امن گوگل در مرورگر باز شد. پس از تأیید، ورود در اپلیکیشن تکمیل می‌شود.");
        setBusy(false);
      } else {
        window.location.assign(data.url);
      }
    } catch (error) {
      setNotice(authErrorMessage(error, "شروع ورود با گوگل ناموفق بود. تنظیمات Google Provider و نشانی بازگشت را بررسی کنید."));
      setBusy(false);
    }
  }

  async function requestPasswordReset() {
    const supabase = getAppSupabase();
    if (!supabase || !email.trim()) { setNotice("ابتدا ایمیل حساب خود را وارد کنید."); return; }
    setBusy(true); setNotice("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: getAuthRedirectUrl(),
      });
      if (error) throw error;
      setNotice("لینک بازیابی رمز عبور ارسال شد. صندوق ورودی و پوشه هرزنامه را بررسی کنید.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "ارسال لینک بازیابی انجام نشد."); }
    finally { setBusy(false); }
  }

  async function updatePassword() {
    const supabase = getAppSupabase();
    if (!supabase || newPassword.length < 8) { setNotice("رمز عبور جدید باید حداقل ۸ نویسه باشد."); return; }
    setBusy(true); setNotice("");
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      await clearPendingNativePasswordRecovery();
      setNewPassword("");
      setRecoveryMode(false);
      setNotice("رمز عبور با موفقیت تغییر کرد.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "تغییر رمز عبور انجام نشد."); }
    finally { setBusy(false); }
  }

  async function saveProfile() {
    const supabase = getAppSupabase();
    if (!supabase || !user) return;
    setBusy(true); setNotice("");
    try {
      const { error } = await supabase.from("app_profiles").upsert({ user_id: user.id, display_name: displayName.trim() || null, updated_at: new Date().toISOString() });
      if(error)throw error;
      setNotice("پروفایل ذخیره شد.");
    } catch(error) { setNotice(error instanceof Error?error.message:"ذخیره پروفایل انجام نشد."); }
    finally { setBusy(false); }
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
      setSelectedModel(result.models?.includes("openai/gpt-oss-120b") ? "openai/gpt-oss-120b" : result.models?.[0] ?? "");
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
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", { body: { action: "delete_ditfa_key" } });
      const result = (data ?? {}) as GatewayResult;
      if(error||result.error)throw new Error(result.error||await gatewayErrorMessage(error,"حذف کلید Ditfa انجام نشد."));
      setDitfaFingerprint("");
      setNotice("کلید Ditfa حذف شد.");
    } catch(error) { setNotice(error instanceof Error?error.message:"حذف کلید Ditfa انجام نشد."); }
    finally { setBusy(false); }
  }

  async function deleteKey() {
    const supabase = getAppSupabase();
    if (!supabase || !window.confirm("کلید Groq ذخیره‌شده حذف شود؟")) return;
    setBusy(true); setNotice("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", { body: { action: "delete_key" } });
      const result = (data ?? {}) as GatewayResult;
      if(error||result.error)throw new Error(result.error||await gatewayErrorMessage(error,"حذف کلید انجام نشد."));
      setModels([]);setSelectedModel("");setFingerprint("");
      setNotice("کلید ذخیره‌شده حذف شد.");
    } catch(error) { setNotice(error instanceof Error?error.message:"حذف کلید انجام نشد."); }
    finally { setBusy(false); }
  }

  async function resendConfirmation() {
    const supabase=getAppSupabase();
    if(!supabase||!email.trim())return;
    setBusy(true);setNotice("");
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (!isAllowedSignupEmail(normalizedEmail)) {
        setNotice("برای ارسال لینک تأیید، از یکی از سرویس‌دهندگان ایمیل پشتیبانی‌شده استفاده کنید.");
        return;
      }
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: normalizedEmail,
        options: { emailRedirectTo: getAuthRedirectUrl() },
      });
      if (error) throw error;
      setNotice("در صورت وجود حساب تأییدنشده، لینک تأیید دوباره ارسال می‌شود. صندوق ورودی و هرزنامه را بررسی کنید.");
    } catch (error) {
      setNotice(authErrorMessage(error, "ارسال مجدد لینک تأیید انجام نشد. کمی بعد دوباره تلاش کنید."));
    }
    finally{setBusy(false);}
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
    if(prompt.length>30000){setNotice("پیام آزمایشی نباید بیشتر از ۳۰ هزار نویسه باشد.");return;}
    setBusy(true); setNotice(""); setAnswer("");
    try {
      const { data, error } = await supabase.functions.invoke("ai-gateway", {
        body: { action: "chat", model: selectedModel, messages: [{ role: "user", content: prompt.trim() }], maxTokens: 1200 },
      });
      const result = (data ?? {}) as GatewayResult;
      if (error || result.error) setNotice(result.error || await gatewayErrorMessage(error, "پاسخی دریافت نشد."));
      else setAnswer(result.content ?? "");
    } catch(error) { setNotice(error instanceof Error?error.message:"دریافت پاسخ ناموفق بود."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    const supabase = getAppSupabase();
    if (!supabase) return;
    setBusy(true);
    try { const {error}=await supabase.auth.signOut();if(error)throw error;setUser(null);setModels([]);setFingerprint("");setDitfaFingerprint("");setAnswer("");setNotice("از حساب خارج شدید."); }
    catch(error){setNotice(error instanceof Error?error.message:"خروج از حساب انجام نشد.");}
    finally{setBusy(false);}
  }

  async function checkBazaarUpdates() {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") { setNotice("بررسی به‌روزرسانی بازار فقط در نسخه اندروید در دسترس است."); return; }
    setCheckingBazaarUpdate(true); setNotice("");
    try {
      const [version, automatic] = await Promise.all([BazaarUpdaterBridge.getNewVersionState(), BazaarUpdaterBridge.getAutoUpdateState()]);
      setBazaarUpdateStatus({ version: version.state || "UNKNOWN", automatic: automatic.state || "NOT_SUPPORTED", error: [version.error, automatic.error].filter(Boolean).join(" · ") });
    } catch (error) {
      setBazaarUpdateStatus({ version: "UNKNOWN", automatic: "NOT_SUPPORTED", error: error instanceof Error ? error.message : "بررسی وضعیت بازار انجام نشد." });
    } finally { setCheckingBazaarUpdate(false); }
  }
  async function openBazaarUpdate() {
    setBusy(true); setNotice("");
    try { await BazaarUpdaterBridge.updateApplication(); setNotice("درخواست باز کردن صفحه به‌روزرسانی در کافه‌بازار ارسال شد."); }
    catch (error) { setNotice(error instanceof Error ? error.message : "باز کردن کافه‌بازار برای به‌روزرسانی ناموفق بود."); }
    finally { setBusy(false); }
  }
  async function enableBazaarAutoUpdate() {
    setBusy(true); setNotice("");
    try { await BazaarUpdaterBridge.enableAutoUpdate(); setNotice("صفحه تنظیمات به‌روزرسانی خودکار بازار باز شد. فعال‌سازی نهایی را در خود بازار تأیید کنید."); }
    catch (error) { setNotice(error instanceof Error ? error.message : "فعال‌سازی به‌روزرسانی خودکار ممکن نشد."); }
    finally { setBusy(false); }
  }
  async function installDownloadedBazaarUpdate() {
    setBusy(true); setNotice("");
    try { const result = await BazaarUpdaterBridge.installDownloadedUpdate(); setNotice(result.message || "درخواست نصب نسخه دانلودشده به بازار ارسال شد."); }
    catch {
      try {
        await BazaarUpdaterBridge.updateApplication();
        setNotice("نصب نسخه دانلودشده از این مسیر انجام نشد؛ صفحه به‌روزرسانی معمولی کافه‌بازار باز شد.");
      } catch (fallbackError) {
        setNotice(fallbackError instanceof Error ? fallbackError.message : "تکمیل نصب ممکن نشد. صفحه اپلیکیشن را مستقیماً در کافه‌بازار باز کنید.");
      }
    } finally { setBusy(false); }
  }

  async function diagnoseBazaarToken() {
    const supabase = getAppSupabase();
    if (!supabase || user?.email?.trim().toLowerCase() !== "tusancofeenet@gmail.com") {
      setNotice("این آزمون فقط برای حساب مالک مجاز است.");
      return;
    }
    setBusy(true);
    setNotice("");
    setBazaarDiagnostic(null);
    try {
      const { data, error } = await supabase.functions.invoke("bazaar-payment", {
        body: { action: "diagnose_bazaar_token" },
      });
      let payload = (data ?? {}) as Record<string, unknown>;
      if (error && error && typeof error === "object" && "context" in error) {
        const context = (error as { context?: unknown }).context;
        if (context instanceof Response) {
          try { payload = await context.clone().json() as Record<string, unknown>; } catch { /* Keep the safe SDK error below. */ }
        }
      }
      const safeResult: Record<string, unknown> = {};
      for (const key of ["ok", "stage", "httpStatus", "accessTokenIssued", "expiresInSeconds", "packageName", "missingSecrets", "error"]) {
        if (key in payload) safeResult[key] = payload[key];
      }
      if (error && !("error" in safeResult)) safeResult.error = "درخواست تشخیصی به تابع Supabase نرسید یا پاسخ قابل‌خواندن نبود.";
      setBazaarDiagnostic(safeResult);
    } catch {
      setBazaarDiagnostic({ error: "اجرای آزمون ناموفق بود. اتصال اینترنت و نشست حساب را بررسی کنید." });
    } finally {
      setBusy(false);
    }
  }

  const compactAuthHeader = !loading && configured && !user && !recoveryMode;

  return <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-20 pt-3 sm:px-6 sm:pt-6">
    {compactAuthHeader ? (
      <header className="mb-3 flex items-center justify-between gap-3 rounded-2xl bg-[#082337] px-4 py-3 text-white shadow-sm">
        <Link href="/tools" className="inline-flex shrink-0 items-center gap-1.5 text-xs text-slate-300"><ArrowRight size={15}/>بازگشت</Link>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10"><Bot size={19}/></span>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-black">پروفایل هوش مصنوعی</h1>
            <p className="mt-0.5 text-[10px] text-slate-300">حساب کاربری توسن</p>
          </div>
        </div>
      </header>
    ) : (
      <header className="tool-workspace-hero mb-6 rounded-3xl bg-[#082337] p-5 text-white sm:p-7">
        <Link href="/tools" className="inline-flex items-center gap-2 text-sm text-slate-300"><ArrowRight size={16}/>بازگشت به ابزارها</Link>
        <div className="mt-5 flex items-center justify-between"><span className="rounded-xl bg-white/10 p-3"><Bot size={26}/></span><span className="flex items-center gap-1 rounded-full bg-sky-400/15 px-3 py-1 text-xs font-bold text-sky-100"><Wifi size={13}/>حساب و هوش مصنوعی آنلاین</span></div>
        <h1 className="mt-4 text-2xl font-black">پروفایل هوش مصنوعی</h1>
        <p className="mt-2 text-sm leading-7 text-slate-300">مدیریت حساب کاربری توسن و کلیدهای اختصاصی Groq و Ditfa.</p>
      </header>
    )}

    {recoveryMode && user ? <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7"><h2 className="text-lg font-black">تعیین رمز عبور جدید</h2><p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">رمز عبور جدید حساب خود را وارد کنید.</p><label className="mt-4 block text-sm font-bold">رمز عبور جدید<input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} minLength={8} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label><button type="button" disabled={busy||newPassword.length<8} onClick={updatePassword} className="mt-4 min-h-12 w-full rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?"در حال ذخیره…":"ثبت رمز عبور جدید"}</button></section> : !configured ? <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm leading-8 text-amber-950">
      <strong>اتصال پایگاه داده هنوز پیکربندی نشده است.</strong>
      <p>پس از انتخاب پروژه مستقل Supabase، نشانی پروژه و کلید عمومی آن باید در متغیرهای زمان ساخت اپ تنظیم شوند.</p>
      <code dir="ltr" className="mt-3 block overflow-x-auto rounded-lg bg-white p-3 text-xs">NEXT_PUBLIC_SUPABASE_URL</code>
      <code dir="ltr" className="mt-2 block overflow-x-auto rounded-lg bg-white p-3 text-xs">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>
    </section> : loading ? <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--border)] p-8"><LoaderCircle className="animate-spin"/>در حال بررسی حساب...</div> : !user ? <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7">
      <div className="mb-5 flex gap-2 rounded-xl bg-[var(--surface-muted)] p-1"><button onClick={()=>setMode("signin")} className={`flex-1 rounded-lg p-3 text-sm font-bold ${mode==="signin"?"bg-[var(--surface)] shadow-sm":""}`}>ورود</button><button onClick={()=>setMode("signup")} className={`flex-1 rounded-lg p-3 text-sm font-bold ${mode==="signup"?"bg-[var(--surface)] shadow-sm":""}`}>ایجاد حساب</button></div>
      {mode==="signup"&&<label className="mb-3 block text-sm font-bold">نام نمایشی<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={80} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>}
      <label className="mb-3 block text-sm font-bold">ایمیل<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>
      <label className="block text-sm font-bold">رمز عبور<div className="mt-2 flex min-h-12 items-center rounded-xl border border-[var(--border)]"><input type={showPassword?"text":"password"} autoComplete={mode==="signup"?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} className="min-w-0 flex-1 bg-transparent px-3 outline-none"/><button type="button" onClick={()=>setShowPassword(!showPassword)} className="px-3 text-[var(--text-muted)]" aria-label="نمایش رمز عبور">{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>
      {mode==="signup"&&<p className="mt-2 text-xs leading-6 text-[var(--text-muted)]">رمز عبور باید حداقل ۸ نویسه داشته باشد. ثبت‌نام با ایمیل‌های معتبر و پشتیبانی‌شده انجام می‌شود.</p>}
      <button disabled={busy||!email.trim()||password.length<(mode==="signup"?8:6)} onClick={submitAuth} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin"/>:mode==="signup"?"ایجاد حساب":"ورود به حساب"}</button>
      <div className="my-4 flex items-center gap-3 text-xs text-[var(--text-muted)]"><span className="h-px flex-1 bg-[var(--border)]"/><span>یا</span><span className="h-px flex-1 bg-[var(--border)]"/></div>
      <button type="button" disabled={busy} onClick={signInWithGoogle} className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] font-bold transition hover:bg-[var(--surface-muted)] disabled:opacity-50">
        <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5"><path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#FF3D00" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#4CAF50" d="M12.6 27.5a12 12 0 0 1 0-7v-5.3H5.8a20 20 0 0 0 0 17.6l6.8-5.3Z"/><path fill="#1976D2" d="M24 12.1c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6.1 29.5 4 24 4A20 20 0 0 0 5.8 15.2l6.8 5.3c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>
        ورود با حساب Google
      </button>
      {pendingConfirmation&&<button type="button" disabled={busy||!email.trim()} onClick={resendConfirmation} className="mt-3 w-full rounded-xl border border-[var(--border)] p-3 text-sm font-bold">ارسال مجدد لینک تأیید ایمیل</button>}
      {mode==="signin"&&<button type="button" disabled={busy||!email.trim()} onClick={requestPasswordReset} className="mt-3 w-full rounded-xl border border-[var(--border)] p-3 text-sm font-bold text-[var(--primary)]">فراموشی رمز عبور</button>}
    </section> : <div className="space-y-4">
      <ProfilePanel title="پروفایل اپلیکیشن">
        <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-black"><UserRound size={19}/>پروفایل اپلیکیشن</h2><button onClick={signOut} className="flex items-center gap-1 text-xs font-bold text-[var(--text-muted)]"><LogOut size={15}/>خروج</button></div>
        <p dir="ltr" className="mt-2 break-all text-left text-xs text-[var(--text-muted)]">{user.email}</p>
        <label className="mt-4 block text-sm font-bold">نام نمایشی<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={80} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>
        <button disabled={busy} onClick={saveProfile} className="mt-3 rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-sm font-bold">ذخیره پروفایل</button>
      </ProfilePanel>

      <ProfilePanel title="به‌روزرسانی اپلیکیشن">
        <h2 className="flex items-center gap-2 font-black"><RefreshCw size={19}/>به‌روزرسانی از کافه‌بازار</h2>
        <p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">نسخه جدید را از بازار بررسی کنید، نصب نسخه دانلودشده را ادامه دهید یا وضعیت و تنظیمات به‌روزرسانی خودکار را مدیریت کنید.</p>
        <button type="button" disabled={checkingBazaarUpdate || busy} onClick={checkBazaarUpdates} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] font-bold disabled:opacity-50">
          {checkingBazaarUpdate ? <LoaderCircle className="animate-spin"/> : <RefreshCw size={17}/>}بررسی وضعیت به‌روزرسانی
        </button>
        {Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android" ? <>
          <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-sm leading-7">
            <p>وضعیت نسخه: <b>{bazaarUpdateStatus.version === "NO_NEW_VERSION" ? "برنامه به‌روز است" : bazaarUpdateStatus.version === "NEW_VERSION_AVAILABLE" ? "نسخه جدید موجود است" : bazaarUpdateStatus.version === "NEW_VERSION_DOWNLOADED" ? "نسخه جدید دانلود شده و آماده نصب است" : "هنوز بررسی نشده یا وضعیت نامشخص است"}</b></p>
            <p>به‌روزرسانی خودکار: <b>{bazaarUpdateStatus.automatic === "ENABLED" ? "فعال" : bazaarUpdateStatus.automatic === "DISABLED" ? "غیرفعال" : "پشتیبانی نمی‌شود یا هنوز بررسی نشده است"}</b></p>
            {bazaarUpdateStatus.error && <p className="mt-1 text-xs text-[var(--text-muted)]">{bazaarUpdateStatus.error}</p>}
          </div>
          {bazaarUpdateStatus.version === "NEW_VERSION_AVAILABLE" && <button type="button" disabled={busy} onClick={openBazaarUpdate} className="mt-3 min-h-12 w-full rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-50">به‌روزرسانی در کافه‌بازار</button>}
          {bazaarUpdateStatus.version === "NEW_VERSION_DOWNLOADED" && <button type="button" disabled={busy} onClick={installDownloadedBazaarUpdate} className="mt-3 min-h-12 w-full rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-50">تکمیل نصب نسخه دانلودشده</button>}
          {bazaarUpdateStatus.automatic === "DISABLED" && <button type="button" disabled={busy} onClick={enableBazaarAutoUpdate} className="mt-3 min-h-12 w-full rounded-xl border border-[var(--primary)] px-4 font-bold text-[var(--primary)] disabled:opacity-50">فعال‌سازی به‌روزرسانی خودکار بازار</button>}
          {bazaarUpdateStatus.version === "UNKNOWN" && <button type="button" disabled={busy} onClick={openBazaarUpdate} className="mt-3 min-h-12 w-full rounded-xl border border-[var(--border)] px-4 font-bold disabled:opacity-50">باز کردن صفحه توسن در بازار</button>}
        </> : <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-900">این قابلیت فقط در نسخه اندرویدی نصب‌شده از کافه‌بازار فعال است.</p>}
      </ProfilePanel>

      {user.email?.trim().toLowerCase() === "tusancofeenet@gmail.com" && <ProfilePanel title="آزمون اتصال توسعه‌دهنده کافه‌بازار">
        <h2 className="flex items-center gap-2 font-black"><ShieldCheck size={19}/>بررسی امن دریافت Access Token</h2>
        <p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">این آزمون فقط اعتبار Refresh Token و دریافت Access Token را بررسی می‌کند. هیچ خریدی انجام نمی‌شود و مقدار هیچ توکنی نمایش داده یا ذخیره نمی‌شود.</p>
        <button type="button" disabled={busy} onClick={diagnoseBazaarToken} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin"/>:"اجرای آزمون اتصال بازار"}</button>
        {bazaarDiagnostic && <div role="status" className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-sm leading-7">
          <strong>{bazaarDiagnostic.ok === true ? "دریافت Access Token موفق بود." : "نتیجه آزمون"}</strong>
          {typeof bazaarDiagnostic.stage === "string" && <p>مرحله: <b dir="ltr">{bazaarDiagnostic.stage}</b></p>}
          {typeof bazaarDiagnostic.httpStatus === "number" && <p>کد پاسخ بازار: <b dir="ltr">{bazaarDiagnostic.httpStatus}</b></p>}
          {typeof bazaarDiagnostic.accessTokenIssued === "boolean" && <p>Access Token دریافت شد: <b>{bazaarDiagnostic.accessTokenIssued ? "بله" : "خیر"}</b></p>}
          {typeof bazaarDiagnostic.expiresInSeconds === "number" && <p>مدت اعتبار: <b dir="ltr">{bazaarDiagnostic.expiresInSeconds} ثانیه</b></p>}
          {typeof bazaarDiagnostic.packageName === "string" && <p>شناسه بسته: <b dir="ltr">{bazaarDiagnostic.packageName}</b></p>}
          {Array.isArray(bazaarDiagnostic.missingSecrets) && <p>Secretهای مفقود: <b dir="ltr">{bazaarDiagnostic.missingSecrets.filter((v): v is string => typeof v === "string").join(", ") || "هیچ‌کدام"}</b></p>}
          {typeof bazaarDiagnostic.error === "string" && <p className="text-red-600">{bazaarDiagnostic.error}</p>}
        </div>}
      </ProfilePanel>}
      <ProfilePanel title="سهمیه‌های ابزارها">
        <QuotaDashboard />
      </ProfilePanel>

      <ProfilePanel title="Ditfa · تبدیل متن به گفتار فارسی">
        <h2 className="flex items-center gap-2 font-black"><KeyRound size={19}/>Ditfa · تبدیل متن به گفتار فارسی</h2>
        <p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">کلید API درگاه Ditfa را برای تولید فایل صوتی از متن فارسی وارد کنید. اتصال با API واقعی اعتبارسنجی و سپس با AES-GCM در سرور ذخیره می‌شود. کلید باید با sk-dp- شروع شود؛ نیازی به Region نیست.</p>
        <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs leading-6"><strong>روش دریافت کلید Ditfa</strong><ol className="mt-1 list-decimal space-y-1 pr-5"><li>در <a href="https://platform.ditfa.com" target="_blank" rel="noreferrer" className="font-bold text-[var(--primary)] underline">کنسول Ditfa Platform</a> حساب بسازید یا وارد شوید.</li><li>در بخش API Keys کلید جدید بسازید و سقف هزینه و مدل‌های مجاز را تنظیم کنید.</li><li>کلید با پیشوند <code dir="ltr">sk-dp-</code> فقط هنگام ساخت نمایش داده می‌شود؛ همان لحظه کپی و در اینجا وارد کنید.</li></ol><p className="mt-2">این سرویس از اعتبار پیش‌پرداختی دلاری استفاده می‌کند. <a href="https://ditfa.com/docs/api" target="_blank" rel="noreferrer" className="font-bold underline">راهنمای رسمی API و هزینه‌ها</a></p></div>
        {ditfaFingerprint && <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800"><ShieldCheck size={18}/>Ditfa متصل است · شناسه {ditfaFingerprint}</div>}
        <label className="mt-4 block text-sm font-bold">Ditfa API Key<input dir="ltr" autoComplete="off" spellCheck={false} type="password" value={ditfaApiKey} onChange={e=>setDitfaApiKey(e.target.value)} placeholder="sk-dp-..." className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-transparent px-3"/></label>
        <button disabled={busy||!ditfaApiKey.trim()} onClick={saveDitfaKey} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-black text-white disabled:opacity-50">{busy?<LoaderCircle className="animate-spin"/>:"اعتبارسنجی و ذخیره امن کلید Ditfa"}</button>
        {ditfaFingerprint && <button onClick={deleteDitfaKey} disabled={busy} className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-red-600"><Trash2 size={15}/>حذف کلید Ditfa</button>}
        <p className="mt-3 text-xs leading-6 text-[var(--text-muted)]">سهمیه رایگان و محدودیت هر مدل تابع طرح و حساب Ditfa است.</p>
      </ProfilePanel>

      <ProfilePanel title="کلید شخصی Groq">
        <h2 className="flex items-center gap-2 font-black"><KeyRound size={19}/>کلید شخصی Groq</h2>
        <p className="mt-2 text-sm leading-7 text-[var(--text-muted)]">کلید Groq فقط برای اعتبارسنجی ارسال و سپس در سرور با AES-GCM رمزگذاری می‌شود. مدل پیش‌فرض ابزارهای متنی openai/gpt-oss-120b است؛ کلید خام در مرورگر یا APK نگهداری نمی‌شود.</p>
        <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs leading-6"><strong>روش دریافت کلید Groq</strong><ol className="mt-1 list-decimal space-y-1 pr-5"><li>در <a href="https://console.groq.com" target="_blank" rel="noreferrer" className="font-bold text-[var(--primary)] underline">Groq Console</a> ثبت‌نام و وارد شوید.</li><li>صفحه <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="font-bold text-[var(--primary)] underline">API Keys</a> را باز کنید.</li><li>Create API Key را بزنید، نام کلید را تعیین و مقدار کامل با پیشوند <code dir="ltr">gsk_</code> را همان لحظه کپی کنید؛ بعداً دوباره نمایش داده نمی‌شود.</li><li>کلید را در این بخش وارد و «اعتبارسنجی و ذخیره امن» را انتخاب کنید.</li></ol><a href="https://console.groq.com/docs/quickstart" target="_blank" rel="noreferrer" className="mt-2 inline-block font-bold text-[var(--primary)] underline">راهنمای رسمی Groq API</a></div>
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
      <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm leading-7 text-sky-950"><div className="flex items-center gap-2 font-black"><CheckCircle2 size={18}/>آماده‌سازی اشتراک مستقل</div><p className="mt-1">ساختار حساب و اشتراک آماده است. سهمیه‌های رایگان از سمت سرور محاسبه و ثبت می‌شوند؛ خرید اشتراک تا تکمیل تنظیمات و آزمون نهایی درگاه فعال نخواهد شد.</p></section>
    </div>}
    {notice&&<p role="status" className="mt-4 rounded-xl bg-[var(--surface-muted)] p-3 text-sm leading-7">{notice}</p>}
  </main>;
}

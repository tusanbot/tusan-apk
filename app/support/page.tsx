"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { ArrowRight, Bug, CheckCircle2, ChevronLeft, Headset, Mail, MessageCircle, Phone, Send, ShieldCheck, Smartphone } from "lucide-react";
import { getAppSupabase } from "@/lib/supabase/client";
import { supportContacts, supportContactEnvironment } from "@/lib/support-config";

const channels = [
  { id: "eitaa", label: "ایتا", description: "ارتباط با پشتیبانی در ایتا", href: supportContacts.eitaa, icon: MessageCircle },
  { id: "rubika", label: "روبیکا", description: "ارسال پیام در روبیکا", href: supportContacts.rubika, icon: MessageCircle },
  { id: "bale", label: "بله", description: "گفت‌وگو در پیام‌رسان بله", href: supportContacts.bale, icon: MessageCircle },
  { id: "telegram", label: "تلگرام", description: "ارتباط در تلگرام", href: supportContacts.telegram, icon: Send },
];

type Category = "problem" | "question" | "suggestion" | "other";

export default function SupportPage() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [category, setCategory] = useState<Category>("problem");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeKind, setNoticeKind] = useState<"success" | "error">("success");

  useEffect(() => {
    const supabase = getAppSupabase();
    if (!supabase) { setAuthLoading(false); return; }
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null);
    });
    void supabase.auth.getSession().then(({ data: sessionData }) => {
      if (active) setUser(sessionData.session?.user ?? null);
    }).finally(() => { if (active) setAuthLoading(false); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  async function submitRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < 3 || cleanMessage.length < 10) {
      setNoticeKind("error");
      setNotice("عنوان باید حداقل ۳ و متن پیام حداقل ۱۰ نویسه باشد.");
      return;
    }
    const supabase = getAppSupabase();
    if (!supabase || !user) {
      setNoticeKind("error");
      setNotice("برای ثبت و پیگیری پیام، ابتدا وارد حساب کاربری شوید.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.from("support_requests").insert({
        user_id: user.id,
        category,
        subject: cleanSubject,
        message: cleanMessage,
        contact_email: email.trim() || user.email || null,
        contact_phone: phone.trim() || null,
      });
      if (error) throw error;
      setSubject("");
      setMessage("");
      setNoticeKind("success");
      setNotice("پیام شما با موفقیت ثبت شد. درخواست به حساب کاربری‌تان متصل است.");
    } catch (error) {
      setNoticeKind("error");
      setNotice(error instanceof Error ? error.message : "ثبت پیام انجام نشد. اتصال اینترنت را بررسی کنید.");
    } finally {
      setBusy(false);
    }
  }

  const configuredChannels = channels.filter(channel => Boolean(channel.href));
  const missingContacts = supportContactEnvironment.filter(key => {
    const value = key === "NEXT_PUBLIC_SUPPORT_PHONE" ? supportContacts.phone
      : key === "NEXT_PUBLIC_SUPPORT_EITAA_URL" ? supportContacts.eitaa
      : key === "NEXT_PUBLIC_SUPPORT_RUBIKA_URL" ? supportContacts.rubika
      : key === "NEXT_PUBLIC_SUPPORT_BALE_URL" ? supportContacts.bale
      : supportContacts.telegram;
    return !value;
  });

  return <main dir="rtl" className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-24 pt-6 sm:px-6">
    <header className="mb-6 rounded-3xl bg-gradient-to-br from-[#082337] to-[#0b554c] p-5 text-white shadow-lg sm:p-7">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-slate-300"><ArrowRight size={16}/>بازگشت به خانه</Link>
      <div className="mt-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10"><Headset size={25}/></div>
      <h1 className="mt-4 text-2xl font-black">گزارش مشکل و پشتیبانی</h1>
      <p className="mt-2 text-sm leading-7 text-slate-300">برای گزارش خطا، دریافت راهنمایی یا ارسال پیشنهاد از راه ارتباطی دلخواهت استفاده کن.</p>
    </header>

    <section className="mb-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="mb-4 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--primary)]"><Phone size={20}/></span><div><h2 className="font-black">تماس تلفنی با پشتیبانی</h2><p className="mt-1 text-xs text-[var(--text-muted)]">برای ارتباط مستقیم با کارشناسان</p></div></div>
      {supportContacts.phone ? <a href={`tel:${supportContacts.phone.replace(/[^+\d]/g, "")}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-bold text-white"><Phone size={17}/>تماس با پشتیبانی</a> : <p className="rounded-xl bg-[var(--surface-muted)] p-3 text-sm text-[var(--text-muted)]">شماره تماس پشتیبانی هنوز در تنظیمات انتشار برنامه ثبت نشده است.</p>}
    </section>

    <section className="mb-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="mb-4 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--primary)]"><Smartphone size={20}/></span><div><h2 className="font-black">پشتیبانی از طریق پیام‌رسان‌ها</h2><p className="mt-1 text-xs text-[var(--text-muted)]">یکی از پیام‌رسان‌های زیر را انتخاب کن.</p></div></div>
      <div className="grid grid-cols-2 gap-3">
        {channels.map(({id,label,description,href,icon:Icon}) => href ? <a key={id} href={href} target="_blank" rel="noopener noreferrer" className="flex min-h-[86px] items-center gap-3 rounded-2xl border border-[var(--border)] p-3 text-[var(--text)] transition hover:border-[var(--primary)]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--primary)]"><Icon size={19}/></span><span><strong className="block text-sm">{label}</strong><small className="mt-1 block text-[var(--text-muted)]">{description}</small></span><ChevronLeft size={16} className="mr-auto text-[var(--text-muted)]"/></a> : <div key={id} className="flex min-h-[86px] items-center gap-3 rounded-2xl border border-dashed border-[var(--border)] p-3 opacity-60"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--text-muted)]"><Icon size={19}/></span><span><strong className="block text-sm">{label}</strong><small className="mt-1 block text-[var(--text-muted)]">لینک پشتیبانی در حال ثبت</small></span></div>)}
      </div>
    </section>

    <section className="mb-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <div className="mb-4 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--primary)]"><Bug size={20}/></span><div><h2 className="font-black">ارسال پیام و گزارش مشکل</h2><p className="mt-1 text-xs text-[var(--text-muted)]">پیام در سامانه پشتیبانی ثبت و به حساب شما متصل می‌شود.</p></div></div>
      {authLoading ? <p className="rounded-xl bg-[var(--surface-muted)] p-4 text-sm text-[var(--text-muted)]">در حال بررسی حساب کاربری…</p> : !user ? <div className="rounded-2xl bg-[var(--surface-muted)] p-4"><p className="text-sm leading-7 text-[var(--text-muted)]">برای ثبت و پیگیری پیام از داخل برنامه، ابتدا وارد حساب کاربری شو.</p><Link href="/tools/ai-profile" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-bold text-white">ورود یا ایجاد حساب<ChevronLeft size={16}/></Link></div> : <form onSubmit={submitRequest} className="space-y-4">
        <label className="block text-sm font-bold">موضوع پیام<select value={category} onChange={e=>setCategory(e.target.value as Category)} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"><option value="problem">گزارش مشکل یا خطا</option><option value="question">درخواست راهنمایی</option><option value="suggestion">پیشنهاد یا بهبود</option><option value="other">سایر موارد</option></select></label>
        <label className="block text-sm font-bold">عنوان<input required minLength={3} maxLength={120} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="مثلاً خطا هنگام ذخیره فایل PDF" className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"/></label>
        <label className="block text-sm font-bold">شرح پیام<textarea required minLength={10} maxLength={5000} rows={5} value={message} onChange={e=>setMessage(e.target.value)} placeholder="مراحل بروز مشکل یا توضیحات درخواستت را بنویس…" className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 leading-7"/></label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="block text-sm font-bold">ایمیل برای پاسخ (اختیاری)<input type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder={user.email || "name@example.com"} className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"/></label><label className="block text-sm font-bold">شماره تماس (اختیاری)<input type="tel" maxLength={32} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="شماره تماس" className="mt-2 min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"/></label></div>
        <button type="submit" disabled={busy} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 font-black text-white disabled:opacity-50">{busy?"در حال ثبت پیام…":<><Send size={17}/>ارسال پیام به پشتیبانی</>}</button>
      </form>}
      {notice && <p role="status" className={`mt-4 rounded-xl p-3 text-sm leading-7 ${noticeKind==="success"?"bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200":"bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-200"}`}>{notice}</p>}
    </section>

    <div className="flex items-start gap-3 rounded-2xl border border-[var(--border)] p-4 text-xs leading-6 text-[var(--text-muted)]"><ShieldCheck size={18} className="mt-1 shrink-0 text-[var(--primary)]"/><p>پیام‌های ثبت‌شده فقط برای حساب ارسال‌کننده قابل مشاهده‌اند. اطلاعات تماس صرفاً برای پیگیری درخواست استفاده می‌شود.</p></div>
    {missingContacts.length>0 && <p className="mt-3 text-center text-[11px] leading-6 text-[var(--text-muted)]">برای فعال‌سازی کامل راه‌های تماس، شماره تلفن و لینک رسمی پیام‌رسان‌ها باید در تنظیمات انتشار برنامه ثبت شوند.</p>}
  </main>;
}

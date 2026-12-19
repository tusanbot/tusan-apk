"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CalendarDays, Check, Crown, ShieldCheck, Sparkles, X } from "lucide-react";
import { getAppSupabase } from "@/lib/supabase/client";
import { toolQuotaPolicies, toolFeaturePolicies } from "@/lib/subscription/tool-policies";
import { getBazaarBillingStatus, isNativeAndroid, purchaseBazaarSubscription, restoreBazaarSubscriptions, type BazaarBillingStatus } from "@/lib/billing/bazaar";

type Period = { duration_months: number; price_amount: number | null; currency: string; checkout_enabled: boolean };
type Entitlements = { authenticated?: boolean; plan_code?: string; plan_title?: string; ads_free?: boolean; subscription?: { current_period_end?: string | null; period_months?: number | null; cancel_at_period_end?: boolean } | null };

const durationLabels: Record<number, string> = { 1: "یک‌ماهه", 3: "سه‌ماهه", 6: "شش‌ماهه", 12: "یک‌ساله" };
const durationDescriptions: Record<number, string> = { 1: "شروع با تعهد کوتاه‌مدت", 3: "حدود ۵٫۴٪ تخفیف نسبت به پرداخت ماهانه", 6: "حدود ۹٫۹٪ تخفیف نسبت به پرداخت ماهانه", 12: "دو ماه رایگان؛ اقتصادی‌ترین انتخاب" };

function formatPrice(amount: number | null, currency: string) {
  if (amount === null) return "قیمت به‌زودی اعلام می‌شود";
  return new Intl.NumberFormat("fa-IR").format(currency === "IRR" ? amount / 10 : amount) + (currency === "IRR" ? " تومان" : " " + currency);
}

export default function SubscriptionPage() {
  const [periods, setPeriods] = useState<Period[]>([]);
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [checkoutBusy, setCheckoutBusy] = useState(0);
  const [paymentNotice, setPaymentNotice] = useState("");
  const [nativeAndroid, setNativeAndroid] = useState(false);
  const [bazaarStatus, setBazaarStatus] = useState<BazaarBillingStatus | null>(null);
  const [bazaarSubscription, setBazaarSubscription] = useState<{ autoRenewing: boolean; periodEnd: string | null } | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  useEffect(() => {
    const native = isNativeAndroid();
    setNativeAndroid(native);
    if (native) void getBazaarBillingStatus().then(setBazaarStatus).catch(() => setBazaarStatus(null));
  }, []);
  useEffect(() => {
    const payment = new URLSearchParams(window.location.search).get("payment");
    if (payment === "success") setPaymentNotice("پرداخت تأیید شد و اشتراک توسن پلاس فعال شد.");
    else if (payment === "activation-pending") setPaymentNotice("پرداخت تأیید شده اما فعال‌سازی اشتراک هنوز کامل نشده است؛ سفارش برای پیگیری محفوظ است.");
    else if (payment === "cancelled") setPaymentNotice("پرداخت توسط شما لغو شد.");
    else if (payment) setPaymentNotice("پرداخت کامل نشد یا تأیید آن ناموفق بود. در صورت کسر وجه، با پشتیبانی تماس بگیرید.");
  }, []);
  useEffect(() => {
    let alive = true;
    async function load() {
      const native = isNativeAndroid();
      const supabase = getAppSupabase();
      if (!supabase) { if (alive) { setError("اتصال حساب کاربری در دسترس نیست."); setLoading(false); } return; }
      const [periodResult, sessionResult] = await Promise.all([
        supabase.from("subscription_periods").select("duration_months,price_amount,currency,checkout_enabled").eq("plan_code", "plus").order("display_order"),
        supabase.auth.getSession()
      ]);
      if (!alive) return;
      if (periodResult.error) setError("اطلاعات دوره‌های اشتراک دریافت نشد؛ لطفاً اتصال اینترنت را بررسی کنید.");
      else setPeriods((periodResult.data ?? []) as Period[]);
      if (sessionResult.data.session) {
        const result = await supabase.rpc("get_my_entitlements");
        if (alive && !result.error) setEntitlements(result.data as Entitlements);
        if (native) {
          // Reconcile against Bazaar's Developer API before displaying renewal state.
          // A client-side receipt flag alone is not authoritative.
          const { data: billing } = await supabase.functions.invoke("bazaar-payment", {
            body: { action: "refresh_my_subscription" },
          });
          if (alive && billing?.ok && billing.refreshed === true && typeof billing.autoRenewing === "boolean") {
            setBazaarSubscription({
              autoRenewing: billing.autoRenewing,
              periodEnd: typeof billing.periodEnd === "string" ? billing.periodEnd : null,
            });
            const refreshedEntitlements = await supabase.rpc("get_my_entitlements");
            if (alive && !refreshedEntitlements.error) setEntitlements(refreshedEntitlements.data as Entitlements);
          }
        }
      } else setEntitlements({ authenticated: false, plan_code: "free", plan_title: "رایگان", ads_free: false });
      if (alive) setLoading(false);
    }
    void load();
    return () => { alive = false; };
  }, []);

  async function refreshEntitlements() {
    const supabase = getAppSupabase();
    if (!supabase) return;
    const result = await supabase.rpc("get_my_entitlements");
    if (!result.error) setEntitlements(result.data as Entitlements);
  }

  async function startCheckout(months:number) {
    if(checkoutBusy||activePlus)return;
    setCheckoutBusy(months);setError("");setPaymentNotice("");
    try {
      const supabase=getAppSupabase();
      if(!supabase)throw new Error("اتصال حساب کاربری در دسترس نیست.");

      if (nativeAndroid) {
        let status = await getBazaarBillingStatus();
        setBazaarStatus(status);
        if (!status.configured) throw new Error("کلید عمومی پرداخت کافه‌بازار هنوز در نسخه انتشار تنظیم نشده است.");
        if (!status.installed) throw new Error("برای خرید، ابتدا برنامه کافه‌بازار را نصب و وارد حساب خود شوید.");
        for (let attempt = 0; !status.connected && attempt < 8; attempt++) {
          await new Promise(resolve => setTimeout(resolve, 400));
          status = await getBazaarBillingStatus();
          setBazaarStatus(status);
        }
        if (!status.connected) throw new Error(status.error || "ارتباط با سرویس پرداخت کافه‌بازار برقرار نشد.");

        const {data: order, error: orderError} = await supabase.functions.invoke("bazaar-payment", {
          body: {action:"create_order", months, idempotencyKey:crypto.randomUUID()}
        });
        if (orderError) throw orderError;
        if (order?.alreadyPaid) {
          await refreshEntitlements();
          setPaymentNotice("این سفارش قبلاً تأیید شده است؛ وضعیت اشتراک به‌روزرسانی شد.");
          return;
        }
        if (typeof order?.orderId !== "string" || typeof order?.productId !== "string" || typeof order?.payload !== "string") {
          throw new Error(order?.error || "اطلاعات سفارش کافه‌بازار معتبر نیست.");
        }

        const receipt = await purchaseBazaarSubscription(order.productId, order.payload);
        const {data: verification, error: verificationError} = await supabase.functions.invoke("bazaar-payment", {
          body: {action:"verify_receipt", receipt}
        });
        if (verificationError) throw verificationError;
        if (!verification?.ok) throw new Error(verification?.error || "تأیید رسید خرید انجام نشد.");
        await refreshEntitlements();
        setPaymentNotice(verification.alreadyPaid
          ? "این خرید قبلاً ثبت شده بود؛ وضعیت اشتراک بازیابی شد."
          : "پرداخت کافه‌بازار تأیید شد و توسن پلاس فعال شد.");
        return;
      }

      const {data,error:invokeError}=await supabase.functions.invoke("zarinpal-payment",{body:{months,idempotencyKey:crypto.randomUUID()}});
      if(invokeError)throw invokeError;
      if(data?.alreadyPaid===true){
        await refreshEntitlements();
        setPaymentNotice("این سفارش قبلاً تأیید شده است؛ وضعیت اشتراک به‌روزرسانی شد.");
        return;
      }
      if(typeof data?.paymentUrl!=="string"||!data.paymentUrl.startsWith("https://"))throw new Error(data?.error??"لینک پرداخت معتبر دریافت نشد.");
      window.location.assign(data.paymentUrl);
    } catch(e) {
      setError(e instanceof Error?e.message:"شروع پرداخت ناموفق بود.");
    } finally {
      setCheckoutBusy(0);
    }
  }

  async function restoreBazaarPurchases() {
    if (restoreBusy) return;
    setRestoreBusy(true);setError("");setPaymentNotice("");
    try {
      const supabase = getAppSupabase();
      if (!supabase) throw new Error("اتصال حساب کاربری در دسترس نیست.");
      let status = await getBazaarBillingStatus();
      setBazaarStatus(status);
      if (!status.configured || !status.installed) {
        throw new Error(status.error || "برای بازیابی خریدها، کافه‌بازار باید نصب باشد و کلید پرداخت تنظیم شده باشد.");
      }
      for (let attempt = 0; !status.connected && attempt < 8; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 400));
        status = await getBazaarBillingStatus();
        setBazaarStatus(status);
      }
      if (!status.connected) throw new Error(status.error || "ارتباط با کافه‌بازار برقرار نشد.");
      const allPurchases = await restoreBazaarSubscriptions();
      const tosanProductIds = new Set([
        "tosan_plus_1m",
        "tosan_plus_3m",
        "tosan_plus_6m",
        "tosan_plus_12m",
      ]);
      // Poolakey returns every subscription owned by the Bazaar account. Only
      // reconcile Tosan Plus SKUs; unrelated apps must not abort restoration.
      const purchases = allPurchases.filter(receipt => tosanProductIds.has(receipt.productId));
      if (!purchases.length) {
        setPaymentNotice("خرید اشتراک توسن پلاس در حساب کافه‌بازار پیدا نشد.");
        return;
      }
      let verifiedCount = 0;
      for (const receipt of purchases) {
        const {data, error: invokeError} = await supabase.functions.invoke("bazaar-payment", {
          body: {action:"verify_receipt", receipt}
        });
        if (invokeError) throw invokeError;
        if (data?.ok) verifiedCount++;
        else if (data?.reason !== "purchase_not_found") throw new Error(data?.error || "بازیابی یکی از خریدها ناموفق بود.");
      }
      await refreshEntitlements();
      setPaymentNotice(verifiedCount
        ? "خریدهای کافه‌بازار بررسی و وضعیت اشتراک همگام‌سازی شد."
        : "خریدی برای حساب کاربری فعلی توسن پیدا نشد. با همان حسابی وارد شوید که قبلاً خرید را انجام داده‌اید.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "بازیابی خریدها ناموفق بود.");
    } finally {
      setRestoreBusy(false);
    }
  }

  const activePlus = entitlements?.plan_code === "plus";
  const checkoutReady = [1, 3, 6, 12].every(months => {
    const period = periods.find(item => item.duration_months === months);
    return Boolean(period?.checkout_enabled && period.price_amount !== null);
  });
  const endDate = entitlements?.subscription?.current_period_end
    ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "long" }).format(new Date(entitlements.subscription.current_period_end))
    : null;

  return <main className="subscription-page">
    <Link href="/" className="subscription-back"><ArrowRight size={17}/> بازگشت به خانه</Link>
    <section className="subscription-hero">
      <div className="subscription-hero-glow"/>
      <span className="subscription-eyebrow"><Sparkles size={15}/> اشتراک ویژه ابزارهای توسن</span>
      <div className="subscription-hero-icon"><Crown size={34}/></div>
      <h1>با <span>توسن پلاس</span>، فراتر برو</h1>
      <p>ابزارهای بیشتر، امکانات ویژه و تجربه‌ای بدون تبلیغات؛ یک اشتراک برای ارتقای تجربه استفاده از توسن.</p>
      <div className="subscription-current">
        <span className="subscription-current-label">وضعیت حساب شما</span>
        {loading ? <strong>در حال بررسی…</strong> : <strong>{activePlus ? "توسن پلاس فعال" : "پلن رایگان"}</strong>}
        {activePlus && endDate && <small>اعتبار تا {endDate}</small>}
        {activePlus && nativeAndroid && bazaarSubscription && <small>
          {bazaarSubscription.autoRenewing
            ? "تمدید خودکار فعال است."
            : "تمدید خودکار غیرفعال است؛ پس از پایان اعتبار، حساب به پلن رایگان برمی‌گردد."}
        </small>}
        {activePlus && nativeAndroid && bazaarSubscription?.autoRenewing === true && <small>
          برای لغو تمدید خودکار، در برنامه کافه‌بازار به بخش «اشتراک‌های من» بروید. دسترسی توسن پلاس تا پایان دوره فعلی حفظ می‌شود.
        </small>}
      </div>
    </section>

    <section className="subscription-benefits">
      <div><span><ShieldCheck size={19}/></span><strong>حذف تبلیغات</strong><small>در تمام بخش‌های اپلیکیشن</small></div>
      <div><span><BadgeCheck size={19}/></span><strong>امکانات ویژه</strong><small>دسترسی به ابزارهای منتخب پلاس</small></div>
      <div><span><CalendarDays size={19}/></span><strong>انتخاب دوره</strong><small>یک، سه، شش یا دوازده ماه</small></div>
    </section>

    <section className="subscription-plans">
      <div className="subscription-section-heading"><div><span>پلن‌های اشتراک</span><h2>پلن مناسب خودت را انتخاب کن</h2></div><small>{loading ? "در حال دریافت قیمت‌ها…" : checkoutReady ? "قیمت‌ها و خرید فعال هستند" : "قیمت‌ها ثبت شده‌اند؛ خرید هنوز فعال نشده است"}</small></div>
      <div className="subscription-plan-grid">
        <article className="subscription-plan-card free-plan">
          <div className="subscription-plan-top"><span className="subscription-plan-symbol"><ShieldCheck size={22}/></span><span className="subscription-plan-tag">شروع رایگان</span></div>
          <h3>رایگان</h3><p>برای استفاده روزمره از ابزارهای پایه</p>
          <div className="subscription-plan-price">۰ <small>همیشه رایگان</small></div>
          <ul>
            <li><Check size={16}/> ابزارهای پایه</li>
            <li><Check size={16}/> دسترسی به امکانات عمومی</li>
            <li className="muted"><X size={16}/> همراه با تبلیغات</li>
            <li className="muted"><X size={16}/> برخی محدودیت‌های استفاده</li>
          </ul>
          <span className="subscription-plan-current">{!loading && !activePlus ? "پلن فعلی شما" : "بدون هزینه"}</span>
        </article>
        <article className="subscription-plan-card plus-plan">
          <div className="subscription-plan-top"><span className="subscription-plan-symbol"><Crown size={22}/></span><span className="subscription-plan-tag">پیشنهاد ویژه</span></div>
          <h3>توسن پلاس</h3><p>تجربه کامل‌تر با دسترسی ویژه</p>
          <div className="subscription-plan-price">ویژه <small>چهار دوره قابل انتخاب</small></div>
          <ul>
            <li><Check size={16}/> حذف کامل تبلیغات درون‌برنامه‌ای</li>
            <li><Check size={16}/> دسترسی به ابزارها و قابلیت‌های ویژه</li>
            <li><Check size={16}/> محدودیت بیشتر یا حذف محدودیت ابزارهای منتخب</li>
            <li><Check size={16}/> انتخاب دوره یک، سه، شش یا دوازده‌ماهه</li>
          </ul>
          {activePlus ? <span className="subscription-plan-current"><Check size={15}/> اشتراک فعال شما</span> : <span className="subscription-coming-soon">خرید اندروید از کافه‌بازار و خرید وب از زرین‌پال انجام می‌شود؛ فعال‌سازی هنوز کامل نشده است.</span>}
        </article>
      </div>
    </section>

    <section className="subscription-periods">
      <div className="subscription-section-heading"><div><span>دوره‌های توسن پلاس</span><h2>مدت اشتراک را انتخاب کن</h2></div>{nativeAndroid && <button type="button" className="subscription-restore-button" disabled={restoreBusy} onClick={()=>void restoreBazaarPurchases()}>{restoreBusy ? "در حال بازیابی…" : "بازیابی خریدهای قبلی"}</button>}</div>
      <div className="subscription-period-grid">
        {[1,3,6,12].map(months => {
          const period = periods.find(item => item.duration_months === months);
          const price = period?.price_amount ?? null;
          const monthlyEquivalent = price === null ? null : price / months;
          const baseMonthlyPrice = periods.find(item => item.duration_months === 1)?.price_amount ?? null;
          const discount = months === 1 || price === null || baseMonthlyPrice === null
            ? 0
            : Math.round((1 - price / (baseMonthlyPrice * months)) * 1000) / 10;
          return <article className={months === 12 ? "subscription-period-card highlighted" : "subscription-period-card"} key={months}>
            {months === 12 && <span className="subscription-period-ribbon">دوره سالانه</span>}
            <strong>{durationLabels[months]}</strong>
            <small>{durationDescriptions[months]}</small>
            <b>{formatPrice(price, period?.currency ?? "IRR")}</b>
            <small className="block">{monthlyEquivalent === null ? "قیمت دوره در پایگاه داده ثبت نشده است" : <>ماهانه {formatPrice(monthlyEquivalent, period?.currency ?? "IRR")}{discount > 0 ? " · " + new Intl.NumberFormat("fa-IR").format(discount) + "٪ تخفیف" : ""}</>}</small>
            <button type="button" disabled={!period?.checkout_enabled || period.price_amount === null || activePlus || checkoutBusy!==0} onClick={()=>void startCheckout(months)}>
              {activePlus ? "اشتراک فعال است" : checkoutBusy===months ? "در حال اتصال به درگاه…" : period?.checkout_enabled && period.price_amount !== null ? "خرید توسن پلاس" : "فعلاً غیرفعال"}
            </button>
          </article>;
        })}
      </div>
      {paymentNotice && <p className="subscription-error" role="status">{paymentNotice}</p>}
      {error && <p className="subscription-error" role="status">{error}</p>}
      <p className="subscription-note">قیمت‌ها به تومان و بر اساس مقادیر ثبت‌شده در پایگاه داده نمایش داده می‌شوند؛ در صورت نبود قیمت معتبر، مبلغی حدس زده نمی‌شود. خرید در نسخه اندروید از طریق کافه‌بازار و در نسخه وب از طریق زرین‌پال انجام می‌شود. تا تکمیل تنظیمات و آزمون نهایی، دکمه‌های خرید غیرفعال‌اند و هیچ مبلغی دریافت نمی‌شود.</p>
    </section>

    <section className="subscription-policy">
      <div className="subscription-section-heading"><div><span>جزئیات دسترسی</span><h2>سهمیه ابزارها و امکانات پلاس</h2></div></div>
      <p className="subscription-note">این جدول سقف رایگان روزانه و ماهانه ابزارهای سهمیه‌دار را نشان می‌دهد. توسن پلاس برای این ابزارها سهمیه محصولی ندارد؛ محدودیت فنی حجم فایل، حافظه و توان دستگاه همچنان برقرار است.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-right text-sm">
          <thead><tr><th className="p-3">ابزار و معیار</th><th className="p-3">رایگان روزانه</th><th className="p-3">رایگان ماهانه</th><th className="p-3">توسن پلاس</th></tr></thead>
          <tbody>{Object.entries(toolQuotaPolicies).flatMap(([code, policy]) => Object.entries(policy.metrics).map(([metric, limits]) =>
            <tr key={code + metric} className="border-t border-[var(--border)]">
              <td className="p-3 font-bold">{policy.title} · {metric === "files" ? "فایل" : metric === "pages" ? "صفحه" : metric === "images" ? "تصویر" : metric === "minutes" ? "دقیقه" : metric === "invoices" ? "فاکتور" : metric === "codes" ? "کد" : metric === "resumes" ? "رزومه" : "عملیات"}</td>
              <td className="p-3">{limits.daily === null ? "بدون سقف" : new Intl.NumberFormat("fa-IR").format(limits.daily)}</td>
              <td className="p-3">{limits.monthly === null ? "بدون سقف" : new Intl.NumberFormat("fa-IR").format(limits.monthly)}</td>
              <td className="p-3 font-bold text-emerald-700">بدون سهمیه محصولی</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <h3 className="mt-6 font-black">قابلیت‌های اختصاصی توسن پلاس</h3>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">{toolFeaturePolicies.map(feature => <li key={feature.code} className="rounded-xl border border-[var(--border)] p-3 text-sm"><Check size={15} className="ml-2 inline text-emerald-600"/>{feature.title}</li>)}</ul>
      <p className="mt-4 text-xs leading-6 text-[var(--text-muted)]">ابزارهای هوش مصنوعی با کلید شخصی Groq و Ditfa از این سهمیه‌ها و اشتراک توسن پلاس مستقل و رایگان هستند. محدودیت‌های فنی دستگاه و حجم فایل همچنان برقرار می‌مانند.</p>
    </section>

    <section className="subscription-faq">
      <h2>چند نکته درباره اشتراک</h2>
      <p>با پایان اعتبار توسن پلاس، حساب به پلن رایگان برمی‌گردد؛ اطلاعات حساب و فایل‌های شما حذف نمی‌شوند. اشتراک‌های خریداری‌شده از کافه‌بازار از بخش «اشتراک‌های من» در خود بازار مدیریت می‌شوند؛ لغو تمدید خودکار، دسترسی دوره فعلی را قطع نمی‌کند. خریدهای زرین‌پال تمدید خودکار ندارند و برای ادامه استفاده باید پس از پایان دوره، خرید تازه انجام شود. ابزارهای هوش مصنوعی با کلید شخصی کاربر مستقل از اشتراک باقی می‌مانند.</p>
      {!entitlements?.authenticated && !loading && <Link href="/tools/ai-profile">برای مشاهده وضعیت حساب، وارد حساب کاربری اپ شوید <ArrowLeftFallback/></Link>}
    </section>
  </main>;
}

function ArrowLeftFallback() { return <span aria-hidden="true">←</span>; }

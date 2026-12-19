"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ToolEntry } from "@/lib/tool-catalog";
import { ToolIcon } from "@/components/ToolIcon";
import { checkToolFeatureAccess, consumeToolUsageBundle, createUsageOperationId, quotaErrorMessage } from "@/lib/subscription/usage";
import { ArrowRight, Download, Plus, Printer, Trash2, X, SlidersHorizontal, FileText, Save  } from "lucide-react";
import { saveOutputFile } from "@/lib/tool-history";
import { ElectionPosterWorkspace, StudyPlannerWorkspace } from "@/components/tools/CreativePlanningWorkspaces";

const fa = (n: number) => new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }).format(n);
const parse = (s: string) => {
  const v = s.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٬,]/g, "").replace(/٫/g, ".");
  return v.trim() === "" ? NaN : Number(v);
};
const days = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
const Field = ({ label, value, onChange, type = "text", placeholder = "" }: { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string }) => <label className="block text-sm font-bold">{label}<input type={type} value={value} onChange={e => onChange(type === "tel" ? e.target.value.replace(/[^0-9۰-۹٠-٩+() -]/g, "") : e.target.value)} placeholder={placeholder} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--primary)]" /></label>;
const sanitizeNumeric = (value: string, decimal = false) => {
 const ascii = value.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٬,]/g, "").replace(/٫/g, ".");
 const clean = ascii.replace(decimal ? /[^0-9.]/g : /[^0-9]/g, "");
 if (!decimal) return clean;
 const [whole, ...fraction] = clean.split(".");
 return whole + (fraction.length ? "." + fraction.join("") : "");
};
const NumericField = ({ label, value, onChange, decimal = false }: { label: string; value: string; onChange: (v: string) => void; decimal?: boolean }) => <label className="block text-sm font-bold">{label}<input type="text" inputMode={decimal ? "decimal" : "numeric"} value={value} onChange={e => onChange(sanitizeNumeric(e.target.value, decimal))} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 outline-none focus:border-[var(--primary)]" /></label>;
const jalaliDateLabel = (value: string) => {
 if (!value) return "—";
 const date = new Date(value + "T12:00:00");
 return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long", day: "numeric" }).format(date);
};
const Area = ({ label, value, onChange, rows = 4 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) => <label className="block text-sm font-bold">{label}<textarea value={value} onChange={e => onChange(e.target.value)} rows={rows} className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 leading-7 outline-none focus:border-[var(--primary)]" /></label>;
const Select = ({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) => <label className="block text-sm font-bold">{label}<select value={value} onChange={e => onChange(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
function Section({ title, children, onOpen, onClose, direct = false, id, open, onOpenChange }: { title: string; children: React.ReactNode; onOpen?: () => void; onClose?: (commit: boolean) => void; direct?: boolean; id?: string; open?: boolean; onOpenChange?: (open: boolean) => void }) {
 const [internalOpen,setInternalOpen]=useState(false);
 const isOpen=open ?? internalOpen;
 const changeOpen=(next:boolean)=>{if(open===undefined)setInternalOpen(next);onOpenChange?.(next)};
 const close=(commit:boolean)=>{changeOpen(false);onClose?.(commit)};
 if(direct) return <section id={id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"><h2 className="mb-4 text-base font-black">{title}</h2>{children}</section>;
 return <section id={id} className="workspace-section-shell">
  <button type="button" aria-expanded={isOpen} onClick={()=>{if(!isOpen)onOpen?.();changeOpen(!isOpen)}} className="group flex min-h-[76px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-right shadow-sm transition hover:border-[var(--primary)] hover:shadow-md">
   <span className="flex min-w-0 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--primary)]"><SlidersHorizontal size={19}/></span><span className="min-w-0"><strong className="block text-sm font-black">{title}</strong><small className="mt-1 block text-xs text-[var(--text-muted)]">{isOpen?"برای بستن پنل انتخاب‌شده بزنید":"برای ویرایش، پنل را در همین محیط باز کنید"}</small></span></span><span className="text-xl text-[var(--text-muted)]">{isOpen?"⌄":"‹"}</span>
  </button>
  {isOpen&&<section className="workspace-inline-panel mt-2" role="region" aria-label={title}>
   <header className="workspace-inline-panel-head"><strong className="flex items-center gap-2"><FileText size={18}/>{title}</strong><button type="button" aria-label="بستن پنل" onClick={()=>close(false)}><X size={19}/></button></header>
   <div className="workspace-inline-panel-content">{children}</div>
   <footer className="workspace-inline-panel-foot"><button type="button" className="workspace-modal-cancel" onClick={()=>close(false)}>لغو</button><button type="button" className="workspace-modal-confirm" onClick={()=>close(true)}>تأیید و بستن</button></footer>
  </section>}
 </section>;
}
const print = () => window.print();
type UsageOperationRef = React.MutableRefObject<{ signature: string; id: string }>;
function stableUsageOperationId(ref: UsageOperationRef, signature: string) {
  if (ref.current.signature !== signature) ref.current = { signature, id: createUsageOperationId() };
  return ref.current.id;
}

type Line = { title: string; qty: string; price: string };
type FormField = { id: number; label: string; type: string; required: boolean; options: string };
type Lesson = Record<string, string>;

function CustomToolWorkspaceLegacy({ tool, embedded = false }: { tool: ToolEntry; embedded?: boolean }) {
  const [notice, setNotice] = useState("");
  const [invoiceStep, setInvoiceStep] = useState(0);
  const invoicePrintOperationId = useRef({signature:"",id:""});
  const invoiceCsvOperationId = useRef({signature:"",id:""});
  const resumePrintOperationId = useRef({signature:"",id:""});
  const resumeDocxOperationId = useRef({signature:"",id:""});
  const usageActionInFlight = useRef(new Set<string>());
  async function download(name: string, value: string, type = "text/plain") {
    setNotice("خروجی در حال تولید و ذخیره‌سازی است…");
    try {
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: name, blob: new Blob([value], { type: type + ";charset=utf-8" }), openAfterSave: true });
      setNotice(saved.message + " مسیر ذخیره‌سازی: " + saved.location);
      return true;
    } catch { setNotice("ساخت یا ذخیره فایل ناموفق بود؛ فضای ذخیره‌سازی دستگاه را بررسی کنید."); return false; }
  }

  async function createElementPdfBlob(source: HTMLElement): Promise<Blob> {
    const clone = source.cloneNode(true) as HTMLElement;
    clone.classList.remove("hidden");
    clone.style.display = "block";
    clone.style.position = "static";
    clone.style.width = source.classList.contains("resume-document") ? "820px" : "794px";
    clone.style.maxWidth = "none";
    clone.style.margin = "0";
    clone.style.boxShadow = "none";
    clone.style.borderRadius = "0";
    clone.style.background = "#ffffff";
    clone.style.color = "#111827";
    clone.style.overflow = "visible";
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:820px;z-index:-1;pointer-events:none;background:#fff;";
    host.appendChild(clone);
    document.body.appendChild(host);
    try {
      if (document.fonts?.ready) await document.fonts.ready;
      await Promise.all(Array.from(clone.querySelectorAll("img")).map(img => img.decode().catch(() => undefined)));
      const html2canvas = (await import("html2canvas-pro")).default;
      const canvas = await html2canvas(clone, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false, windowWidth: Math.max(820, clone.scrollWidth), width: Math.max(820, clone.scrollWidth) });
      if (!canvas.width || !canvas.height) throw new Error("محتوای قابل تبدیل به PDF پیدا نشد.");
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
      const pageWidthMm = 210;
      const pixelsPerMm = canvas.width / pageWidthMm;
      const pageHeightPx = Math.max(1, Math.floor(297 * pixelsPerMm));
      const pageCanvas = document.createElement("canvas");
      pageCanvas.width = canvas.width;
      const context = pageCanvas.getContext("2d");
      if (!context) throw new Error("ساخت تصویر PDF ناموفق بود.");
      let page = 0;
      for (let offset = 0; offset < canvas.height; offset += pageHeightPx) {
        const sliceHeight = Math.min(pageHeightPx, canvas.height - offset);
        pageCanvas.height = sliceHeight;
        context.clearRect(0, 0, pageCanvas.width, pageCanvas.height);
        context.drawImage(canvas, 0, offset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
        if (page > 0) pdf.addPage();
        pdf.addImage(pageCanvas.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, pageWidthMm, sliceHeight / pixelsPerMm, undefined, "FAST");
        page++;
      }
      return pdf.output("blob");
    } finally { host.remove(); }
  }

  async function saveCalculationResult(name: string, content: string) {
    try {
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: name, blob: new Blob([content], { type: "text/plain;charset=utf-8" }) });
      setNotice(saved.message + " مسیر ذخیره‌سازی: " + saved.location);
    } catch { setNotice("ثبت نتیجه در سوابق ناموفق بود."); }
  }
  async function saveQrImage(source = qrImage): Promise<boolean> {
    if (!source) return false;
    try {
      const blob = await (await fetch(source)).blob();
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: "tusan-qr.png", blob });
      setNotice(saved.message + " مسیر ذخیره‌سازی: " + saved.location);
      return true;
    } catch { setNotice("ذخیره تصویر QR ناموفق بود؛ همان عملیات را دوباره ذخیره کنید تا سهمیه دوباره کسر نشود."); return false; }
  }
  const [draftSnapshot, setDraftSnapshot] = useState<Record<string, unknown> | null>(null);
  const [canRemoveInvoiceWatermark, setCanRemoveInvoiceWatermark] = useState(false);
  const [canUseInvoiceBranding, setCanUseInvoiceBranding] = useState(false);
  const [canUseInvoiceProfiles, setCanUseInvoiceProfiles] = useState(false);
  const [invoiceLogo, setInvoiceLogo] = useState("");
  const [invoiceSeal, setInvoiceSeal] = useState("");
  const [invoiceSignature, setInvoiceSignature] = useState("");
  const [invoiceSealImage,setInvoiceSealImage]=useState("");
  const [invoiceSignatureImage,setInvoiceSignatureImage]=useState("");
  const [sellerProfiles, setSellerProfiles] = useState<{name:string;seller:string;info:string}[]>([]);
  const [sellerProfileName, setSellerProfileName] = useState("");
  const [seller, setSeller] = useState("کافی‌نت توسن");
  const [buyer, setBuyer] = useState("");
  const [sellerInfo, setSellerInfo] = useState("");
  const [buyerInfo, setBuyerInfo] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("۱۰۰۱");
  const [invoiceDate, setInvoiceDate] = useState(() => { const now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset()); return now.toISOString().slice(0, 10); });
  const [lines, setLines] = useState<Line[]>([{ title: "", qty: "1", price: "" }]);
  const [vat, setVat] = useState("10");
  const [discount, setDiscount] = useState("0");
  const [payment, setPayment] = useState("");
  const subtotal = lines.reduce((s, x) => s + Math.max(0, parse(x.qty) || 0) * Math.max(0, parse(x.price) || 0), 0);
  const discountAmount = Math.min(subtotal, subtotal * Math.max(0, Math.min(100, parse(discount) || 0)) / 100);
  const taxAmount = (subtotal - discountAmount) * Math.max(0, Math.min(100, parse(vat) || 0)) / 100;
  const total = subtotal - discountAmount + taxAmount;
  function validateInvoice() {
    const invalid = !seller.trim() || !buyer.trim() || !invoiceNo.trim() || !invoiceDate || lines.length === 0 || lines.some(x =>
      !x.title.trim() || !(parse(x.qty) > 0) || !(parse(x.price) >= 0)
    ) || !(parse(discount) >= 0 && parse(discount) <= 100) || !(parse(vat) >= 0 && parse(vat) <= 100);
    if (invalid) { setNotice("نام فروشنده و خریدار، شرح اقلام، تعداد مثبت، قیمت معتبر و درصدهای بین صفر تا صد را وارد کنید."); return false; }
    setNotice("");
    return true;
  }
  async function printInvoice() {
    if (!validateInvoice() || usageActionInFlight.current.has("invoice-print")) return;
    usageActionInFlight.current.add("invoice-print");
    setNotice("خروجی PDF فاکتور در حال تولید است…");
    try {
      const [branding, watermark] = await Promise.all([
        checkToolFeatureAccess("invoice.branding").catch(() => ({ allowed: false })),
        checkToolFeatureAccess("invoice.remove_watermark").catch(() => ({ allowed: false }))
      ]);
      setCanUseInvoiceBranding(branding.allowed);
      setCanRemoveInvoiceWatermark(watermark.allowed);
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const printArea = document.querySelector<HTMLElement>(".invoice-print-area");
      if (!printArea) throw new Error("بخش قابل دریافت فاکتور پیدا نشد.");
      const pdfBlob = await createElementPdfBlob(printArea);
      const signature = JSON.stringify({seller,buyer,sellerInfo,buyerInfo,invoiceNo,invoiceDate,lines,vat,discount,payment,invoiceLogo,invoiceSeal,invoiceSignature,invoiceSealImage,invoiceSignatureImage});
      const operationId = stableUsageOperationId(invoicePrintOperationId, signature);
      const quota = await consumeToolUsageBundle("invoice-builder", [{ metricCode: "invoices", units: 1 }], operationId);
      if (!quota.allowed) { setNotice(quotaErrorMessage(quota, "فاکتورساز")); return; }
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: "invoice-" + invoiceNo + ".pdf", blob: pdfBlob, openAfterSave: true });
      invoicePrintOperationId.current = {signature:"",id:""};
      setNotice("فایل PDF فاکتور آماده شد. " + saved.message + " مسیر: " + saved.location);
    } catch (error) {
      setNotice(error instanceof Error ? "دریافت PDF فاکتور ناموفق بود: " + error.message : "دریافت PDF فاکتور ناموفق بود.");
    } finally { usageActionInFlight.current.delete("invoice-print"); }
  }
  async function exportInvoiceCsv() {
    if (!validateInvoice() || usageActionInFlight.current.has("invoice-csv")) return;
    usageActionInFlight.current.add("invoice-csv");
    setNotice("خروجی CSV فاکتور در حال تولید است…");
    try {
      const cell=(value:unknown)=>'"'+String(value??"").replace(/"/g,'""')+'"';
      const rows=[["شماره فاکتور",invoiceNo],["تاریخ",invoiceDateJalali],["فروشنده",seller],["خریدار",buyer],["اطلاعات فروشنده",sellerInfo],["اطلاعات خریدار",buyerInfo],[],["شرح کالا یا خدمت","تعداد","قیمت واحد","جمع"],...lines.map(x=>[x.title,x.qty,x.price,Math.max(0,parse(x.qty))*Math.max(0,parse(x.price))]),[],["تخفیف (%)",discount],["مالیات (%)",vat],["مبلغ نهایی",total],["روش پرداخت",payment]];
      const csv = "\uFEFF"+rows.map(row=>row.map(cell).join(",")).join("\r\n");
      const signature = JSON.stringify({seller,buyer,sellerInfo,buyerInfo,invoiceNo,invoiceDate,lines,vat,discount,payment});
      const operationId = stableUsageOperationId(invoiceCsvOperationId, signature);
      const quota = await consumeToolUsageBundle("invoice-builder", [{ metricCode: "invoices", units: 1 }], operationId);
      if (!quota.allowed) { setNotice(quotaErrorMessage(quota, "فاکتورساز")); return; }
      if (await download("invoice.csv",csv,"text/csv")) {
        invoiceCsvOperationId.current = {signature:"",id:""};
        setNotice("فایل CSV فاکتور آماده شد.");
      }
    } finally { usageActionInFlight.current.delete("invoice-csv"); }
  }

  const [fullName, setFullName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [summary, setSummary] = useState("");
  const [experience, setExperience] = useState("");
  const [education, setEducation] = useState("");
  const [skills, setSkills] = useState("");
  const [courses, setCourses] = useState("");
  const [languages, setLanguages] = useState("");
  const [projects, setProjects] = useState("");
  const [achievements, setAchievements] = useState("");
  const [interests, setInterests] = useState("");
  type ResumeLevel = { id: number; name: string; level: number };
  const [resumePhoto, setResumePhoto] = useState("");
  const [resumeSkills, setResumeSkills] = useState<ResumeLevel[]>([{ id: 1, name: "", level: 70 }]);
  const [resumeLanguages, setResumeLanguages] = useState<ResumeLevel[]>([{ id: 2, name: "", level: 70 }]);
  const [nextResumeLevelId, setNextResumeLevelId] = useState(3);
  const [resumeTemplate, setResumeTemplate] = useState<"classic" | "minimal" | "hero" | "sidebar" | "gradient" | "striped">("classic");
  const [resumeAccent, setResumeAccent] = useState("#0f766e");
  const [resumeFont, setResumeFont] = useState<"Vazirmatn" | "Markazi Text" | "Estedad" | "Sahel" | "Shabnam" | "Samim" | "Parastoo" | "Gandom" | "Lalezar" | "Tanha">("Vazirmatn");
  const [resumeStep, setResumeStep] = useState(0);
  const [resumeCustomizerOpen, setResumeCustomizerOpen] = useState(false);
  const [resumeProfileName, setResumeProfileName] = useState("");
  const [savedResumeProfiles, setSavedResumeProfiles] = useState<{ name: string; data: Record<string, unknown> }[]>([]);
  const [website, setWebsite] = useState("");

  const [candidate, setCandidate] = useState("");
  const [school, setSchool] = useState("");
  const [grade, setGrade] = useState("");
  const [slogan, setSlogan] = useState("");
  const [promises, setPromises] = useState("");
  const [campaignContact, setCampaignContact] = useState("");

  const [planTitle, setPlanTitle] = useState("برنامه مطالعه هفتگی");
  const [planStart, setPlanStart] = useState("08:00");
  const [planEnd, setPlanEnd] = useState("21:00");
  const [lessons, setLessons] = useState<Lesson[]>(() => days.map(() => ({})));
  function printStudyPlan() {
    if (!planTitle.trim() || !planStart || !planEnd || planStart >= planEnd) { setNotice("عنوان برنامه و بازه زمانی معتبر را وارد کنید؛ ساعت پایان باید بعد از شروع باشد."); return; }
    setNotice("");
    print();
  }
  const [formTitle, setFormTitle] = useState("فرم اطلاعات مشتری");
  const [formDescription, setFormDescription] = useState("");
  const [formFields, setFormFields] = useState<FormField[]>([{ id: 1, label: "نام و نام خانوادگی", type: "text", required: true, options: "" }, { id: 2, label: "شماره تماس", type: "tel", required: true, options: "" }]);
  const [nextField, setNextField] = useState(3);
  const [formResponses, setFormResponses] = useState<Record<number,string>>({});
  async function copyFormResponses() {
    if(!formFields.length){setNotice("برای ساخت فرم حداقل یک فیلد اضافه کنید.");return;}
    const invalidConfig=formFields.filter(f=>!f.label.trim()||(f.type==="select"&&!f.options.split(",").some(option=>option.trim())));
    if(invalidConfig.length){setNotice("عنوان تمام فیلدها و گزینه‌های فیلدهای انتخابی را تکمیل کنید.");return;}
    const invalid=formFields.filter(f=>{
      const value=(formResponses[f.id]??"").trim();
      if(f.required&&!value)return true;
      if(!value)return false;
      if(f.type==="email")return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
      if(f.type==="tel")return value.replace(/[^0-9۰-۹٠-٩]/g,"").length<7;
      if(f.type==="number")return !Number.isFinite(parse(value));
      if(f.type==="date")return Number.isNaN(Date.parse(value));
      if(f.type==="select")return !f.options.split(",").map(option=>option.trim()).includes(value);
      return false;
    });
    if(invalid.length){setNotice("مقدار این فیلدها معتبر نیست یا تکمیل نشده است: "+invalid.map(f=>f.label).join("، "));return;}
    const payload=JSON.stringify({title:formTitle,description:formDescription,responses:formFields.map(f=>({fieldId:f.id,label:f.label,value:formResponses[f.id]??""}))},null,2);
    try { if(!navigator.clipboard?.writeText)throw new Error("clipboard");await navigator.clipboard.writeText(payload);setNotice("پاسخ‌های فرم کپی شدند."); }
    catch { download("form-responses.json",payload,"application/json");setNotice("کپی در این محیط در دسترس نبود؛ فایل پاسخ‌ها دریافت شد."); }
  }

  const [category, setCategory] = useState("length");
  const [fromUnit, setFromUnit] = useState("کیلومتر");
  const [toUnit, setToUnit] = useState("متر");
  const [amount, setAmount] = useState("1");
  const units: Record<string, { label: string; factor?: number; offset?: number }[]> = {
    length: [{ label: "میلی‌متر", factor: .001 }, { label: "سانتی‌متر", factor: .01 }, { label: "متر", factor: 1 }, { label: "کیلومتر", factor: 1000 }, { label: "اینچ", factor: .0254 }, { label: "فوت", factor: .3048 }, { label: "مایل", factor: 1609.344 }],
    mass: [{ label: "میلی‌گرم", factor: .000001 }, { label: "گرم", factor: .001 }, { label: "کیلوگرم", factor: 1 }, { label: "تن", factor: 1000 }, { label: "پوند", factor: .45359237 }, { label: "اونس", factor: .0283495 }],
    area: [{ label: "متر مربع", factor: 1 }, { label: "کیلومتر مربع", factor: 1e6 }, { label: "هکتار", factor: 10000 }, { label: "جریب", factor: 1000 }, { label: "فوت مربع", factor: .092903 }],
    volume: [{ label: "میلی‌لیتر", factor: .001 }, { label: "لیتر", factor: 1 }, { label: "متر مکعب", factor: 1000 }, { label: "گالن آمریکا", factor: 3.78541 }],
    speed: [{ label: "متر بر ثانیه", factor: 1 }, { label: "کیلومتر بر ساعت", factor: 1 / 3.6 }, { label: "مایل بر ساعت", factor: .44704 }, { label: "گره دریایی", factor: .514444 }],
    time: [{ label: "ثانیه", factor: 1 }, { label: "دقیقه", factor: 60 }, { label: "ساعت", factor: 3600 }, { label: "روز", factor: 86400 }, { label: "هفته", factor: 604800 }],
    data: [{ label: "بایت", factor: 1 }, { label: "کیلوبایت", factor: 1024 }, { label: "مگابایت", factor: 1048576 }, { label: "گیگابایت", factor: 1073741824 }, { label: "ترابایت", factor: 1099511627776 }],
    temperature: [{ label: "سلسیوس" }, { label: "فارنهایت" }, { label: "کلوین" }]
  };
  const convertResult = useMemo(() => {
    const n = parse(amount); if (!Number.isFinite(n)) return NaN;
    if (category === "temperature") {
      const c = fromUnit === "سلسیوس" ? n : fromUnit === "فارنهایت" ? (n - 32) * 5 / 9 : n - 273.15;
      return toUnit === "سلسیوس" ? c : toUnit === "فارنهایت" ? c * 9 / 5 + 32 : c + 273.15;
    }
    const a = units[category]?.find(x => x.label === fromUnit)?.factor ?? 1;
    const b = units[category]?.find(x => x.label === toUnit)?.factor ?? 1;
    return n * a / b;
  }, [amount, category, fromUnit, toUnit]);

  const [loanAmount, setLoanAmount] = useState("100000000");
  const [loanRate, setLoanRate] = useState("18");
  const [loanMonths, setLoanMonths] = useState("36");
  const loanSchedule = useMemo(() => {
    const p = parse(loanAmount), annual = parse(loanRate), rawMonths = parse(loanMonths), months = Math.floor(rawMonths);
    if (!(p > 0) || p > 1e15 || !(annual >= 0 && annual <= 1000) || !Number.isInteger(rawMonths) || !(months > 0) || months > 600) return [];
    const r = annual / 1200, pay = r === 0 ? p / months : p * r / (1 - Math.pow(1 + r, -months));
    if (!Number.isFinite(pay) || pay <= 0) return [];
    let balance = p;
    return Array.from({ length: months }, (_, i) => { const interest = balance * r; const principal = Math.min(balance, Math.max(0, pay - interest)); balance = Math.max(0, balance - principal); return { month: i + 1, pay: principal + interest, principal, interest, balance }; });
  }, [loanAmount, loanRate, loanMonths]);

  const [coursesRows, setCoursesRows] = useState([{ name: "", grade: "", credits: "1" }]);
  const [scale, setScale] = useState("20");
  const numericScale = parse(scale);
  const scaleValid = Number.isFinite(numericScale) && numericScale > 0 && numericScale <= 1000;
  const validCourses = scaleValid ? coursesRows.filter(x => x.name.trim() && Number.isFinite(parse(x.grade)) && parse(x.grade) >= 0 && parse(x.grade) <= numericScale && Number.isFinite(parse(x.credits)) && parse(x.credits) > 0) : [];
  const creditSum = validCourses.reduce((s, x) => s + parse(x.credits), 0);
  const gpa = creditSum ? validCourses.reduce((s, x) => s + parse(x.grade) * parse(x.credits), 0) / creditSum : NaN;

  const [birthDate, setBirthDate] = useState("");
  const age = useMemo(() => {
    if (!birthDate) return null;
    const birth = new Date(birthDate + "T12:00:00"), now = new Date();
    if (Number.isNaN(birth.getTime()) || birth > now) return null;
    let y = now.getFullYear() - birth.getFullYear(), m = now.getMonth() - birth.getMonth(), d = now.getDate() - birth.getDate();
    if (d < 0) { m--; d += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
    if (m < 0) { y--; m += 12; }
    const jalali = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long", day: "numeric" }).format(birth);
    return { y, m, d, jalali };
  }, [birthDate]);

  const [qrType, setQrType] = useState("text");
  const [qrValue, setQrValue] = useState("");
  const [qrExtra, setQrExtra] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [qrForeground, setQrForeground] = useState("#082337");
  const [qrBackground, setQrBackground] = useState("#ffffff");
  const [qrBatchText, setQrBatchText] = useState("");

  const [formTemplateName, setFormTemplateName] = useState("");
  const [savedFormTemplates, setSavedFormTemplates] = useState<{name:string;title:string;description:string;fields:FormField[]}[]>([]);
  const [featureAccess, setFeatureAccess] = useState<Record<string, boolean>>({});
  const qrBatchOperationId = useRef({signature:"",id:""});
  async function makeQrBatch() {
    const batchAccess = await checkToolFeatureAccess("qr.batch_generation").catch(() => ({ allowed: false }));
    if (!batchAccess.allowed) {
      setNotice("تولید گروهی QR از امکانات توسن پلاس است. برای بررسی دسترسی، وارد حساب کاربری شوید.");
      return;
    }
    const brandingAccess = featureAccess["qr.branding"]
      ? await checkToolFeatureAccess("qr.branding").catch(() => ({ allowed: false }))
      : { allowed: false };
    const useBranding = brandingAccess.allowed;
    const values = qrBatchText.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if (!values.length || values.length > 20) {
      setNotice("بین ۱ تا ۲۰ متن یا نشانی، هرکدام در یک خط، وارد کنید.");
      return;
    }
    try {
      const QR = (await import("qrcode")).default;
      const { jsPDF } = await import("jspdf");
      const images = await Promise.all(values.map(value => QR.toDataURL(value, {
        width: 420, margin: 2, errorCorrectionLevel: "H",
        color: { dark: useBranding ? qrForeground : "#000000", light: useBranding ? qrBackground : "#ffffff" }
      })));
      const batchSignature = JSON.stringify({ values, branding: useBranding, foreground: useBranding ? qrForeground : "#000000", background: useBranding ? qrBackground : "#ffffff" });
      const operationId = stableUsageOperationId(qrBatchOperationId, batchSignature);
      const quota = await consumeToolUsageBundle("qr-code-generator", [{ metricCode: "codes", units: values.length }], operationId);
      if (!quota.allowed) { setNotice(quotaErrorMessage(quota, "تولید گروهی QR")); return; }
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      for (let i = 0; i < images.length; i++) {
        if (i) pdf.addPage();
        pdf.setFontSize(14); pdf.text("QR Code " + (i + 1), 105, 18, { align: "center" });
        pdf.addImage(images[i], "PNG", 45, 35, 120, 120);
        const label = values[i].length > 90 ? values[i].slice(0, 87) + "..." : values[i];
        pdf.setFontSize(9); pdf.text(pdf.splitTextToSize(label, 165), 105, 170, { align: "center" });
      }
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: "tusan-qr-batch.pdf", blob: pdf.output("blob") });
      qrBatchOperationId.current = {signature:"",id:""};
      setNotice("فایل PDF شامل " + fa(values.length) + " کد QR ساخته شد. " + saved.message + " مسیر: " + saved.location);
    } catch { setNotice("ساخت گروهی QR ناموفق بود؛ ورودی‌ها را بررسی کنید."); }
  }

  const qrOperationId = useRef({signature:"",id:""});
  async function makeQr() {
    setQrImage("");
    const value = qrType === "url" ? (qrValue.match(/^https?:\/\//i) ? qrValue : "https://" + qrValue)
      : qrType === "wifi" ? "WIFI:T:WPA;S:" + qrValue.replace(/[;,:\\]/g, "\\$&") + ";P:" + qrExtra.replace(/[;,:\\]/g, "\\$&") + ";;"
      : qrType === "email" ? "mailto:" + qrValue
      : qrType === "phone" ? "tel:" + qrValue
      : qrType === "sms" ? "smsto:" + qrValue + ":" + qrExtra
      : qrValue;
    if (!value.trim()) { setNotice("محتوای QR را وارد کنید."); return; }
    if (qrType === "wifi" && (!qrValue.trim() || qrValue.length>32 || qrExtra.length<8 || qrExtra.length>63)) { setNotice("نام شبکه باید ۱ تا ۳۲ نویسه و رمز WPA باید ۸ تا ۶۳ نویسه باشد."); return; }
    if (qrType === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(qrValue)) { setNotice("نشانی ایمیل معتبر وارد کنید."); return; }
    if ((qrType === "phone" || qrType === "sms") && qrValue.replace(/[^0-9۰-۹٠-٩]/g,"").length<7) { setNotice("شماره تلفن معتبر با حداقل ۷ رقم وارد کنید."); return; }
    if (qrType === "sms" && qrExtra.length>500) { setNotice("متن پیامک نباید بیشتر از ۵۰۰ نویسه باشد."); return; }
    if (qrType === "text" && qrValue.length>2000) { setNotice("متن QR نباید بیشتر از ۲۰۰۰ نویسه باشد."); return; }
    if (qrType === "url") { try { const parsed = new URL(value); if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("protocol"); } catch { setNotice("نشانی وب معتبر وارد کنید."); return; } }
    try {
      const QR = (await import("qrcode")).default;
      const image = await QR.toDataURL(value, { width: 720, margin: 3, errorCorrectionLevel: "H",
        color: { dark: featureAccess["qr.branding"] ? qrForeground : "#000000", light: featureAccess["qr.branding"] ? qrBackground : "#ffffff" } });
      // Charge only after QR rendering succeeds, and reuse the operation ID if the
      // server response is lost so a retry cannot charge the same user action twice.
      const signature = JSON.stringify({qrType,value,qrExtra,dark:featureAccess["qr.branding"]?qrForeground:"#000000",light:featureAccess["qr.branding"]?qrBackground:"#ffffff"});
      const operationId = stableUsageOperationId(qrOperationId, signature);
      const quota = await consumeToolUsageBundle("qr-code-generator", [{ metricCode: "codes", units: 1 }], operationId);
      if (!quota.allowed) { setNotice(quotaErrorMessage(quota, "تولید QR")); return; }
      setQrImage(image); setNotice("QR Code با موفقیت ساخته شد.");
      if (await saveQrImage(image)) qrOperationId.current = {signature:"",id:""};
    } catch { setNotice("ساخت QR ناموفق بود. ورودی را بررسی کنید."); }
  }

  const isInvoice = tool.id === "invoice-builder";
  useEffect(() => {
    if (!isInvoice) return;
    let active = true;
    Promise.all([
      checkToolFeatureAccess("invoice.remove_watermark"),
      checkToolFeatureAccess("invoice.branding"),
      checkToolFeatureAccess("invoice.saved_profiles")
    ]).then(([watermark, branding, profiles]) => {
      if (!active) return;
      setCanRemoveInvoiceWatermark(watermark.allowed);
      setCanUseInvoiceBranding(branding.allowed);
      setCanUseInvoiceProfiles(profiles.allowed);
    }).catch(() => {
      if (!active) return;
      setCanRemoveInvoiceWatermark(false);
      setCanUseInvoiceBranding(false);
      setCanUseInvoiceProfiles(false);
    });
    return () => { active = false; };
  }, [isInvoice]);
  useEffect(() => {
    if (!isInvoice || !canUseInvoiceProfiles) return;
    try {
      const raw = localStorage.getItem("tusan-invoice-seller-profiles-v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSellerProfiles(parsed.filter(x => x && typeof x.name === "string" && typeof x.seller === "string" && typeof x.info === "string"));
      }
    } catch { setSellerProfiles([]); }
  }, [isInvoice, canUseInvoiceProfiles]);
  async function saveSellerProfile() {
    const access = await checkToolFeatureAccess("invoice.saved_profiles").catch(() => ({ allowed: false }));
    setCanUseInvoiceProfiles(access.allowed);
    if (!access.allowed) {
      setNotice("ذخیره پروفایل فروشنده از امکانات توسن پلاس است. برای بررسی دسترسی، وارد حساب کاربری شوید.");
      return;
    }
    const name = sellerProfileName.trim();
    if (!name || !seller.trim()) {
      setNotice("نام پروفایل و نام فروشنده را وارد کنید.");
      return;
    }
    const next = [...sellerProfiles.filter(profile => profile.name !== name), { name, seller, info: sellerInfo }];
    setSellerProfiles(next);
    try {
      localStorage.setItem("tusan-invoice-seller-profiles-v1", JSON.stringify(next));
      setNotice("پروفایل فروشنده روی همین دستگاه ذخیره شد.");
    } catch { setNotice("ذخیره‌سازی دستگاه در دسترس نیست."); }
  }
  function selectInvoiceAsset(file:File|undefined,target:"seal"|"signature") {
    if(!file)return;
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>2*1024*1024){setNotice("تصویر مهر یا امضا باید PNG، JPG یا WebP و حداکثر ۲ مگابایت باشد.");return;}
    const reader=new FileReader();
    reader.onload=()=>{
      if(typeof reader.result!=="string")return;
      const img=new Image();
      img.onload=()=>{
        const sourceWidth=img.naturalWidth,sourceHeight=img.naturalHeight;
        if(!sourceWidth||!sourceHeight){setNotice("ابعاد تصویر مهر یا امضا معتبر نیست.");return;}
        const scale=Math.min(1,1600/Math.max(sourceWidth,sourceHeight),Math.sqrt(2560000/(sourceWidth*sourceHeight)));
        const canvas=document.createElement("canvas");
        canvas.width=Math.max(1,Math.round(sourceWidth*scale));
        canvas.height=Math.max(1,Math.round(sourceHeight*scale));
        const ctx=canvas.getContext("2d");
        if(!ctx){setNotice("آماده‌سازی تصویر مهر یا امضا ناموفق بود.");return;}
        try{
          ctx.drawImage(img,0,0,canvas.width,canvas.height);
          const data=ctx.getImageData(0,0,canvas.width,canvas.height);
          for(let i=0;i<data.data.length;i+=4){
            const r=data.data[i],g=data.data[i+1],b=data.data[i+2];
            const max=Math.max(r,g,b);
            if(r>222&&g>222&&b>222&&max-Math.min(r,g,b)<28)data.data[i+3]=0;
          }
          ctx.putImageData(data,0,0);
          const cleaned=canvas.toDataURL("image/png");
          if(target==="seal")setInvoiceSealImage(cleaned);else setInvoiceSignatureImage(cleaned);
          setNotice("زمینه روشن تصویر تا حد ممکن شفاف شد؛ نتیجه را در پیش‌نمایش چاپ بررسی کنید.");
        }catch{setNotice("پردازش تصویر مهر یا امضا ناموفق بود؛ تصویر کوچک‌تری انتخاب کنید.");}
      };
      img.onerror=()=>setNotice("خواندن تصویر مهر یا امضا ناموفق بود.");
      img.src=reader.result;
    };
    reader.onerror=()=>setNotice("خواندن فایل تصویر ناموفق بود.");
    reader.readAsDataURL(file);
  }
  function selectInvoiceLogo(file?: File) {
    if (!file) return;
    if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setNotice("لوگو باید PNG، JPG یا WebP و حداکثر ۲ مگابایت باشد.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setInvoiceLogo(reader.result);
    };
    reader.onerror = () => setNotice("خواندن فایل لوگو ناموفق بود.");
    reader.readAsDataURL(file);
  }
  const isResume = tool.id === "resume-builder";
  const isPoster = tool.id === "student-council-poster";
  const isPlan = tool.id === "weekly-study-plan";
  const isForm = tool.id === "cybercafe-form-builder";
  const isUnit = tool.id === "unit-converter";
  const isLoan = tool.id === "loan-calculator";
  const isAverage = tool.id === "average-calculator";
  const isAge = tool.id === "age-calculator";
  const isQr = tool.id === "qr-code-generator";
  const invoiceDateJalali = jalaliDateLabel(invoiceDate);
  function saveInvoiceAndNext() {
    try {
      localStorage.setItem("tusan-invoice-draft-v1", JSON.stringify({ seller,buyer,sellerInfo,buyerInfo,invoiceNo,invoiceDate,lines,vat,discount,payment,invoiceStep:Math.max(0,Math.min(3,invoiceStep<0?0:invoiceStep+1)) }));
      setNotice("اطلاعات فاکتور در همین دستگاه ذخیره شد.");
    } catch { setNotice("ذخیره اطلاعات فرم ناموفق بود؛ فضای ذخیره‌سازی دستگاه را بررسی کنید."); return; }
    const next = invoiceStep < 0 ? 0 : invoiceStep + 1;
    if (next <= 3) {
      setInvoiceStep(next);
      window.setTimeout(() => document.getElementById("invoice-step-" + next)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } else document.getElementById("invoice-output")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function saveResumeAndNext() {
    const draft = { fullName,jobTitle,phone,email,city,summary,experience,education,skills,courses,languages,projects,achievements,interests,website,resumePhoto,resumeSkills,resumeLanguages,resumeTemplate,resumeAccent,resumeFont,resumeStep:Math.max(0,Math.min(3,resumeStep+1)) };
    try {
      const serialized = JSON.stringify(draft);
      if (serialized.length > 4_500_000) throw new Error("draft_too_large");
      localStorage.setItem("tusan-resume-draft-v1", serialized);
      setNotice("اطلاعات این مرحله در همین دستگاه ذخیره شد.");
    } catch { setNotice("ذخیره فرم انجام نشد؛ تصویر رزومه را کوچک‌تر کنید یا فضای ذخیره‌سازی را بررسی کنید."); return; }
    if (resumeStep < 3) {
      const next = resumeStep + 1;
      setResumeStep(next);
      window.setTimeout(() => document.getElementById("resume-step-content")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } else if (validateResume()) setResumeCustomizerOpen(true);
  }
  useEffect(() => {
    if (!isInvoice) return;
    try {
      const raw = localStorage.getItem("tusan-invoice-draft-v1");
      if (!raw) return;
      const d = JSON.parse(raw);
      if (typeof d.seller === "string") setSeller(d.seller);
      if (typeof d.buyer === "string") setBuyer(d.buyer);
      if (typeof d.sellerInfo === "string") setSellerInfo(d.sellerInfo);
      if (typeof d.buyerInfo === "string") setBuyerInfo(d.buyerInfo);
      if (typeof d.invoiceNo === "string") setInvoiceNo(d.invoiceNo);
      if (typeof d.invoiceDate === "string") setInvoiceDate(d.invoiceDate);
      if (Array.isArray(d.lines)) setLines(d.lines);
      if (typeof d.vat === "string") setVat(d.vat);
      if (typeof d.discount === "string") setDiscount(d.discount);
      if (typeof d.payment === "string") setPayment(d.payment);
      if (Number.isInteger(d.invoiceStep)) setInvoiceStep(Math.max(0, Math.min(3, d.invoiceStep)));
    } catch { localStorage.removeItem("tusan-invoice-draft-v1"); }
  }, [isInvoice]);
  useEffect(() => {
    if (!isResume) return;
    try {
      const raw = localStorage.getItem("tusan-resume-draft-v1");
      if (!raw) return;
      const d = JSON.parse(raw);
      setFullName(String(d.fullName ?? "")); setJobTitle(String(d.jobTitle ?? ""));
      setPhone(String(d.phone ?? "")); setEmail(String(d.email ?? "")); setCity(String(d.city ?? ""));
      setSummary(String(d.summary ?? "")); setExperience(String(d.experience ?? "")); setEducation(String(d.education ?? ""));
      setSkills(String(d.skills ?? "")); setCourses(String(d.courses ?? "")); setLanguages(String(d.languages ?? ""));
      setProjects(String(d.projects ?? "")); setAchievements(String(d.achievements ?? "")); setInterests(String(d.interests ?? ""));
      setWebsite(String(d.website ?? "")); setResumePhoto(String(d.resumePhoto ?? ""));
      if (Array.isArray(d.resumeSkills)) setResumeSkills(d.resumeSkills);
      if (Array.isArray(d.resumeLanguages)) setResumeLanguages(d.resumeLanguages);
      if (["classic","minimal","hero","sidebar","gradient","striped"].includes(d.resumeTemplate)) setResumeTemplate(d.resumeTemplate);
      if (typeof d.resumeAccent === "string" && /^#[0-9a-f]{6}$/i.test(d.resumeAccent)) setResumeAccent(d.resumeAccent);
      if (["Vazirmatn","Markazi Text","Estedad","Sahel","Shabnam","Samim","Parastoo","Gandom","Lalezar","Tanha"].includes(d.resumeFont)) setResumeFont(d.resumeFont);
      if (Number.isInteger(d.resumeStep)) setResumeStep(Math.max(0, Math.min(3, d.resumeStep)));
    } catch { localStorage.removeItem("tusan-resume-draft-v1"); }
  }, [isResume]);

  const premiumFeatureCodes = isResume
    ? ["resume.premium_templates", "resume.custom_colors", "resume.saved_profiles"]
    : isForm
      ? ["forms.saved_templates", "forms.advanced_export"]
      : isQr
        ? ["qr.branding", "qr.batch_generation"]
        : [];
  useEffect(() => {
    let active = true;
    if (!premiumFeatureCodes.length) return;
    Promise.all(premiumFeatureCodes.map(async code => {
      const result = await checkToolFeatureAccess(code).catch(() => ({ allowed: false }));
      return [code, result.allowed] as const;
    })).then(entries => {
      if (active) setFeatureAccess(current => ({ ...current, ...Object.fromEntries(entries) }));
    });
    return () => { active = false; };
  }, [tool.id]);
  useEffect(() => {
    if (!isResume || !featureAccess["resume.saved_profiles"]) return;
    try {
      const raw = localStorage.getItem("tusan-resume-profiles-v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedResumeProfiles(parsed.filter(item => item && typeof item.name === "string" && item.data && typeof item.data === "object"));
      }
    } catch { setSavedResumeProfiles([]); }
  }, [isResume, featureAccess["resume.saved_profiles"]]);

  useEffect(() => {
    if (!isForm || !featureAccess["forms.saved_templates"]) return;
    try {
      const raw = localStorage.getItem("tusan-form-templates-v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedFormTemplates(parsed.filter(x => x && typeof x.name === "string" && Array.isArray(x.fields)));
      }
    } catch { setSavedFormTemplates([]); }
  }, [isForm, featureAccess["forms.saved_templates"]]);

  function validateResume() {
    if (!fullName.trim() || (!phone.trim() && !email.trim())) {
      setNotice("نام کامل و حداقل یک راه تماس معتبر وارد کنید.");
      return false;
    }
    if (phone.trim() && phone.replace(/[^0-9۰-۹٠-٩]/g, "").length < 7) {
      setNotice("شماره تماس باید حداقل ۷ رقم داشته باشد.");
      return false;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNotice("نشانی ایمیل معتبر وارد کنید.");
      return false;
    }
    if (resumeSkills.some(item => item.name.trim() && (!Number.isFinite(item.level) || item.level < 0 || item.level > 100)) ||
        resumeLanguages.some(item => item.name.trim() && (!Number.isFinite(item.level) || item.level < 0 || item.level > 100))) {
      setNotice("درصد تسلط مهارت‌ها و زبان‌ها باید بین صفر تا صد باشد.");
      return false;
    }
    return true;
  }

  function resumeUsageSignature() {
    return JSON.stringify({fullName,jobTitle,phone,email,city,website,summary,experience,education,courses,projects,achievements,interests,resumeSkills,resumeLanguages,resumePhoto,resumeTemplate,resumeAccent,resumeFont});
  }
  async function consumeResumeQuota(operationRef: UsageOperationRef) {
    const operationId = stableUsageOperationId(operationRef, resumeUsageSignature());
    const quota = await consumeToolUsageBundle("resume-builder", [{ metricCode: "resumes", units: 1 }], operationId);
    if (!quota.allowed) {
      setNotice(quotaErrorMessage(quota, "رزومه‌ساز"));
      return false;
    }
    return true;
  }

  function selectResumePhoto(file?: File) {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setNotice("تصویر پروفایل باید JPG یا PNG و حداکثر ۳ مگابایت باشد.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setResumePhoto(reader.result);
        setNotice("تصویر رزومه بارگذاری شد.");
      }
    };
    reader.onerror = () => setNotice("خواندن تصویر ناموفق بود.");
    reader.readAsDataURL(file);
  }

  async function canExportSelectedResumeStyle() {
    const premiumTemplates = ["hero", "sidebar", "gradient", "striped"];
    const premiumColors = ["#be123c", "#c2410c", "#a16207", "#0e7490", "#4f46e5"];
    if (premiumTemplates.includes(resumeTemplate)) {
      const access = await checkToolFeatureAccess("resume.premium_templates").catch(() => ({ allowed: false }));
      setFeatureAccess(current => ({ ...current, "resume.premium_templates": access.allowed }));
      if (!access.allowed) {
        setNotice("برای اعمال و دریافت این قالب، اشتراک توسن پلاس لازم است. پیش‌نمایش آن همچنان در دسترس شماست.");
        return false;
      }
    }
    if (premiumColors.includes(resumeAccent.toLowerCase())) {
      const access = await checkToolFeatureAccess("resume.custom_colors").catch(() => ({ allowed: false }));
      setFeatureAccess(current => ({ ...current, "resume.custom_colors": access.allowed }));
      if (!access.allowed) {
        setNotice("برای دریافت رزومه با این رنگ‌بندی، اشتراک توسن پلاس لازم است. می‌توانید رنگ را در پیش‌نمایش مشاهده کنید.");
        return false;
      }
    }
    return true;
  }


  async function printResume() {
    if (!validateResume() || usageActionInFlight.current.has("resume-print")) return;
    usageActionInFlight.current.add("resume-print");
    try {
      if (!(await canExportSelectedResumeStyle())) return;
      setNotice("در حال آماده‌سازی فایل PDF رزومه…");
      const resumeElement = document.querySelector<HTMLElement>(".resume-document");
      if (!resumeElement) throw new Error("پیش‌نمایش رزومه برای ساخت فایل پیدا نشد.");
      const pdfBlob = await createElementPdfBlob(resumeElement);
      if (!(await consumeResumeQuota(resumePrintOperationId))) return;
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: (fullName.trim().replace(/\s+/g, "-") || "resume") + ".pdf", blob: pdfBlob, openAfterSave: true });
      resumePrintOperationId.current = {signature:"",id:""};
      setResumeCustomizerOpen(false);
      setNotice("فایل PDF رزومه ساخته شد. " + saved.message + " مسیر: " + saved.location);
    } catch (error) {
      setNotice(error instanceof Error ? "دریافت PDF رزومه ناموفق بود: " + error.message : "دریافت PDF رزومه ناموفق بود.");
    } finally { usageActionInFlight.current.delete("resume-print"); }
  }

  async function exportResumeDocx() {
    if (!validateResume() || usageActionInFlight.current.has("resume-docx")) return;
    usageActionInFlight.current.add("resume-docx");
    setNotice("خروجی Word رزومه در حال تولید است…");
    try {
      if (!(await canExportSelectedResumeStyle())) return;
      const { Document, Packer, Paragraph, HeadingLevel, ImageRun } = await import("docx");
      const sectionRows: [string, string][] = [
        ["خلاصه حرفه‌ای", summary], ["سوابق شغلی", experience], ["تحصیلات", education],
        ["دوره‌ها و گواهی‌نامه‌ها", courses], ["پروژه‌ها", projects], ["دستاوردها", achievements], ["علایق و فعالیت‌ها", interests]
      ];
      const children = [
        ...(resumePhoto ? [new Paragraph({ children: [new ImageRun({
          data: Uint8Array.from(atob(resumePhoto.split(",")[1] ?? ""), char => char.charCodeAt(0)),
          type: resumePhoto.startsWith("data:image/jpeg") ? "jpg" : "png",
          transformation: { width: 110, height: 110 }
        })] })] : []),
        new Paragraph({ text: fullName, heading: HeadingLevel.TITLE, bidirectional: true }),
        new Paragraph({ text: jobTitle, heading: HeadingLevel.HEADING_1, bidirectional: true }),
        new Paragraph({ text: [phone, email, city, website].filter(Boolean).join(" | "), bidirectional: true }),
        ...sectionRows.flatMap(([heading, value]) => value.trim()
          ? [new Paragraph({ text: heading, heading: HeadingLevel.HEADING_2, bidirectional: true }),
             ...value.split(/\r?\n/).map(line => new Paragraph({ text: line, bidirectional: true }))]
          : []),
        ...(resumeSkills.some(item => item.name.trim()) ? [
          new Paragraph({ text: "مهارت‌ها", heading: HeadingLevel.HEADING_2, bidirectional: true }),
          ...resumeSkills.filter(item => item.name.trim()).map(item => new Paragraph({ text: item.name + " — " + item.level + "٪", bidirectional: true }))
        ] : []),
        ...(resumeLanguages.some(item => item.name.trim()) ? [
          new Paragraph({ text: "زبان‌ها", heading: HeadingLevel.HEADING_2, bidirectional: true }),
          ...resumeLanguages.filter(item => item.name.trim()).map(item => new Paragraph({ text: item.name + " — " + item.level + "٪", bidirectional: true }))
        ] : [])
      ];
      const blob = await Packer.toBlob(new Document({ styles: { default: { document: { run: { font: resumeFont } } } }, sections: [{ properties: {}, children }] }));
      if (!(await consumeResumeQuota(resumeDocxOperationId))) return;
      const saved = await saveOutputFile({ toolId: tool.id, toolTitle: tool.title, fileName: (fullName.trim().replace(/\s+/g, "-") || "resume") + ".docx", blob, openAfterSave: true });
      resumeDocxOperationId.current = {signature:"",id:""};
      setResumeCustomizerOpen(false);
      setNotice("فایل Word رزومه ساخته شد. " + saved.message + " مسیر: " + saved.location);
    } catch (error) {
      setNotice(error instanceof Error ? "ساخت فایل Word ناموفق بود: " + error.message : "ساخت فایل Word ناموفق بود.");
    } finally { usageActionInFlight.current.delete("resume-docx"); }
  }

  function updateResumeLevel(setter: (value: React.SetStateAction<ResumeLevel[]>) => void, id: number, patch: Partial<ResumeLevel>) {
    setter(items => items.map(item => item.id === id ? { ...item, ...patch } : item));
  }

  async function saveResumeProfile() {
    const access = await checkToolFeatureAccess("resume.saved_profiles").catch(() => ({ allowed: false }));
    setFeatureAccess(current => ({ ...current, "resume.saved_profiles": access.allowed }));
    if (!access.allowed) {
      setNotice("ذخیره پروفایل رزومه از امکانات توسن پلاس است.");
      return;
    }
    const name = resumeProfileName.trim();
    if (!name || !fullName.trim()) {
      setNotice("برای ذخیره پروفایل، نام پروفایل و نام صاحب رزومه را وارد کنید.");
      return;
    }
    const data = { fullName, jobTitle, phone, email, city, summary, experience, education, skills, courses, languages, projects, achievements, interests, website, resumePhoto, resumeSkills, resumeLanguages, resumeTemplate, resumeAccent, resumeFont };
    const next = [...savedResumeProfiles.filter(item => item.name !== name), { name, data }];
    try {
      localStorage.setItem("tusan-resume-profiles-v1", JSON.stringify(next));
      setSavedResumeProfiles(next);
      setNotice("پروفایل رزومه روی همین دستگاه ذخیره شد.");
    } catch { setNotice("ذخیره‌سازی دستگاه در دسترس نیست."); }
  }

  function loadResumeProfile(profile: { name: string; data: Record<string, unknown> }) {
    const d = profile.data;
    setFullName(String(d.fullName ?? "")); setJobTitle(String(d.jobTitle ?? ""));
    setPhone(String(d.phone ?? "")); setEmail(String(d.email ?? "")); setCity(String(d.city ?? ""));
    setSummary(String(d.summary ?? "")); setExperience(String(d.experience ?? "")); setEducation(String(d.education ?? ""));
    setSkills(String(d.skills ?? "")); setCourses(String(d.courses ?? "")); setLanguages(String(d.languages ?? "")); setProjects(String(d.projects ?? "")); setAchievements(String(d.achievements ?? "")); setInterests(String(d.interests ?? ""));
    setWebsite(String(d.website ?? "")); setResumePhoto(String(d.resumePhoto ?? ""));
    if (["classic", "minimal", "hero", "sidebar", "gradient", "striped"].includes(String(d.resumeTemplate))) setResumeTemplate(d.resumeTemplate as typeof resumeTemplate);
    if (typeof d.resumeAccent === "string" && /^#[0-9a-f]{6}$/i.test(d.resumeAccent)) setResumeAccent(d.resumeAccent);
    if (["Vazirmatn","Markazi Text","Estedad","Sahel","Shabnam","Samim","Parastoo","Gandom","Lalezar","Tanha"].includes(String(d.resumeFont))) setResumeFont(d.resumeFont as typeof resumeFont);
    const loadedSkills = Array.isArray(d.resumeSkills) ? d.resumeSkills as ResumeLevel[] : [];
    const loadedLanguages = Array.isArray(d.resumeLanguages) ? d.resumeLanguages as ResumeLevel[] : [];
    setResumeSkills(loadedSkills);
    setResumeLanguages(loadedLanguages);
    setNextResumeLevelId(Math.max(0, ...loadedSkills.map(item => item.id), ...loadedLanguages.map(item => item.id)) + 1);
    setNotice("پروفایل رزومه بارگذاری شد.");
  }

  async function saveFormTemplate() {
    const access = await checkToolFeatureAccess("forms.saved_templates").catch(() => ({ allowed: false }));
    setFeatureAccess(current => ({ ...current, "forms.saved_templates": access.allowed }));
    if (!access.allowed) {
      setNotice("ذخیره الگوهای فرم از امکانات توسن پلاس است. برای بررسی دسترسی، وارد حساب کاربری شوید.");
      return;
    }
    const name = formTemplateName.trim();
    if (!name || !formTitle.trim() || !formFields.length || formFields.some(field => !field.label.trim())) {
      setNotice("نام الگو، عنوان فرم و عنوان تمام فیلدها را تکمیل کنید.");
      return;
    }
    const next = [...savedFormTemplates.filter(item => item.name !== name), { name, title: formTitle, description: formDescription, fields: formFields }];
    setSavedFormTemplates(next);
    try { localStorage.setItem("tusan-form-templates-v1", JSON.stringify(next)); setNotice("الگوی فرم روی همین دستگاه ذخیره شد."); }
    catch { setNotice("فضای ذخیره‌سازی دستگاه در دسترس نیست."); }
  }

  async function exportFormCsv() {
    if (usageActionInFlight.current.has("form-csv")) return;
    usageActionInFlight.current.add("form-csv");
    try {
      const access = await checkToolFeatureAccess("forms.advanced_export").catch(() => ({ allowed: false }));
      setFeatureAccess(current => ({ ...current, "forms.advanced_export": access.allowed }));
      if (!access.allowed) {
        setNotice("خروجی پیشرفته فرم از امکانات توسن پلاس است. برای بررسی دسترسی، وارد حساب کاربری شوید.");
        return;
      }
      const cell = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
      const rows = [["عنوان فیلد", "نوع", "اجباری", "پاسخ"], ...formFields.map(field => [
        field.label, field.type, field.required ? "بله" : "خیر", formResponses[field.id] ?? ""
      ])];
      await download("form-responses.csv", "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n"), "text/csv");
      setNotice("خروجی CSV پاسخ‌های فرم آماده شد.");
    } finally { usageActionInFlight.current.delete("form-csv"); }
  }

  function captureDraft() {
    setDraftSnapshot({
      seller,buyer,sellerInfo,buyerInfo,invoiceNo,invoiceDate,lines,vat,discount,payment,invoiceLogo,invoiceSeal,invoiceSignature,sellerProfileName,
      fullName,jobTitle,phone,email,city,summary,experience,education,skills,courses,languages,website,
      resumePhoto,resumeSkills,resumeLanguages,resumeProfileName,resumeTemplate,resumeAccent,projects,achievements,interests,
      candidate,school,grade,slogan,promises,campaignContact,planTitle,planStart,planEnd,lessons,invoiceSealImage,invoiceSignatureImage,
      formTitle,formDescription,formFields,formResponses,nextField,category,fromUnit,toUnit,amount,
      loanAmount,loanRate,loanMonths,coursesRows,scale,birthDate,qrType,qrValue,qrExtra,qrImage
    });
  }
  function closeDraft(commit:boolean) {
    if(!commit&&draftSnapshot){
      const d=draftSnapshot;
      setSeller(d.seller as string);setBuyer(d.buyer as string);setSellerInfo(d.sellerInfo as string);setBuyerInfo(d.buyerInfo as string);setInvoiceNo(d.invoiceNo as string);setInvoiceDate(d.invoiceDate as string);setLines(d.lines as Line[]);setVat(d.vat as string);setDiscount(d.discount as string);setPayment(d.payment as string);setInvoiceLogo(d.invoiceLogo as string);setInvoiceSeal(d.invoiceSeal as string);setInvoiceSignature(d.invoiceSignature as string);setInvoiceSealImage(d.invoiceSealImage as string);setInvoiceSignatureImage(d.invoiceSignatureImage as string);setSellerProfileName(d.sellerProfileName as string);
      setFullName(d.fullName as string);setJobTitle(d.jobTitle as string);setPhone(d.phone as string);setEmail(d.email as string);setCity(d.city as string);setSummary(d.summary as string);setExperience(d.experience as string);setEducation(d.education as string);setSkills(d.skills as string);setCourses(d.courses as string);setLanguages(d.languages as string);setWebsite(d.website as string);
      setResumePhoto(d.resumePhoto as string);setResumeTemplate(d.resumeTemplate as typeof resumeTemplate);setResumeAccent(d.resumeAccent as string);setResumeSkills(d.resumeSkills as ResumeLevel[]);setResumeLanguages(d.resumeLanguages as ResumeLevel[]);setResumeProfileName(d.resumeProfileName as string);setProjects(d.projects as string);setAchievements(d.achievements as string);setInterests(d.interests as string);
      setCandidate(d.candidate as string);setSchool(d.school as string);setGrade(d.grade as string);setSlogan(d.slogan as string);setPromises(d.promises as string);setCampaignContact(d.campaignContact as string);setPlanTitle(d.planTitle as string);setPlanStart(d.planStart as string);setPlanEnd(d.planEnd as string);setLessons(d.lessons as Lesson[]);
      setFormTitle(d.formTitle as string);setFormDescription(d.formDescription as string);setFormFields(d.formFields as FormField[]);setFormResponses(d.formResponses as Record<number,string>);setNextField(d.nextField as number);setCategory(d.category as string);setFromUnit(d.fromUnit as string);setToUnit(d.toUnit as string);setAmount(d.amount as string);
      setLoanAmount(d.loanAmount as string);setLoanRate(d.loanRate as string);setLoanMonths(d.loanMonths as string);setCoursesRows(d.coursesRows as {name:string;grade:string;credits:string}[]);setScale(d.scale as string);setBirthDate(d.birthDate as string);setQrType(d.qrType as string);setQrValue(d.qrValue as string);setQrExtra(d.qrExtra as string);setQrImage(d.qrImage as string);
    }
    setDraftSnapshot(null);
  }

  const resumePreview = (
          <div className="resume-print-area">
            <article className={"resume-document mx-auto mt-4 w-full max-w-[820px] overflow-hidden bg-white text-slate-900 shadow-xl "+(resumeTemplate==="minimal"?"rounded-none border border-slate-200":resumeTemplate==="sidebar"?"rounded-xl":"rounded-2xl")} dir="rtl" style={{fontFamily:resumeFont==="Vazirmatn"?"Vazirmatn, sans-serif":resumeFont, "--resume-accent":resumeAccent} as React.CSSProperties}>
              {resumeTemplate==="sidebar" ? <div className="grid min-h-[900px] grid-cols-[minmax(190px,0.72fr)_minmax(0,1.8fr)] max-sm:grid-cols-1">
                <aside className="p-6 text-white" style={{background:resumeAccent}}>
                  {resumePhoto&&<img src={resumePhoto} alt="تصویر شخصی" className="mx-auto mb-4 h-32 w-32 rounded-full border-4 border-white/70 object-cover"/>}
                  <h1 className="text-2xl font-black">{fullName||"نام و نام خانوادگی"}</h1><p className="mt-2 text-sm opacity-90">{jobTitle||"عنوان شغلی"}</p>
                  <h2 className="mt-8 border-b border-white/40 pb-2 text-sm font-black">اطلاعات تماس</h2>
                  {[phone,email,city,website].filter(Boolean).map((value,i)=><p key={i} className="mt-2 break-all text-xs leading-6">{value}</p>)}
                  <h2 className="mt-8 border-b border-white/40 pb-2 text-sm font-black">مهارت‌ها</h2>
                  {resumeSkills.filter(x=>x.name.trim()).map(item=><div key={item.id} className="mt-3"><div className="flex justify-between gap-2 text-xs"><span>{item.name}</span><span>{item.level}٪</span></div><div className="mt-1 h-2 rounded-full bg-white/25"><div className="h-2 rounded-full bg-white" style={{width:item.level+"%"}}/></div></div>)}
                  <h2 className="mt-8 border-b border-white/40 pb-2 text-sm font-black">زبان‌ها</h2>
                  {resumeLanguages.filter(x=>x.name.trim()).map(item=><div key={item.id} className="mt-3"><div className="flex justify-between gap-2 text-xs"><span>{item.name}</span><span>{item.level}٪</span></div><div className="mt-1 h-2 rounded-full bg-white/25"><div className="h-2 rounded-full bg-white" style={{width:item.level+"%"}}/></div></div>)}
                </aside>
                <main className="space-y-5 p-7">
                  {[["خلاصه حرفه‌ای",summary],["سوابق شغلی",experience],["تحصیلات",education],["دوره‌ها و گواهی‌نامه‌ها",courses],["پروژه‌ها و نمونه‌کارها",projects],["دستاوردها و افتخارات",achievements],["علایق و فعالیت‌های تکمیلی",interests]].filter(([,v])=>String(v).trim()).map(([heading,value])=><section key={String(heading)}><h2 className="mb-2 border-b-2 pb-2 text-lg font-black" style={{borderColor:resumeAccent,color:resumeAccent}}>{heading}</h2><p className="whitespace-pre-wrap text-sm leading-8">{value}</p></section>)}
                </main>
              </div> : <>
                <header className="flex items-center gap-5 p-7" style={resumeTemplate==="hero"?{background:resumeAccent,color:"#fff"}:resumeTemplate==="gradient"?{background:"linear-gradient(120deg,"+resumeAccent+",#101d35)",color:"#fff"}:resumeTemplate==="minimal"?{borderBottom:"2px solid "+resumeAccent,paddingBottom:"1.25rem"}:{borderTop:"7px solid "+resumeAccent}}>
                  {resumePhoto&&<img src={resumePhoto} alt="تصویر شخصی" className="h-28 w-28 shrink-0 rounded-2xl object-cover" style={resumeTemplate==="hero"?{border:"3px solid #ffffffaa"}:{}}/>}
                  <div className="min-w-0"><h1 className="text-3xl font-black">{fullName||"نام و نام خانوادگی"}</h1><p className="mt-2 text-lg font-bold opacity-90">{jobTitle||"عنوان شغلی"}</p>
                    {resumeTemplate==="hero"||resumeTemplate==="gradient"?<p className="mt-3 text-xs leading-6 opacity-90">{[phone,email,city,website].filter(Boolean).join("  •  ")}</p>:null}
                  </div>
                </header>
                <div className="p-7">
                  {resumeTemplate==="striped"&&<table className="mb-6 w-full border-collapse text-sm"><tbody>{[["تلفن",phone],["ایمیل",email],["شهر",city],["وب‌سایت",website]].filter(([,v])=>String(v).trim()).map(([label,value],i)=><tr key={String(label)} style={{background:i%2===0?"#edf2f7":"#fff"}}><th className="w-1/4 p-3 text-right">{label}</th><td className="p-3">{value}</td></tr>)}</tbody></table>}
                  {resumeTemplate!=="hero"&&resumeTemplate!=="gradient"&&resumeTemplate!=="striped"&&<p className="mb-6 text-xs leading-7 text-slate-600">{[phone,email,city,website].filter(Boolean).join("  •  ")}</p>}
                  {[["خلاصه حرفه‌ای",summary],["سوابق شغلی",experience],["تحصیلات",education],["دوره‌ها و گواهی‌نامه‌ها",courses]].filter(([,v])=>String(v).trim()).map(([heading,value],i)=><section key={String(heading)} className="mb-5 p-3" style={resumeTemplate==="striped"?{background:i%2===0?"#f1f5f9":"#fff",borderRight:"4px solid "+resumeAccent}:resumeTemplate==="minimal"?{borderBottom:"1px solid #e2e8f0",paddingBottom:"1rem"}:resumeTemplate==="classic"?{borderRight:"3px solid "+resumeAccent,background:"#f8fafc"}:{}}><h2 className="mb-2 text-lg font-black" style={{color:resumeAccent}}>{heading}</h2><p className="whitespace-pre-wrap text-sm leading-8">{value}</p></section>)}
                  {<div className="grid gap-5 sm:grid-cols-2">
                    {[{heading:"مهارت‌ها",items:resumeSkills},{heading:"زبان‌ها",items:resumeLanguages}].map(({heading,items})=><section key={heading}><h2 className="mb-3 border-b-2 pb-2 text-lg font-black" style={{borderColor:resumeAccent,color:resumeAccent}}>{heading}</h2>{items.filter(item=>item.name.trim()).map(item=><div key={item.id} className="mb-3"><div className="mb-1 flex justify-between gap-2 text-xs"><strong>{item.name}</strong><span>{fa(item.level)}٪</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full" style={{width:item.level+"%",background:resumeAccent}}/></div></div>)}</section>)}
                  </div>}
                </div>
              </>}
            </article>
          </div>
  );
  const Root = embedded ? "div" : "main";
  return <Root dir="rtl" className={embedded ? "space-y-4" : "mx-auto min-h-screen w-full max-w-3xl space-y-4 px-4 pb-20 pt-6 sm:px-6"}>
    {!embedded && <header className={"tool-workspace-hero rounded-3xl bg-[#082337] p-4 text-white sm:p-6 "+(isResume?"print:hidden":"")}><div className="flex items-center gap-3"><Link href="/tools" aria-label="بازگشت به ابزارها" className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10"><ArrowRight size={18}/></Link><ToolIcon toolId={tool.id} mode={tool.mode} size={23} className="workspace-hero-icon"/><h1 className="text-xl font-black">{tool.title}</h1></div><p className="mt-2 text-sm leading-7 text-slate-300">{tool.description}</p></header>}

    {isInvoice && <><Section id="invoice-step-0" open={invoiceStep===0} onOpenChange={v=>setInvoiceStep(v?0:-1)} onOpen={captureDraft} onClose={closeDraft} title="مشخصات فاکتور"><div className="grid gap-3 sm:grid-cols-2"><Field label="نام فروشنده" value={seller} onChange={setSeller}/><Field label="نام خریدار" value={buyer} onChange={setBuyer}/><NumericField label="شماره فاکتور" value={invoiceNo} onChange={setInvoiceNo}/><label className="block text-sm font-bold">تاریخ فاکتور<input type="date" value={invoiceDate} onChange={e=>setInvoiceDate(e.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"/><small className="mt-1 block text-xs text-[var(--primary)]">تاریخ شمسی: {invoiceDateJalali}</small></label><Area label="اطلاعات فروشنده (نشانی، تلفن، شناسه)" value={sellerInfo} onChange={setSellerInfo}/><Area label="اطلاعات خریدار" value={buyerInfo} onChange={setBuyerInfo}/></div></Section>
      {canUseInvoiceProfiles&&<Section title="پروفایل‌های فروشنده (ویژه پلاس)"><div className="space-y-3"><Field label="نام پروفایل" value={sellerProfileName} onChange={setSellerProfileName} placeholder="مثلاً فروشگاه مرکزی"/><button type="button" onClick={saveSellerProfile} className="rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-bold text-white">ذخیره مشخصات فعلی</button>{sellerProfiles.map(profile=><div key={profile.name} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-muted)] p-3"><span className="text-sm font-bold">{profile.name}</span><button type="button" onClick={()=>{setSeller(profile.seller);setSellerInfo(profile.info);setNotice("پروفایل فروشنده بارگذاری شد.");}} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">بارگذاری</button></div>)}</div><p className="mt-2 text-xs text-[var(--text-muted)]">پروفایل‌ها فقط روی همین دستگاه ذخیره می‌شوند.</p></Section>}
      <Section id="invoice-step-1" open={invoiceStep===1} onOpenChange={v=>setInvoiceStep(v?1:-1)} onOpen={captureDraft} onClose={closeDraft} title="اقلام فاکتور"><div className="space-y-3">{lines.map((x, i) => <div key={i} className="grid gap-2 rounded-xl bg-[var(--surface-muted)] p-3 sm:grid-cols-[1fr_100px_140px_40px]"><Field label="شرح کالا یا خدمت" value={x.title} onChange={v=>setLines(old=>old.map((z,j)=>i===j?{...z,title:v}:z))}/><NumericField label="تعداد" value={x.qty} onChange={v=>setLines(old=>old.map((z,j)=>i===j?{...z,qty:v}:z))} decimal/><NumericField label="قیمت واحد (تومان)" value={x.price} onChange={v=>setLines(old=>old.map((z,j)=>i===j?{...z,price:v}:z))}/><button aria-label="حذف ردیف" onClick={()=>setLines(old=>old.filter((_,j)=>i!==j))} className="self-end rounded-lg p-2 text-red-600"><Trash2 size={18}/></button><p className="text-xs text-[var(--text-muted)] sm:col-span-4">جمع ردیف: {fa((Math.max(0,parse(x.qty)||0))*(Math.max(0,parse(x.price)||0)))} تومان</p></div>)}</div><button onClick={()=>setLines(old=>[...old,{title:"",qty:"1",price:""}])} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-sm font-bold"><Plus size={16}/>افزودن قلم</button></Section>
      <Section id="invoice-step-2" open={invoiceStep===2} onOpenChange={v=>setInvoiceStep(v?2:-1)} onOpen={captureDraft} onClose={closeDraft} title="تخفیف، مالیات و پرداخت"><div className="grid gap-3 sm:grid-cols-3"><NumericField label="تخفیف (%)" value={discount} onChange={setDiscount} decimal/><NumericField label="مالیات (%)" value={vat} onChange={setVat} decimal/><Field label="روش پرداخت" value={payment} onChange={setPayment}/></div><div className="mt-4 space-y-2 text-sm"><p>جمع جزء: {fa(subtotal)} تومان</p><p>تخفیف: {fa(discountAmount)} تومان</p><p>مالیات: {fa(taxAmount)} تومان</p><strong className="block text-xl text-[var(--primary)]">مبلغ نهایی: {fa(total)} تومان</strong></div></Section>
      <Section id="invoice-step-3" open={invoiceStep===3} onOpenChange={v=>setInvoiceStep(v?3:-1)} onOpen={captureDraft} onClose={closeDraft} title="لوگو، مهر و امضای فاکتور">
       {canUseInvoiceBranding ? <div className="space-y-3"><label className="block text-sm font-bold">لوگوی فاکتور (حداکثر ۲ مگابایت)<input type="file" accept="image/*" onChange={e=>selectInvoiceLogo(e.target.files?.[0])} className="mt-2 block w-full text-sm"/></label>{invoiceLogo&&<div className="flex items-center gap-3"><img src={invoiceLogo} alt="لوگوی فاکتور" className="h-16 max-w-32 object-contain"/><button type="button" onClick={()=>setInvoiceLogo("")} className="text-xs font-bold text-red-600">حذف لوگو</button></div>}<Field label="متن مهر / عنوان برند" value={invoiceSeal} onChange={setInvoiceSeal} placeholder="مثلاً پرداخت شد"/><Field label="نام امضاکننده" value={invoiceSignature} onChange={setInvoiceSignature}/><label className="block text-sm font-bold">تصویر مهر (زمینه روشن خودکار شفاف می‌شود)<input type="file" accept="image/*" onChange={e=>selectInvoiceAsset(e.target.files?.[0],"seal")} className="mt-2 block w-full text-sm"/></label>{invoiceSealImage&&<div className="flex items-center gap-3"><img src={invoiceSealImage} alt="مهر بدون زمینه روشن" className="h-20 max-w-32 object-contain"/><button type="button" onClick={()=>setInvoiceSealImage("")} className="text-xs text-red-600">حذف تصویر مهر</button></div>}<label className="block text-sm font-bold">تصویر امضا (زمینه روشن خودکار شفاف می‌شود)<input type="file" accept="image/*" onChange={e=>selectInvoiceAsset(e.target.files?.[0],"signature")} className="mt-2 block w-full text-sm"/></label>{invoiceSignatureImage&&<div className="flex items-center gap-3"><img src={invoiceSignatureImage} alt="امضای بدون زمینه روشن" className="h-16 max-w-40 object-contain"/><button type="button" onClick={()=>setInvoiceSignatureImage("")} className="text-xs text-red-600">حذف تصویر امضا</button></div>}</div> : <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950"><div className="flex items-center gap-2 font-black"><span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-100">✦</span>امکانات برندینگ ویژه توسن پلاس</div><p className="mt-2 text-sm leading-7">ثبت لوگوی فروشنده، تصویر مهر و امضا در نسخه فعلی برای حساب‌های توسن پلاس فعال است. پس از تهیه اشتراک، همین بخش برای افزودن و نمایش این موارد در پیش‌نمایش و خروجی چاپ فعال می‌شود.</p><Link href="/subscription" className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl bg-amber-600 px-4 text-sm font-black text-white">مشاهده و فعال‌سازی توسن پلاس</Link></div>}
      </Section>
      <div id="invoice-output" className="flex gap-2 print:hidden"><button onClick={() => void printInvoice()} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-bold text-white"><Printer size={17}/>دریافت PDF</button><button onClick={() => void exportInvoiceCsv()} className="rounded-xl border border-[var(--border)] px-4"><Download size={17}/></button></div>
      <div className="invoice-print-area hidden print:block">{canUseInvoiceBranding&&invoiceLogo&&<img src={invoiceLogo} alt="لوگو" style={{maxWidth:120,maxHeight:70,objectFit:"contain"}}/>}<h2>{seller}</h2>{!canRemoveInvoiceWatermark && <p className="mb-3 text-center text-xs text-gray-500">نسخه رایگان ابزارهای توسن</p>}<h1>فاکتور فروش شماره {invoiceNo}</h1><p>خریدار: {buyer} · تاریخ شمسی: {invoiceDateJalali}</p><p>{sellerInfo} {buyerInfo}</p><table className="w-full border-collapse text-sm"><thead><tr><th>شرح</th><th>تعداد</th><th>قیمت واحد</th><th>جمع</th></tr></thead><tbody>{lines.map((x,i)=><tr key={i}><td>{x.title}</td><td>{x.qty}</td><td>{x.price}</td><td>{(parse(x.qty)||0)*(parse(x.price)||0)}</td></tr>)}</tbody></table><h2>مبلغ نهایی: {fa(total)} تومان</h2><p>{payment}</p>{canUseInvoiceBranding&&<div className="mt-8 flex justify-between gap-6"><strong>{invoiceSeal&&<span className="block mb-3 rounded-full border-2 border-current px-4 py-2">{invoiceSeal}</span>}{invoiceSignature&&<span className="block">امضا: {invoiceSignature}</span>}{invoiceSignatureImage&&<img src={invoiceSignatureImage} alt="امضا" style={{maxWidth:150,maxHeight:65,objectFit:"contain"}}/>}{invoiceSealImage&&<img src={invoiceSealImage} alt="مهر" style={{maxWidth:100,maxHeight:100,objectFit:"contain"}}/>}</strong><span>مهر و امضا</span></div>}</div></>}

    {isResume && <>
      <div className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <div className="print:hidden mb-2 flex items-center justify-between gap-2"><strong className="text-sm font-black">پیش‌نمایش زنده رزومه</strong><button type="button" onClick={()=>{if(validateResume())setResumeCustomizerOpen(true)}} className="rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-black text-white">انتخاب قالب و دریافت</button></div>
        {resumePreview}
      </div>
      <div className="print:hidden space-y-4">
        <div id="resume-step-content" className="mb-3 grid grid-cols-4 gap-2" aria-label="مراحل تکمیل رزومه">
          {["اطلاعات فردی","سوابق و تحصیلات","مهارت‌ها","زبان‌ها"].map((label,index)=><button key={label} type="button" onClick={()=>setResumeStep(index)} className={"rounded-xl border px-2 py-3 text-center text-xs font-black transition "+(resumeStep===index?"border-[var(--primary)] bg-[var(--primary)] text-white":"border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]")}><span className="mx-auto mb-1 grid h-6 w-6 place-items-center rounded-full border border-current">{fa(index+1)}</span>{label}</button>)}
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between"><strong className="font-black">{["مرحله اول: اطلاعات فردی","مرحله دوم: سوابق و تحصیلات","مرحله سوم: مهارت‌ها","مرحله چهارم: زبان‌ها"][resumeStep]}</strong><span className="text-xs text-[var(--text-muted)]">{fa(Math.max(0,resumeStep+1))} از ۴</span></div>
          {resumeStep===0&&(
                    <Section id="resume-step-0" open={resumeStep===0} onOpenChange={v=>setResumeStep(v?0:-1)} onOpen={captureDraft} onClose={closeDraft} title="اطلاعات فردی و تصویر"><div className="grid gap-3 sm:grid-cols-2">
                      <Field label="نام و نام خانوادگی" value={fullName} onChange={setFullName}/>
                      <Field label="عنوان شغلی" value={jobTitle} onChange={setJobTitle}/>
                      <Field label="شماره تماس" type="tel" value={phone} onChange={setPhone}/>
                      <Field label="ایمیل" value={email} onChange={setEmail}/>
                      <Field label="شهر محل سکونت" value={city} onChange={setCity}/>
                      <Field label="وب‌سایت / لینک نمونه‌کار" value={website} onChange={setWebsite}/>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-4 rounded-2xl bg-[var(--surface-muted)] p-3">
                      {resumePhoto ? <img src={resumePhoto} alt="تصویر رزومه" className="h-20 w-20 rounded-2xl object-cover"/> : <div className="grid h-20 w-20 place-items-center rounded-2xl bg-[var(--surface)] text-2xl">👤</div>}
                      <div className="min-w-0 flex-1"><label className="block text-sm font-bold">تصویر پروفایل (حداکثر ۳ مگابایت)<input type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={e=>selectResumePhoto(e.target.files?.[0])} className="mt-2 block w-full text-xs"/></label><p className="mt-1 text-xs text-[var(--text-muted)]">تصویر در پیش‌نمایش، چاپ و خروجی Word استفاده می‌شود.</p></div>
                      {resumePhoto&&<button type="button" onClick={()=>setResumePhoto("")} className="rounded-lg px-3 py-2 text-xs font-bold text-red-600">حذف تصویر</button>}
                    </div></Section>
          )}
          {resumeStep===1&&(
                    <Section id="resume-step-1" open={resumeStep===1} onOpenChange={v=>setResumeStep(v?1:-1)} onOpen={captureDraft} onClose={closeDraft} title="خلاصه، سوابق و تحصیلات"><div className="space-y-3">
                      <Area label="خلاصه حرفه‌ای و هدف شغلی" value={summary} onChange={setSummary}/>
                      <Area label="سوابق شغلی (هر تجربه در یک خط یا چند خط)" value={experience} onChange={setExperience}/>
                      <Area label="تحصیلات" value={education} onChange={setEducation}/>
                      <Area label="دوره‌ها و گواهی‌نامه‌ها" value={courses} onChange={setCourses}/>
                      <Area label="پروژه‌ها و نمونه‌کارها" value={projects} onChange={setProjects}/>
                      <Area label="دستاوردها و افتخارات" value={achievements} onChange={setAchievements}/>
                      <Area label="علایق و فعالیت‌های تکمیلی" value={interests} onChange={setInterests}/>
                    </div></Section>
          )}
          {resumeStep===2&&(
                    <Section id="resume-step-2" open={resumeStep===2} onOpenChange={v=>setResumeStep(v?2:-1)} onOpen={captureDraft} onClose={closeDraft} title="مهارت‌ها و میزان تسلط"><div className="space-y-3">
                      {resumeSkills.map(item=><div key={item.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
                        <div className="flex items-center gap-2"><input value={item.name} onChange={e=>updateResumeLevel(setResumeSkills,item.id,{name:e.target.value})} placeholder="مثلاً مدیریت پروژه، Excel، طراحی..." className="min-h-10 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"/><button type="button" aria-label="حذف مهارت" onClick={()=>setResumeSkills(old=>old.filter(x=>x.id!==item.id))} className="p-2 text-red-600"><Trash2 size={17}/></button></div>
                        <div className="mt-3 flex items-center gap-3"><input type="range" min="0" max="100" step="5" value={item.level} onChange={e=>updateResumeLevel(setResumeSkills,item.id,{level:Number(e.target.value)})} className="min-w-0 flex-1 accent-[var(--primary)]" aria-label={"درصد تسلط "+item.name}/><strong className="w-12 text-left text-sm tabular-nums">{fa(item.level)}٪</strong></div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface)]"><div className="h-full rounded-full bg-[var(--primary)]" style={{width:item.level+"%"}}/></div>
                      </div>)}
                      <button type="button" onClick={()=>{setResumeSkills(old=>[...old,{id:nextResumeLevelId,name:"",level:70}]);setNextResumeLevelId(x=>x+1);}} className="inline-flex items-center gap-2 rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-sm font-bold"><Plus size={16}/>افزودن مهارت</button>
                    </div></Section>
          )}
          {resumeStep===3&&(
            <>
                    <Section id="resume-step-3" open={resumeStep===3} onOpenChange={v=>setResumeStep(v?3:-1)} onOpen={captureDraft} onClose={closeDraft} title="زبان‌ها و میزان تسلط"><div className="space-y-3">
                      {resumeLanguages.map(item=><div key={item.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
                        <div className="flex items-center gap-2"><input value={item.name} onChange={e=>updateResumeLevel(setResumeLanguages,item.id,{name:e.target.value})} placeholder="مثلاً فارسی، انگلیسی، آلمانی..." className="min-h-10 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"/><button type="button" aria-label="حذف زبان" onClick={()=>setResumeLanguages(old=>old.filter(x=>x.id!==item.id))} className="p-2 text-red-600"><Trash2 size={17}/></button></div>
                        <div className="mt-3 flex items-center gap-3"><input type="range" min="0" max="100" step="5" value={item.level} onChange={e=>updateResumeLevel(setResumeLanguages,item.id,{level:Number(e.target.value)})} className="min-w-0 flex-1 accent-[var(--primary)]" aria-label={"درصد تسلط "+item.name}/><strong className="w-12 text-left text-sm tabular-nums">{fa(item.level)}٪</strong></div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface)]"><div className="h-full rounded-full bg-[var(--primary)]" style={{width:item.level+"%"}}/></div>
                      </div>)}
                      <button type="button" onClick={()=>{setResumeLanguages(old=>[...old,{id:nextResumeLevelId,name:"",level:70}]);setNextResumeLevelId(x=>x+1);}} className="inline-flex items-center gap-2 rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-sm font-bold"><Plus size={16}/>افزودن زبان</button>
                    </div></Section>
                    {featureAccess["resume.saved_profiles"]&&<Section title="پروفایل‌های ذخیره‌شده (ویژه پلاس)"><div className="space-y-3"><Field label="نام پروفایل" value={resumeProfileName} onChange={setResumeProfileName} placeholder="مثلاً رزومه برنامه‌نویسی"/><button type="button" onClick={saveResumeProfile} className="rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-bold text-white">ذخیره اطلاعات فعلی</button>{savedResumeProfiles.map(profile=><div key={profile.name} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-muted)] p-3"><span className="text-sm font-bold">{profile.name}</span><button type="button" onClick={()=>loadResumeProfile(profile)} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">بارگذاری</button></div>)}</div><p className="text-xs text-[var(--text-muted)]">پروفایل‌ها فقط روی همین دستگاه و مرورگر ذخیره می‌شوند.</p></Section>}
            

            </>
          )}
          <div className="mt-4 flex gap-2 border-t border-[var(--border)] pt-3">
            <button type="button" disabled={resumeStep===0} onClick={()=>setResumeStep(s=>Math.max(0,s-1))} className="min-h-11 flex-1 rounded-xl border border-[var(--border)] font-bold disabled:opacity-40">مرحله قبل</button>
            {resumeStep<3?<button type="button" onClick={()=>setResumeStep(s=>Math.min(3,s+1))} className="min-h-11 flex-1 rounded-xl bg-[var(--primary)] font-bold text-white">مرحله بعد</button>:<button type="button" onClick={()=>{if(validateResume())setResumeCustomizerOpen(true)}} className="min-h-11 flex-1 rounded-xl bg-[var(--primary)] font-black text-white">انتخاب قالب و دریافت</button>}
          </div>
        </div>
        <p className="mt-2 text-center text-[11px] text-[var(--text-muted)]">سهمیه رایگان: روزانه ۲ رزومه و ماهانه ۱۰ رزومه؛ برای ثبت سهمیه باید وارد حساب رایگان شوید.</p>
      </div>

      {resumeCustomizerOpen&&<div className="print:hidden fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-950/70 p-2 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true" aria-label="انتخاب قالب رزومه">
        <section className="my-auto w-full max-w-5xl rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-2xl sm:p-5">
          <header className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-lg font-black sm:text-xl">شخصی‌سازی و دریافت رزومه</h2><p className="mt-1 text-xs text-[var(--text-muted)]">قالب، رنگ و فونت را انتخاب کنید؛ پیش‌نمایش هم‌زمان تغییر می‌کند.</p></div><button type="button" aria-label="بستن پنجره" onClick={()=>setResumeCustomizerOpen(false)} className="rounded-xl border border-[var(--border)] p-2"><X size={18}/></button></header>
          <div className="max-h-[42vh] overflow-y-auto rounded-2xl bg-slate-100 p-2 sm:max-h-[48vh] sm:p-3">{resumePreview}</div>
          <div className="mt-4"><div className="flex items-center justify-between gap-2"><strong className="text-sm">قالب رزومه</strong><span className="text-[10px] text-[var(--text-muted)]">برای مشاهده همه قالب‌ها افقی پیمایش کنید</span></div>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
              {([["classic","کلاسیک",false],["minimal","مینیمال",false],["hero","Hero",true],["sidebar","ستون کناری",true],["gradient","گرادیانی",true],["striped","جدولی",true]] as [string,string,boolean][]).map(([id,label,premium])=><button key={id} type="button" onClick={()=>setResumeTemplate(id as typeof resumeTemplate)} aria-pressed={resumeTemplate===id} className={"w-[104px] shrink-0 rounded-xl border p-2 text-center "+(resumeTemplate===id?"border-[var(--primary)] bg-[var(--surface-muted)] ring-2 ring-[var(--primary)]":"border-[var(--border)]")}>
                <span className="mx-auto flex h-16 w-16 flex-col gap-1 overflow-hidden rounded-md border border-slate-300 bg-white p-1">
                  {id==="hero"||id==="gradient"?<span className="h-5 rounded-sm" style={{background:id==="gradient"?"linear-gradient(90deg,"+resumeAccent+",#1e293b)":resumeAccent}}/>:id==="sidebar"?<span className="flex h-full gap-1"><i className="w-5 rounded-sm" style={{background:resumeAccent}}/><i className="flex-1 space-y-1 pt-1"><b className="block h-1 rounded bg-slate-300"/><b className="block h-1 w-3/4 rounded bg-slate-200"/><b className="block h-1 rounded bg-slate-200"/></i></span>:id==="striped"?<span className="space-y-1">{[0,1,2].map(n=><i key={n} className="block h-3 rounded-sm" style={{background:n%2? "#fff":"#e2e8f0",borderRight:"3px solid "+resumeAccent}}/>)}</span>:<><span className="h-1 rounded" style={{background:resumeAccent}}/><span className="mt-1 h-1 w-3/4 rounded bg-slate-300"/><span className="h-1 w-full rounded bg-slate-200"/><span className="h-1 w-2/3 rounded bg-slate-200"/></>}
                </span><strong className="mt-2 block text-xs">{label}</strong>{premium&&<small className="text-[9px] font-bold text-amber-700">پلاس</small>}
              </button>)}
            </div>
          </div>
          {!featureAccess["resume.premium_templates"]&&<p className="mt-1 rounded-xl bg-amber-50 p-2 text-[11px] leading-5 text-amber-900">قالب‌های Hero، ستون کناری، گرادیانی و جدولی ویژه توسن پلاس هستند. <Link href="/subscription" className="font-black underline">مشاهده پلاس</Link></p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--border)] p-3"><strong className="text-sm">رنگ قالب</strong><div className="mt-3 flex flex-wrap gap-3">{[["سبز","#0f766e"],["آبی","#1d4ed8"],["بنفش","#7c3aed"],["ذغالی","#334155"],["زرشکی","#be123c"],["نارنجی","#c2410c"],["طلایی","#a16207"],["فیروزه‌ای","#0e7490"],["نیلی","#4f46e5"]].map(([label,color])=><button key={color} type="button" aria-label={"رنگ "+label} title={label} onClick={()=>setResumeAccent(color)} className={"h-8 w-8 rounded-full border-2 "+(resumeAccent===color?"border-slate-950 ring-2 ring-offset-2 ring-slate-400":"border-white shadow")} style={{background:color}}/>)}</div>{featureAccess["resume.custom_colors"]&&<label className="mt-3 flex items-center gap-2 text-xs font-bold">رنگ دلخواه<input type="color" value={resumeAccent} onChange={e=>setResumeAccent(e.target.value)} className="h-9 w-12 rounded-lg"/></label>}</div>
            <div className="rounded-xl border border-[var(--border)] p-3"><strong className="text-sm">فونت رزومه</strong><Select label="انتخاب فونت" value={resumeFont} onChange={v=>setResumeFont(v as typeof resumeFont)} options={[["Vazirmatn","وزیرمتن"],["Estedad","استعداد"],["Sahel","ساحل"],["Shabnam","شبنم"],["Samim","صمیم"],["Parastoo","پرستو"],["Gandom","گندم"],["Lalezar","لاله‌زار"],["Tanha","تنها"],["Markazi Text","مرکزی متن"]]}/><p className="mt-2 text-[10px] text-[var(--text-muted)]">فونت انتخابی در پیش‌نمایش و چاپ PDF اعمال می‌شود.</p></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={()=>void printResume()} className="min-h-12 flex-1 rounded-xl bg-[var(--primary)] px-4 font-black text-white"><Printer className="ml-2 inline" size={17}/>دریافت PDF</button><button type="button" onClick={()=>void exportResumeDocx()} className="min-h-12 flex-1 rounded-xl border border-[var(--border)] px-4 font-black">دریافت Word</button></div>
          <p className="mt-2 text-center text-[10px] leading-5 text-[var(--text-muted)]">سهمیه رزومه فقط هنگام دریافت ثبت می‌شود. قالب‌ها و رنگ‌های ویژه فقط هنگام خروجی گرفتن نیازمند پلاس هستند.</p>
        </section>
      </div>}

    </>}

    {isPoster && <><Section onOpen={captureDraft} onClose={closeDraft} title="مشخصات نامزد انتخابات"><div className="grid gap-3 sm:grid-cols-2"><Field label="نام و نام خانوادگی" value={candidate} onChange={setCandidate}/><Field label="مدرسه" value={school} onChange={setSchool}/><Field label="پایه و کلاس" value={grade} onChange={setGrade}/><Field label="راه ارتباطی (اختیاری)" value={campaignContact} onChange={setCampaignContact}/></div><div className="mt-3 space-y-3"><Field label="شعار انتخاباتی" value={slogan} onChange={setSlogan}/><Area label="برنامه‌ها و وعده‌های انتخاباتی (هر مورد در یک خط)" value={promises} onChange={setPromises}/></div></Section><button type="button" onClick={()=>{if(!candidate.trim()||!school.trim()||!grade.trim()||!slogan.trim()||!promises.trim()){setNotice("نام نامزد، مدرسه، پایه، شعار و حداقل یک برنامه را وارد کنید.");return;}setNotice("");print();}} className="print:hidden flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-bold text-white"><Printer size={17}/>چاپ پوستر</button><article className="hidden print:block border-4 border-black p-8 text-center"><h1 className="text-4xl font-black">انتخابات شورای دانش‌آموزی</h1><h2 className="mt-8 text-5xl font-black">{candidate}</h2><p className="mt-4 text-2xl">{school} · {grade}</p><h3 className="mt-8 text-3xl font-bold">{slogan}</h3><ul className="mt-8 list-disc text-right text-xl leading-10">{promises.split("\n").filter(Boolean).map((x,i)=><li key={i}>{x}</li>)}</ul><p className="mt-8">{campaignContact}</p></article></>}

    {isPlan && <><Section onOpen={captureDraft} onClose={closeDraft} title="تنظیم برنامه"><div className="grid gap-3 sm:grid-cols-3"><Field label="عنوان برنامه" value={planTitle} onChange={setPlanTitle}/><Field label="شروع روز" type="time" value={planStart} onChange={setPlanStart}/><Field label="پایان روز" type="time" value={planEnd} onChange={setPlanEnd}/></div><p className="mt-3 text-xs text-[var(--text-muted)]">برای هر روز، فعالیت‌ها را در خانه‌های جدول بنویسید. برنامه در همین دستگاه نگهداری موقت می‌شود.</p></Section><Section onOpen={captureDraft} onClose={closeDraft} title="برنامه هفتگی"><div className="space-y-3">{days.map((day,i)=><div key={day} className="rounded-xl bg-[var(--surface-muted)] p-3"><h3 className="mb-2 font-black">{day}</h3><textarea value={lessons[i].tasks??""} onChange={e=>setLessons(old=>old.map((x,j)=>j===i?{...x,tasks:e.target.value}:x))} rows={3} placeholder="مثلاً ۸ تا ۹ ریاضی؛ ۹ تا ۹:۳۰ استراحت..." className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 leading-7"/></div>)}</div></Section><div className="flex gap-2 print:hidden"><button onClick={printStudyPlan} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-bold text-white"><Printer size={17}/>چاپ برنامه</button><button onClick={()=>download("weekly-study-plan.txt",planTitle+"\n"+planStart+" تا "+planEnd+"\n"+days.map((d,i)=>d+"\n"+(lessons[i].tasks??"")).join("\n\n"))} className="rounded-xl border border-[var(--border)] px-4"><Download size={17}/></button></div></>}

    {isForm && <>{featureAccess["forms.saved_templates"] && <Section title="الگوهای ذخیره‌شده"><div className="space-y-3"><Field label="نام الگوی جدید" value={formTemplateName} onChange={setFormTemplateName} placeholder="مثلاً ثبت سفارش مشتری"/><button type="button" onClick={saveFormTemplate} className="rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-bold text-white">ذخیره الگوی فعلی</button>{savedFormTemplates.length>0&&<div className="space-y-2">{savedFormTemplates.map(item=><div key={item.name} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-muted)] p-3"><span className="text-sm font-bold">{item.name}</span><button type="button" onClick={()=>{setFormTitle(item.title);setFormDescription(item.description);setFormFields(item.fields);setFormResponses({});setNotice("الگو بارگذاری شد.");}} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs font-bold">بارگذاری</button></div>)}</div>}</div><p className="mt-2 text-xs text-[var(--text-muted)]">الگوها فقط در حافظه همین دستگاه و مرورگر ذخیره می‌شوند.</p></Section>}<Section onOpen={captureDraft} onClose={closeDraft} title="مشخصات فرم"><div className="space-y-3"><Field label="عنوان فرم" value={formTitle} onChange={setFormTitle}/><Area label="توضیحات فرم" value={formDescription} onChange={setFormDescription}/></div></Section><Section onOpen={captureDraft} onClose={closeDraft} title="فیلدهای فرم"><div className="space-y-3">{formFields.map(f=><div key={f.id} className="grid gap-2 rounded-xl bg-[var(--surface-muted)] p-3 sm:grid-cols-[1fr_150px_auto_auto]"><Field label="عنوان فیلد" value={f.label} onChange={v=>setFormFields(old=>old.map(x=>x.id===f.id?{...x,label:v}:x))}/><Select label="نوع پاسخ" value={f.type} onChange={v=>setFormFields(old=>old.map(x=>x.id===f.id?{...x,type:v}:x))} options={[["text","متن کوتاه"],["textarea","متن بلند"],["tel","شماره تماس"],["email","ایمیل"],["date","تاریخ"],["number","عدد"],["select","انتخابی"]]}/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.required} onChange={e=>setFormFields(old=>old.map(x=>x.id===f.id?{...x,required:e.target.checked}:x))}/>اجباری</label><button aria-label="حذف فیلد" onClick={()=>setFormFields(old=>old.filter(x=>x.id!==f.id))} className="self-end p-2 text-red-600"><Trash2 size={18}/></button>{f.type==="select"&&<div className="sm:col-span-4"><Field label="گزینه‌ها (با ویرگول جدا کنید)" value={f.options} onChange={v=>setFormFields(old=>old.map(x=>x.id===f.id?{...x,options:v}:x))}/></div>}</div>)}</div><button onClick={()=>{setFormFields(old=>[...old,{id:nextField,label:"",type:"text",required:false,options:""}]);setNextField(x=>x+1);}} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-sm font-bold"><Plus size={16}/>افزودن فیلد</button></Section><Section onOpen={captureDraft} onClose={closeDraft} title="پیش‌نمایش فرم"><h3 className="font-black">{formTitle}</h3><p className="mb-4 mt-1 text-sm text-[var(--text-muted)]">{formDescription}</p><div className="space-y-3">{formFields.map(f=><label key={f.id} className="block text-sm font-bold">{f.label||"فیلد بدون عنوان"} {f.required&&<span className="text-red-600">*</span>}{f.type==="textarea"?<textarea value={formResponses[f.id]??""} onChange={e=>setFormResponses(old=>({...old,[f.id]:e.target.value}))} rows={2} className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"/>:f.type==="select"?<select value={formResponses[f.id]??""} onChange={e=>setFormResponses(old=>({...old,[f.id]:e.target.value}))} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"><option value="">انتخاب کنید</option>{f.options.split(",").filter(Boolean).map(o=><option key={o}>{o.trim()}</option>)}</select>:<input type={f.type} value={formResponses[f.id]??""} onChange={e=>setFormResponses(old=>({...old,[f.id]:e.target.value}))} required={f.required} className="mt-2 min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"/>}</label>)}</div></Section><div className="flex flex-wrap gap-2 print:hidden"><button onClick={()=>download("form-schema.json",JSON.stringify({title:formTitle,description:formDescription,fields:formFields},null,2),"application/json")} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-3 text-sm font-bold text-white"><Download size={16}/>دریافت ساختار فرم</button><button onClick={()=>void copyFormResponses()} className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm font-bold">کپی پاسخ‌ها</button><button onClick={print} className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm font-bold">چاپ فرم و پاسخ‌ها</button>{featureAccess["forms.advanced_export"]&&<button onClick={exportFormCsv} className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm font-bold">خروجی CSV (پلاس)</button>}</div><div className="hidden print:block"><h2>{formTitle}</h2><p>{formDescription}</p>{formFields.map(f=><p key={f.id}>{f.label}: {formResponses[f.id]??"—"}</p>)}</div><p className="text-xs leading-6 text-[var(--text-muted)]">فرم و پاسخ‌ها فقط در حافظه همین صفحه هستند؛ برای نگهداری، پاسخ‌ها را کپی یا چاپ کنید.</p><p className="text-xs leading-6 text-[var(--text-muted)]">این ابزار فرم قابل چاپ/تعریف فیلد می‌سازد؛ ذخیره پاسخ‌ها یا ارسال آنلاین در این نسخه فعال نیست.</p></>}

    {isUnit && <Section direct title="تبدیل واحد"><div className="grid gap-3 sm:grid-cols-2"><Select label="دسته‌بندی" value={category} onChange={v=>{setCategory(v);const list=units[v];setFromUnit(list[0].label);setToUnit(list[1].label);}} options={[[ "length","طول"],["mass","وزن و جرم"],["area","مساحت"],["volume","حجم"],["speed","سرعت"],["time","زمان"],["data","حجم داده"],["temperature","دما"]]}/><Field label="مقدار" value={amount} onChange={setAmount}/><Select label="از واحد" value={fromUnit} onChange={setFromUnit} options={units[category].map(u=>[u.label,u.label] as [string,string])}/><Select label="به واحد" value={toUnit} onChange={setToUnit} options={units[category].map(u=>[u.label,u.label])}/></div><div className="mt-5 rounded-xl bg-[var(--surface-muted)] p-5 text-center"><p className="text-sm text-[var(--text-muted)]">نتیجه تبدیل</p><strong className="mt-2 block text-3xl text-[var(--primary)]">{Number.isFinite(convertResult)?fa(convertResult):"مقدار معتبر وارد کنید"}</strong><p className="mt-2 text-xs text-[var(--text-muted)]">{fromUnit} → {toUnit}</p>{Number.isFinite(convertResult)&&<button type="button" onClick={()=>void saveCalculationResult("unit-conversion.txt","مقدار: "+amount+"\nاز: "+fromUnit+"\nبه: "+toUnit+"\nنتیجه: "+convertResult)} className="mt-3 rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-bold">ثبت نتیجه در سوابق</button>}</div></Section>}

    {isLoan && <><Section direct title="مشخصات وام"><div className="grid gap-3 sm:grid-cols-3"><Field label="مبلغ وام (تومان)" value={loanAmount} onChange={setLoanAmount}/><Field label="سود سالانه (%)" value={loanRate} onChange={setLoanRate}/><Field label="مدت (ماه)" value={loanMonths} onChange={setLoanMonths}/></div></Section>{loanSchedule.length>0?<Section direct title="نتیجه و جدول اقساط"><div className="grid grid-cols-2 gap-3 text-center"><div className="rounded-xl bg-[var(--surface-muted)] p-3"><p className="text-xs">قسط ماهانه</p><strong>{fa(loanSchedule[0].pay)} تومان</strong></div><div className="rounded-xl bg-[var(--surface-muted)] p-3"><p className="text-xs">کل سود</p><strong>{fa(loanSchedule.reduce((s,x)=>s+x.interest,0))} تومان</strong></div></div><div className="mt-4 max-h-96 overflow-auto"><table className="w-full text-right text-xs"><thead><tr><th className="p-2">قسط</th><th>اصل</th><th>سود</th><th>مانده</th></tr></thead><tbody>{loanSchedule.map(x=><tr key={x.month} className="border-t border-[var(--border)]"><td className="p-2">{fa(x.month)}</td><td>{fa(x.principal)}</td><td>{fa(x.interest)}</td><td>{fa(x.balance)}</td></tr>)}</tbody></table></div><button onClick={()=>download("loan-schedule.csv",["month,principal,interest,balance",...loanSchedule.map(x=>[x.month,x.principal,x.interest,x.balance].join(","))].join("\n"),"text/csv")} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-3 text-sm font-bold text-white"><Download size={16}/>دریافت جدول اقساط</button></Section>:<p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">مبلغ، نرخ و مدت را معتبر وارد کنید. مدت باید عدد صحیح ۱ تا ۶۰۰ و سود سالانه بین صفر تا ۱۰۰۰ درصد باشد.</p>}</>}

    {isAverage && <><Section direct title="نمرات و واحدها"><Field label="مقیاس نمره (مثلاً ۲۰ یا ۱۰۰)" value={scale} onChange={setScale}/><div className="mt-3 space-y-3">{coursesRows.map((x,i)=><div key={i} className="grid gap-2 rounded-xl bg-[var(--surface-muted)] p-3 sm:grid-cols-[1fr_100px_100px_auto]"><Field label="نام درس" value={x.name} onChange={v=>setCoursesRows(old=>old.map((z,j)=>i===j?{...z,name:v}:z))}/><Field label="نمره" value={x.grade} onChange={v=>setCoursesRows(old=>old.map((z,j)=>i===j?{...z,grade:v}:z))}/><Field label="واحد" value={x.credits} onChange={v=>setCoursesRows(old=>old.map((z,j)=>i===j?{...z,credits:v}:z))}/><button onClick={()=>setCoursesRows(old=>old.filter((_,j)=>i!==j))} className="self-end p-2 text-red-600"><Trash2 size={18}/></button></div>)}</div><button onClick={()=>setCoursesRows(old=>[...old,{name:"",grade:"",credits:"1"}])} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[var(--surface-muted)] px-4 py-3 text-sm font-bold"><Plus size={16}/>افزودن درس</button></Section><Section direct title="معدل وزنی"><strong className="text-3xl text-[var(--primary)]">{Number.isFinite(gpa)?fa(gpa):scaleValid?"نمره معتبر وارد کنید":"مقیاس باید بین ۱ تا ۱۰۰۰ باشد"}</strong><p className="mt-2 text-xs text-[var(--text-muted)]">درس‌های معتبر: {fa(validCourses.length)} از {fa(coursesRows.length)} · مجموع واحد: {fa(creditSum)}</p>{scaleValid&&validCourses.length>0&&<button type="button" onClick={()=>void saveCalculationResult("average-result.txt","مقیاس: "+scale+"\n"+validCourses.map(x=>x.name+": "+x.grade+" ("+x.credits+" واحد)").join("\n")+"\nمعدل: "+gpa)} className="mt-3 rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-bold">ثبت نتیجه در سوابق</button>}</Section></> }

    {isAge && <Section direct title="محاسبه سن"><Field label="تاریخ تولد" type="date" value={birthDate} onChange={setBirthDate}/>{birthDate&&<div className="mt-4 rounded-xl bg-[var(--surface-muted)] p-5 text-center">{age?<><strong className="block text-3xl text-[var(--primary)]">{fa(age.y)} سال، {fa(age.m)} ماه و {fa(age.d)} روز</strong><p className="mt-3 text-sm">تاریخ تولد در تقویم شمسی: {age.jalali}</p></>:<p role="alert">تاریخ تولد نباید در آینده باشد.</p>}</div>}<p className="mt-3 text-xs text-[var(--text-muted)]">محاسبه دقیق فاصله تقویمی انجام می‌شود؛ تاریخ ورودی از انتخابگر تاریخ دستگاه گرفته می‌شود و معادل شمسی نیز نمایش داده می‌شود.</p>{age&&<button type="button" onClick={()=>void saveCalculationResult("age-result.txt","تاریخ تولد: "+birthDate+"\nسن: "+age.y+" سال، "+age.m+" ماه و "+age.d+" روز\nتاریخ شمسی: "+age.jalali)} className="mt-3 rounded-xl border border-[var(--border)] px-4 py-2 text-xs font-bold">ثبت نتیجه در سوابق</button>}</Section> }

    {isQr && <>{featureAccess["qr.branding"]&&<Section title="شخصی‌سازی QR (ویژه پلاس)"><div className="grid grid-cols-2 gap-3"><Field label="رنگ کد" value={qrForeground} onChange={setQrForeground} type="color"/><Field label="رنگ پس‌زمینه" value={qrBackground} onChange={setQrBackground} type="color"/></div><p className="mt-2 text-xs text-[var(--text-muted)]">برای اسکن‌پذیری، کنتراست کافی میان رنگ کد و پس‌زمینه حفظ شود.</p></Section>}<Section direct title="نوع QR Code"><Select label="محتوا" value={qrType} onChange={setQrType} options={[["text","متن ساده"],["url","آدرس وب‌سایت"],["wifi","اتصال Wi-Fi"],["email","ایمیل"],["phone","شماره تلفن"],["sms","پیامک"]]}/><div className="mt-3 space-y-3">{qrType==="wifi"?<><Field label="نام شبکه (SSID)" value={qrValue} onChange={setQrValue}/><Field label="رمز شبکه" value={qrExtra} onChange={setQrExtra}/></>:qrType==="sms"?<><Field label="شماره مقصد" value={qrValue} onChange={setQrValue}/><Area label="متن پیامک" value={qrExtra} onChange={setQrExtra}/></>:<Field label={qrType==="url"?"نشانی وب":qrType==="email"?"آدرس ایمیل":qrType==="phone"?"شماره تلفن":"متن QR"} value={qrValue} onChange={setQrValue}/>}</div><button onClick={()=>void makeQr()} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-bold text-white">ساخت QR Code</button>{qrImage&&<div className="mt-4 flex flex-col items-center gap-3"><img src={qrImage} alt="QR تولیدشده" className="h-64 w-64 bg-white p-2"/><button type="button" onClick={()=>void saveQrImage()} className="rounded-xl border border-[var(--border)] px-4 py-3 text-sm font-bold">ذخیره PNG</button></div>}</Section>{featureAccess["qr.batch_generation"]&&<Section title="تولید گروهی QR (ویژه پلاس)"><Area label="هر متن یا نشانی در یک خط (حداکثر ۲۰ مورد)" value={qrBatchText} onChange={setQrBatchText} rows={6}/><button type="button" onClick={()=>void makeQrBatch()} className="mt-3 min-h-11 w-full rounded-xl bg-[var(--primary)] px-4 font-bold text-white">ساخت PDF کدهای QR</button></Section>}</>}

    {(isInvoice || isResume) && <div className="print:hidden fixed right-4 z-[70]" style={{ bottom: "calc(5.5rem + env(safe-area-inset-bottom))" }}>
      <button type="button" onClick={isInvoice ? saveInvoiceAndNext : saveResumeAndNext} aria-label={isInvoice ? (invoiceStep < 3 ? "ذخیره فاکتور و رفتن به بخش بعد" : "ذخیره فاکتور و رفتن به خروجی") : (resumeStep < 3 ? "ذخیره اطلاعات و رفتن به مرحله بعد" : "ذخیره و انتخاب قالب رزومه")} title={isInvoice ? "ذخیره و مرحله بعد" : "ذخیره و مرحله بعد"} className="grid size-14 place-items-center rounded-full bg-[var(--primary)] text-white shadow-2xl ring-4 ring-[var(--surface)]">
        <Save size={22}/>
      </button>
    </div>}
    {notice&&<p role="status" className="fixed left-3 right-3 top-3 z-[100] mx-auto max-w-xl rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm shadow-xl">{notice}</p>}
    <div className="text-center text-xs text-[var(--text-muted)]">پردازش و محاسبات این ابزار روی دستگاه انجام می‌شود.</div>
  </Root>;
}

export default function CustomToolWorkspace(props: { tool: ToolEntry; embedded?: boolean }) {
  if (props.tool.id === "student-council-poster") return <ElectionPosterWorkspace />;
  if (props.tool.id === "weekly-study-plan") return <StudyPlannerWorkspace />;
  return <CustomToolWorkspaceLegacy {...props} />;
}

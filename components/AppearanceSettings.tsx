"use client";

import Link from "next/link";
import { ArrowRight, Check, Moon, RotateCcw, Settings2, Sun, Monitor, Type, Palette, LayoutGrid, Accessibility } from "lucide-react";
import { useAppearance, type AccentColor, type Density, type FontChoice, type TextScale, type ThemeMode } from "@/components/AppearanceProvider";

const accents: {id:AccentColor;label:string;color:string}[] = [
  {id:"emerald",label:"زمردی",color:"#079879"},
  {id:"blue",label:"آبی",color:"#3478c8"},
  {id:"violet",label:"بنفش",color:"#8061c8"},
  {id:"amber",label:"کهربایی",color:"#bd801e"},
  {id:"rose",label:"رزگلد",color:"#cf627b"}
];
function Choice({active,onClick,children}:{active:boolean;onClick:()=>void;children:React.ReactNode}) {
 return <button type="button" aria-pressed={active} onClick={onClick} className={active?"appearance-choice selected":"appearance-choice"}>{children}{active&&<Check size={16}/>}</button>;
}
export default function AppearanceSettings() {
 const {settings,update,reset,resolvedMode}=useAppearance();
 return <main dir="rtl" className="settings-page">
  <header className="settings-hero tool-workspace-hero">
   <Link href="/" className="tool-back-link"><ArrowRight size={15}/> بازگشت به خانه</Link>
   <span className="settings-hero-icon"><Settings2 size={25}/></span>
   <h1>تنظیمات ظاهر اپلیکیشن</h1>
   <p>رنگ، حالت نمایش، فونت و تراکم رابط را یک‌بار تنظیم کن تا در تمام ابزارهای توسن اعمال شود.</p>
  </header>
  <section className="appearance-section">
   <div className="appearance-section-title"><span><Monitor size={19}/></span><div><h2>حالت نمایش</h2><p>می‌توانی ظاهر روشن، تاریک یا هماهنگ با دستگاه را انتخاب کنی.</p></div></div>
   <div className="appearance-options three">
    <Choice active={settings.mode==="system"} onClick={()=>update("mode","system")}><Monitor size={19}/>خودکار</Choice>
    <Choice active={settings.mode==="light"} onClick={()=>update("mode","light")}><Sun size={19}/>روشن</Choice>
    <Choice active={settings.mode==="dark"} onClick={()=>update("mode","dark")}><Moon size={19}/>تاریک</Choice>
   </div>
   <small className="appearance-hint">حالت فعال فعلی: {resolvedMode==="dark"?"تاریک":"روشن"}</small>
  </section>
  <section className="appearance-section">
   <div className="appearance-section-title"><span><Palette size={19}/></span><div><h2>رنگ اصلی برنامه</h2><p>رنگ دکمه‌ها، انتخاب‌ها و تأکیدهای رابط را تغییر بده.</p></div></div>
   <div className="accent-options">{accents.map(a=><button type="button" key={a.id} aria-label={a.label} aria-pressed={settings.accent===a.id} onClick={()=>update("accent",a.id)} className={settings.accent===a.id?"accent-swatch selected":"accent-swatch"} style={{"--swatch":a.color} as React.CSSProperties}><span/>{a.label}{settings.accent===a.id&&<Check size={15}/>}</button>)}</div>
  </section>
  <section className="appearance-section">
   <div className="appearance-section-title"><span><Type size={19}/></span><div><h2>فونت و اندازه نوشته</h2><p>۹ خانواده فونت فارسی آزاد، به‌همراه فونت‌های فعلی برنامه؛ همگی پس از ساخت داخل برنامه قرار می‌گیرند و آفلاین کار می‌کنند.</p></div></div>
   <div className="appearance-options three">
    {([{id:"vazirmatn",label:"وزیرمتن"},{id:"estedad",label:"استعداد"},{id:"sahel",label:"ساحل"},{id:"shabnam",label:"شبنم"},{id:"samim",label:"صمیم"},{id:"parastoo",label:"پرستو"},{id:"gandom",label:"گندم"},{id:"lalezar",label:"لاله‌زار"},{id:"tanha",label:"تنها"},{id:"markazi",label:"مرکزی متن"},{id:"system",label:"فونت دستگاه"}] as {id:FontChoice;label:string}[]).map(font=><Choice key={font.id} active={settings.font===font.id} onClick={()=>update("font",font.id)}><span style={{fontFamily:font.id==="system"?"inherit":font.id==="markazi"?"Markazi Text":font.id==="vazirmatn"?"Vazirmatn":font.id==="estedad"?"Estedad":font.id==="sahel"?"Sahel":font.id==="shabnam"?"Shabnam":font.id==="samim"?"Samim":font.id==="parastoo"?"Parastoo":font.id==="gandom"?"Gandom":font.id==="lalezar"?"Lalezar":"Tanha"}}>{font.label}</span></Choice>)}
   </div>
   <label className="appearance-label" htmlFor="text-scale">اندازه نوشته <strong>{settings.textScale==="90"?"کوچک":settings.textScale==="110"?"بزرگ":"معمولی"}</strong></label>
   <input id="text-scale" className="appearance-range" type="range" min="90" max="110" step="10" value={settings.textScale} onChange={e=>update("textScale",e.target.value as TextScale)}/>
   <div className="range-labels"><span>کوچک</span><span>معمولی</span><span>بزرگ</span></div>
  </section>
  <section className="appearance-section">
   <div className="appearance-section-title"><span><LayoutGrid size={19}/></span><div><h2>تراکم رابط کاربری</h2><p>فاصله و ارتفاع کنترل‌ها را متناسب با صفحه و سلیقه‌ات تنظیم کن.</p></div></div>
   <div className="appearance-options two">
    <Choice active={settings.density==="comfortable"} onClick={()=>update("density","comfortable")}>راحت و باز</Choice>
    <Choice active={settings.density==="compact"} onClick={()=>update("density","compact")}>فشرده و جمع‌وجور</Choice>
   </div>
  </section>
  <section className="appearance-section">
   <div className="appearance-section-title"><span><Accessibility size={19}/></span><div><h2>دسترس‌پذیری</h2><p>حرکت‌ها و انیمیشن‌های رابط را کاهش بده.</p></div></div>
   <label className="appearance-switch"><span><strong>کاهش حرکت و انیمیشن</strong><small>برای راحتی بیشتر یا حساسیت به حرکت</small></span><input type="checkbox" checked={settings.reducedMotion} onChange={e=>update("reducedMotion",e.target.checked)}/><i/></label>
  </section>
  <section className="appearance-preview">
   <div className="appearance-preview-head"><strong>پیش‌نمایش زنده</strong><span>تغییرات بلافاصله اعمال می‌شوند</span></div>
   <div className="appearance-preview-card"><div className="appearance-preview-top"><span className="appearance-preview-dot"/><strong>ابزارهای توسن</strong><small>نمونه رابط کاربری</small></div><h3>ظاهر دلخواهت را بساز</h3><p>این پیش‌نمایش با تنظیمات انتخابی تو هماهنگ می‌شود.</p><div className="appearance-preview-actions"><button type="button">دکمه اصلی</button><span>متن نمونه</span></div></div>
  </section>
  <div className="appearance-footer"><button type="button" onClick={reset} className="appearance-reset"><RotateCcw size={17}/>بازنشانی تنظیمات ظاهر</button><span>تنظیمات فقط روی همین دستگاه ذخیره می‌شود.</span></div>
 </main>;
}

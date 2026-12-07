"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search, ArrowUpLeft, Wifi, WifiOff, Sparkles, Calculator, Files, Image as ImageIcon, FileText, X, Clock3, CheckCircle2 } from "lucide-react";
import { toolCatalog } from "@/lib/tool-catalog";
import { ToolIcon } from "@/components/ToolIcon";

const groupIcons: Record<string, typeof Calculator> = {
  "محاسبات": Calculator,
  "فایل و محتوا": Files,
  "اسناد و فرم‌ها": FileText,
  "هوش مصنوعی": Sparkles,
  "تصویر و رسانه": ImageIcon
};

export default function ToolsDirectoryClient() {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("همه");
  const groups = useMemo(() => ["همه", ...new Set(toolCatalog.map(tool => tool.group))], []);
  const counts = useMemo(() => Object.fromEntries(groups.map(name => [
    name,
    name === "همه" ? toolCatalog.length : toolCatalog.filter(tool => tool.group === name).length
  ])), [groups]);
  const filtered = useMemo(() => toolCatalog.filter(tool => {
    const matchesGroup = group === "همه" || tool.group === group;
    const haystack = (tool.title + " " + tool.description + " " + tool.group).toLocaleLowerCase("fa");
    return matchesGroup && haystack.includes(query.trim().toLocaleLowerCase("fa"));
  }), [group, query]);
  return <main className="directory-page">
    <section className="directory-hero">
      <div className="hero-orb orb-one"/><div className="hero-orb orb-two"/>
      <div className="relative z-10">
        <span className="eyebrow"><Sparkles size={14}/> جعبه ابزار دیجیتال توسن</span>
        <h1>چه کاری از دستت برمیاد؟</h1>
        <p>ابزار مناسب را پیدا کن؛ سریع، ساده و تا جای ممکن روی دستگاه خودت.</p>
        <label className="directory-search">
          <Search size={20}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="جست‌وجوی ابزار، مثل تبدیل PDF یا محاسبه وام" aria-label="جست‌وجوی ابزارها"/>
          {query && <button type="button" onClick={()=>setQuery("")} aria-label="پاک کردن جست‌وجو"><X size={17}/></button>}
        </label>
        <div className="hero-stats"><span><WifiOff size={15}/> پردازش محلی</span><span><Wifi size={15}/> سرویس‌های آنلاین مشخص</span><span>{toolCatalog.length} ابزار</span></div>
      </div>
    </section>
    <div className="category-scroller" aria-label="دسته‌بندی ابزارها">
      {groups.map(name=>{
        const Icon=groupIcons[name] || Sparkles;
        return <button key={name} type="button" onClick={()=>setGroup(name)} aria-pressed={group===name} className={group===name?"category-chip selected":"category-chip"}>
          <Icon size={15}/><span>{name}</span><small>{counts[name]}</small>
        </button>;
      })}
    </div>
    <div className="directory-heading"><div><span className="section-kicker">کتابخانه ابزارها</span><h2>{group==="همه"?"همه ابزارها":group}</h2></div><span className="result-count">{filtered.length} مورد</span></div>
    {filtered.length ? <div className="tool-grid">{filtered.map(tool=>{
      const Icon=groupIcons[tool.group] || Sparkles;
      return <Link key={tool.id} href={tool.href} className={`tool-card tool-card-${tool.mode}${tool.status==="disabled"?" disabled":""}`} aria-label={`${tool.title}، ${tool.online?"آنلاین":"آفلاین"}${tool.status==="disabled"?"، غیرفعال":""}`}>
        <div className="tool-card-top">
          <ToolIcon toolId={tool.id} mode={tool.mode}/>
          <span className={tool.online?"tool-mode online":"tool-mode offline"}>{tool.online?<Wifi size={12}/>:<WifiOff size={12}/>} {tool.online?"آنلاین":"آفلاین"}</span>
        </div>
        <h3>{tool.title}</h3><p>{tool.description}</p>
        <div className="tool-card-bottom"><span className="tool-group-label"><Icon size={13}/>{tool.group}</span><span className="tool-open">باز کردن <ArrowUpLeft size={16}/></span></div>
        {tool.status==="disabled" && <span className="disabled-label"><Clock3 size={12}/> به‌زودی</span>}
        {tool.status==="ready" && <span className="tool-ready-mark" aria-hidden="true"><CheckCircle2 size={13}/></span>}
      </Link>;
    })}</div> : <div className="empty-search"><Search size={28}/><strong>ابزاری پیدا نشد</strong><span>عبارت دیگری جست‌وجو کن یا دسته‌بندی را تغییر بده.</span><button onClick={()=>{setQuery("");setGroup("همه")}}>نمایش همه ابزارها</button></div>}
  </main>;
}

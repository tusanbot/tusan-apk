"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, ArrowUpLeft, Wifi, WifiOff, Sparkles, Calculator, Files, Image as ImageIcon, FileText, X, Clock3, CheckCircle2, SlidersHorizontal, Pin, PinOff } from "lucide-react";
import { savePinnedToolIds } from "@/lib/pinned-tools";
import { visibleToolCatalog as toolCatalog } from "@/lib/tool-catalog";
import { ToolIcon } from "@/components/ToolIcon";

const groupIcons: Record<string, typeof Calculator> = {
  "محاسبات": Calculator,
  "فایل و محتوا": Files,
  "اسناد و فرم‌ها": FileText,
  "هوش مصنوعی": Sparkles,
  "تصویر و رسانه": ImageIcon
};

type Availability = "all" | "offline" | "online" | "ready" | "soon";

export default function ToolsDirectoryClient() {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("همه");
  const [availability, setAvailability] = useState<Availability>("all");
  const [pinnedIds,setPinnedIds]=useState<string[]>([]);
  const [pinNotice,setPinNotice]=useState("");
  useEffect(()=>{const read=()=>{try{const raw=localStorage.getItem("tusan-pinned-tools-v1");const ids=raw?JSON.parse(raw):[];setPinnedIds(Array.isArray(ids)?ids.filter((id:string)=>toolCatalog.some(t=>t.id===id&&t.status==="ready")).slice(0,4):[]);}catch{setPinnedIds([])}};read();window.addEventListener("tusan:pinned-tools-changed",read);window.addEventListener("storage",read);return()=>{window.removeEventListener("tusan:pinned-tools-changed",read);window.removeEventListener("storage",read)}},[]);
  const togglePin=(toolId:string)=>{const exists=pinnedIds.includes(toolId);if(!exists&&pinnedIds.length>=4){setPinNotice("حداکثر ۴ ابزار را می‌توانید در صفحه اصلی سنجاق کنید.");return;}const next=exists?pinnedIds.filter(id=>id!==toolId):[...pinnedIds,toolId];savePinnedToolIds(next);setPinnedIds(next);setPinNotice(exists?"ابزار از صفحه اصلی برداشته شد.":"ابزار به صفحه اصلی سنجاق شد.");};
  const searchRef=useRef<HTMLInputElement>(null);
  const groups = useMemo(() => ["همه", ...new Set(toolCatalog.map(tool => tool.group))], []);
  const counts = useMemo(() => Object.fromEntries(groups.map(name => [
    name,
    name === "همه" ? toolCatalog.length : toolCatalog.filter(tool => tool.group === name).length
  ])), [groups]);
  const allAvailabilityOptions: {id:Availability;label:string;count:number}[]=[
    {id:"all",label:"همه",count:toolCatalog.length},
    {id:"offline",label:"آفلاین",count:toolCatalog.filter(t=>!t.online).length},
    {id:"online",label:"آنلاین",count:toolCatalog.filter(t=>t.online).length},
    {id:"ready",label:"آماده استفاده",count:toolCatalog.filter(t=>t.status==="ready").length},
    {id:"soon",label:"به‌زودی",count:toolCatalog.filter(t=>t.status==="disabled").length}
  ];
  const availabilityOptions=allAvailabilityOptions.filter(option=>option.count>0);
  const filtered = useMemo(() => toolCatalog.filter(tool => {
    const matchesGroup = group === "همه" || tool.group === group;
    const haystack = (tool.title + " " + tool.description + " " + tool.group).toLocaleLowerCase("fa");
    const matchesAvailability=availability==="all"||(availability==="offline"&&!tool.online)||(availability==="online"&&tool.online)||(availability==="ready"&&tool.status==="ready")||(availability==="soon"&&tool.status==="disabled");
    return matchesGroup && matchesAvailability && haystack.includes(query.trim().toLocaleLowerCase("fa"));
  }), [group, query, availability]);
  useEffect(()=>{
    const onKeyDown=(event:KeyboardEvent)=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"){event.preventDefault();searchRef.current?.focus();}
      if(event.key==="/"&&!["INPUT","TEXTAREA"].includes((event.target as HTMLElement)?.tagName)){event.preventDefault();searchRef.current?.focus();}
      if(event.key==="Escape"&&document.activeElement===searchRef.current){setQuery("");searchRef.current?.blur();}
    };
    window.addEventListener("keydown",onKeyDown);
    return ()=>window.removeEventListener("keydown",onKeyDown);
  },[]);
  const resetFilters=()=>{setQuery("");setGroup("همه");setAvailability("all");};
  return <main className="directory-page">
    <section className="directory-hero">
      <div className="hero-orb orb-one"/><div className="hero-orb orb-two"/>
      <div className="relative z-10">
        <span className="eyebrow"><Sparkles size={14}/> جعبه ابزار دیجیتال توسن</span>
        <h1>ابزار مناسب کارت را پیدا کن</h1>
        <p>جست‌وجو کن، دسته‌بندی را انتخاب کن و ابزارها را بر اساس اتصال اینترنت فیلتر کن.</p>
        <label className="directory-search">
          <Search size={20}/><input ref={searchRef} value={query} onChange={e=>setQuery(e.target.value)} placeholder="جست‌وجوی ابزار، مثل تبدیل PDF یا محاسبه وام" aria-label="جست‌وجوی ابزارها"/>
          {query ? <button type="button" onClick={()=>setQuery("")} aria-label="پاک کردن جست‌وجو"><X size={17}/></button> : <kbd>Ctrl K</kbd>}
        </label>
        <div className="hero-stats"><span><WifiOff size={15}/> پردازش محلی</span><span><Wifi size={15}/> سرویس‌های آنلاین مشخص</span><span><CheckCircle2 size={15}/> {toolCatalog.filter(t=>t.status==="ready").length} ابزار آماده</span></div>
      </div>
    </section>
    <section className="directory-controls" aria-label="فیلتر ابزارها">
      <div className="directory-control-heading"><span><SlidersHorizontal size={16}/> دسته‌بندی‌ها</span><button type="button" onClick={resetFilters}>پاک‌کردن فیلترها <X size={14}/></button></div>
      <div className="category-scroller" aria-label="دسته‌بندی ابزارها">
        {groups.map(name=>{
          const Icon=groupIcons[name] || Sparkles;
          return <button key={name} type="button" onClick={()=>setGroup(name)} aria-pressed={group===name} className={group===name?"category-chip selected":"category-chip"}>
            <Icon size={15}/><span>{name}</span><small>{counts[name]}</small>
          </button>;
        })}
      </div>
      <div className="availability-scroller" aria-label="وضعیت ابزارها">
        {availabilityOptions.map(option=><button key={option.id} type="button" className={availability===option.id?"availability-chip selected":"availability-chip"} aria-pressed={availability===option.id} onClick={()=>setAvailability(option.id)}>{option.label}<small>{option.count}</small></button>)}
      </div>
    </section>
    <div className="directory-heading"><div><span className="section-kicker">کتابخانه ابزارها</span><h2>{group==="همه"?"همه ابزارها":group}</h2></div><span className="result-count">{filtered.length} از {toolCatalog.length} ابزار</span></div>{pinNotice&&<p role="status" className="mb-3 rounded-xl bg-[var(--surface-muted)] p-3 text-xs">{pinNotice}</p>}
    {filtered.length ? (group==="همه" ? (
      <div className="tool-group-list">
        {groups.filter(name=>name!=="همه").map(name=>{
          const items=filtered.filter(tool=>tool.group===name);
          if(!items.length) return null;
          const GroupIcon=groupIcons[name] || Sparkles;
          return <section className="tool-group-section" key={name}>
            <div className="tool-group-heading">
              <div className="tool-group-title"><span className="tool-group-icon"><GroupIcon size={18}/></span><div><h3>{name}</h3><span>ابزارهای این دسته</span></div></div>
              <span className="tool-group-count">{items.length} ابزار</span>
            </div>
            <div className="tool-grid">{items.map(tool=>{
              const Icon=groupIcons[tool.group] || Sparkles;
              const family=tool.group==="محاسبات"?"calculation":tool.group==="اسناد و فرم‌ها"?"documents":tool.group==="هوش مصنوعی"?"ai":(tool.mode==="image"||tool.id==="video-manager")?"media":"files";
              const familyLabel=family==="calculation"?"محاسبات":family==="documents"?"اسناد و فرم‌ها":family==="ai"?"هوش مصنوعی":family==="media"?"تصویر و رسانه":"فایل و محتوا";
              return <div key={tool.id} className="relative"><Link href={tool.href} data-family={family} className={`tool-card tool-family-${family} tool-card-${tool.mode}${tool.status==="disabled"?" disabled":""}`} aria-label={`${tool.title}، ${tool.online?"آنلاین":"آفلاین"}${tool.status==="disabled"?"، به‌زودی":""}`}>
                <div className="tool-card-top">
                  <div className="tool-card-identity"><ToolIcon toolId={tool.id} mode={tool.mode}/><span className="tool-family-label"><Icon size={12}/>{familyLabel}</span></div>
                  
                </div>
                <h3>{tool.title}</h3><p>{tool.description}</p>
                <div className="tool-card-bottom"><span className={tool.online?"tool-mode online":"tool-mode offline"}>{tool.online?<Wifi size={12}/>:<WifiOff size={12}/>} {tool.online?"آنلاین":"آفلاین"}</span><span className="tool-open">{tool.status==="disabled"?"جزئیات":"باز کردن"} <ArrowUpLeft size={16}/></span></div>
                {tool.status==="disabled" && <span className="disabled-label"><Clock3 size={12}/> به‌زودی</span>}
              </Link><button type="button" onClick={()=>togglePin(tool.id)} aria-label={pinnedIds.includes(tool.id)?"برداشتن سنجاق "+tool.title:"سنجاق کردن "+tool.title} title={pinnedIds.includes(tool.id)?"برداشتن از صفحه اصلی":"سنجاق در صفحه اصلی"} className="absolute left-3 top-3 z-10 grid size-9 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 text-[var(--primary)] shadow-sm">{pinnedIds.includes(tool.id)?<PinOff size={16}/>:<Pin size={16}/>}</button></div>;
            })}</div>
          </section>;
        })}
      </div>
    ) : <div className="tool-grid">{filtered.map(tool=>{
      const Icon=groupIcons[tool.group] || Sparkles;
      const family=tool.group==="محاسبات"?"calculation":tool.group==="اسناد و فرم‌ها"?"documents":tool.group==="هوش مصنوعی"?"ai":(tool.mode==="image"||tool.id==="video-manager")?"media":"files";
      const familyLabel=family==="calculation"?"محاسبات":family==="documents"?"اسناد و فرم‌ها":family==="ai"?"هوش مصنوعی":family==="media"?"تصویر و رسانه":"فایل و محتوا";
      return <div key={tool.id} className="relative"><Link href={tool.href} data-family={family} className={`tool-card tool-family-${family} tool-card-${tool.mode}${tool.status==="disabled"?" disabled":""}`} aria-label={`${tool.title}، ${tool.online?"آنلاین":"آفلاین"}${tool.status==="disabled"?"، به‌زودی":""}`}>
        <div className="tool-card-top"><div className="tool-card-identity"><ToolIcon toolId={tool.id} mode={tool.mode}/><span className="tool-family-label"><Icon size={12}/>{familyLabel}</span></div></div>
        <h3>{tool.title}</h3><p>{tool.description}</p>
        <div className="tool-card-bottom"><span className={tool.online?"tool-mode online":"tool-mode offline"}>{tool.online?<Wifi size={12}/>:<WifiOff size={12}/>} {tool.online?"آنلاین":"آفلاین"}</span><span className="tool-open">{tool.status==="disabled"?"جزئیات":"باز کردن"} <ArrowUpLeft size={16}/></span></div>
        {tool.status==="disabled" && <span className="disabled-label"><Clock3 size={12}/> به‌زودی</span>}
      </Link><button type="button" onClick={()=>togglePin(tool.id)} aria-label={pinnedIds.includes(tool.id)?"برداشتن سنجاق "+tool.title:"سنجاق کردن "+tool.title} title={pinnedIds.includes(tool.id)?"برداشتن از صفحه اصلی":"سنجاق در صفحه اصلی"} className="absolute left-3 top-3 z-10 grid size-9 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 text-[var(--primary)] shadow-sm">{pinnedIds.includes(tool.id)?<PinOff size={16}/>:<Pin size={16}/>}</button></div>;
    })}</div>) : <div className="empty-search"><Search size={28}/><strong>ابزاری با این فیلترها پیدا نشد</strong><span>عبارت جست‌وجو یا وضعیت انتخاب‌شده را تغییر بده.</span><button onClick={resetFilters}>نمایش همه ابزارها</button></div>}
  </main>;
}

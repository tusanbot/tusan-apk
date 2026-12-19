"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {ArrowUpLeft,Pin,PinOff} from "lucide-react";
import {visibleToolCatalog} from "@/lib/tool-catalog";
import {readPinnedToolIds,savePinnedToolIds} from "@/lib/pinned-tools";
import {ToolIcon} from "@/components/ToolIcon";
export default function PinnedTools(){
 const [ids,setIds]=useState<string[]>([]);
 useEffect(()=>{const sync=()=>setIds(readPinnedToolIds().filter(id=>visibleToolCatalog.some(tool=>tool.id===id)));sync();window.addEventListener("tusan:pinned-tools-changed",sync);window.addEventListener("storage",sync);return()=>{window.removeEventListener("tusan:pinned-tools-changed",sync);window.removeEventListener("storage",sync)}},[]);
 const tools=ids.map(id=>visibleToolCatalog.find(tool=>tool.id===id)).filter((tool):tool is (typeof visibleToolCatalog)[number]=>Boolean(tool));
 const remove=(id:string)=>setIds(savePinnedToolIds(ids.filter(item=>item!==id)));
 return <section className="featured-section"><div className="section-heading"><div><span className="section-kicker"><Pin size={13}/> دسترسی شخصی</span><h2>ابزارهای سنجاق‌شده</h2></div><Link href="/tools" className="text-link">افزودن ابزار <ArrowUpLeft size={17}/></Link></div>{tools.length?<div className="featured-grid">{tools.map(tool=><div key={tool.id} className="relative"><Link href={tool.href} className="featured-card"><ToolIcon toolId={tool.id} mode={tool.mode} size={20} className="featured-icon"/><span className="featured-copy"><strong>{tool.title}</strong><small>{tool.description}</small></span><ArrowUpLeft size={18}/></Link><button type="button" onClick={()=>remove(tool.id)} aria-label={"برداشتن سنجاق "+tool.title} title="برداشتن از صفحه اصلی" className="absolute left-2 top-2 grid size-8 place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--primary)]"><PinOff size={15}/></button></div>)}</div>:<p className="rounded-2xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--text-muted)]">هنوز ابزاری سنجاق نشده است. از فهرست ابزارها، حداکثر چهار ابزار پرکاربردتان را سنجاق کنید.</p>}</section>;
}

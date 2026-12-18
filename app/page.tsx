import Link from "next/link";
import { ArrowLeft, ArrowUpLeft, Calculator, Files, Image as ImageIcon, Sparkles, WifiOff, Zap, ShieldCheck } from "lucide-react";
import { visibleToolCatalog as toolCatalog } from "@/lib/tool-catalog";
import { ToolIcon } from "@/components/ToolIcon";
import PinnedTools from "@/components/PinnedTools";

const categories = [
  { title:"محاسبات روزمره", description:"محاسبه‌های سریع، دقیق و بدون نیاز به اینترنت", icon:Calculator, href:"/tools", tone:"mint", count:toolCatalog.filter(t=>t.group==="محاسبات").length },
  { title:"فایل و اسناد", description:"مدیریت PDF، تصویر، متن و اسناد", icon:Files, href:"/tools", tone:"blue", count:toolCatalog.filter(t=>t.group==="فایل و محتوا"||t.group==="اسناد و فرم‌ها").length },
  { title:"تصویر و رسانه", description:"پردازش تصویر و ویدیو روی دستگاه", icon:ImageIcon, href:"/tools", tone:"violet", count:toolCatalog.filter(t=>["image-manager","video-manager","ai-image-studio","ai-video-studio","ai-music-studio"].includes(t.id)).length },
  { title:"هوش مصنوعی", description:"دستیارهای نوشتاری و ابزارهای صوتی", icon:Sparkles, href:"/tools", tone:"amber", count:toolCatalog.filter(t=>t.group==="هوش مصنوعی").length }
];
const featuredIds = ["percentage-calculator","loan-calculator","qr-code-generator","image-manager","speech-to-text","text-to-speech-ai"];
export default function HomePage() {
  const featured = featuredIds.map(id=>toolCatalog.find(tool=>tool.id===id)).filter(Boolean);
  const readyCount=toolCatalog.filter(tool=>tool.status==="ready").length;
  const offlineCount=toolCatalog.filter(tool=>!tool.online&&tool.status==="ready").length;
  const onlineCount=toolCatalog.filter(tool=>tool.online&&tool.status==="ready").length;
  return <main className="home-page">
    <section className="home-hero">
      <div className="hero-glow glow-a"/><div className="hero-glow glow-b"/>
      <div className="home-hero-content">
        <span className="eyebrow"><span className="pulse-dot"/> ابزارهای توسن · همراه هر روز</span>
        <h1>کارهایت را<br/><span>هوشمندتر</span> انجام بده.</h1>
        <p>یک جعبه‌ابزار کامل برای محاسبه، ساخت و ویرایش فایل و کارهای روزمره؛ با تمرکز بر سرعت، حریم خصوصی و پردازش روی دستگاه.</p>
        <div className="hero-actions"><Link href="/tools" className="primary-action">کشف همه ابزارها <ArrowLeft size={18}/></Link><Link href="/tools/ai-profile" className="secondary-action">پروفایل هوشمند <Sparkles size={16}/></Link></div>
        <div className="trust-row"><span><WifiOff size={15}/> ابزارهای آفلاین</span><span><ShieldCheck size={15}/> پردازش محلی</span><span><Zap size={15}/> دسترسی سریع</span></div>
      </div>
      <div className="hero-art" aria-hidden="true"><div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="art-center"><Sparkles size={48}/></div><div className="float-tile tile-calc"><Calculator size={23}/></div><div className="float-tile tile-file"><Files size={23}/></div><div className="float-tile tile-image"><ImageIcon size={23}/></div></div>
    </section>
    <section className="home-overview" aria-label="آمار ابزارها">
      <div><strong>{toolCatalog.length}</strong><span>ابزار در کتابخانه</span></div>
      <div><strong>{readyCount}</strong><span>ابزار آماده استفاده</span></div>
      <div><strong>{offlineCount}</strong><span>ابزار آفلاین</span></div>
      <div><strong>{onlineCount}</strong><span>ابزار آنلاین</span></div>
    </section>
    <PinnedTools />
    <section className="category-section"><div className="section-heading"><div><span className="section-kicker">از کجا شروع کنیم؟</span><h2>برای هر کاری، یک ابزار</h2></div><Link href="/tools" className="text-link">همه دسته‌ها <ArrowUpLeft size={17}/></Link></div>
      <div className="category-grid">{categories.map(({title,description,icon:Icon,href,tone,count})=><Link key={title} href={href} className={"category-card "+tone}><span className="category-icon"><Icon size={23}/></span><strong>{title}</strong><p>{description}</p><span className="category-count">{count} ابزار</span><ArrowUpLeft className="category-arrow" size={18}/></Link>)}</div>
    </section>
    <section className="featured-section"><div className="section-heading"><div><span className="section-kicker">دسترسی سریع</span><h2>ابزارهای پرکاربرد</h2></div><Link href="/tools" className="text-link">مشاهده همه <ArrowLeft size={17}/></Link></div>
      <div className="featured-grid">{featured.map(tool=>tool&&<Link key={tool.id} href={tool.href} className="featured-card"><ToolIcon toolId={tool.id} mode={tool.mode} size={20} className="featured-icon"/><span className="featured-copy"><strong>{tool.title}</strong><small>{tool.description}</small></span><ArrowUpLeft size={18}/></Link>)}</div>
    </section>
    <section className="privacy-banner"><span className="privacy-icon"><ShieldCheck size={24}/></span><div><strong>حریم خصوصی، از ابتدا در طراحی</strong><p>ابزارهای آفلاین فایل‌ها و اطلاعاتت را روی همان دستگاه پردازش می‌کنند. ابزارهای آنلاین نیز با برچسب مشخص نمایش داده می‌شوند.</p></div><Link href="/tools"><ArrowLeft size={20}/></Link></section>
  </main>;
}

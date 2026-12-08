"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Grid2X2, UserRound, Sparkles, Moon, Sun, Settings, Crown, History } from "lucide-react";
import { useAppearance } from "@/components/AppearanceProvider";

const items = [
  { href: "/", label: "خانه", icon: Home, exact: true },
  { href: "/tools", label: "همه ابزارها", icon: Grid2X2 },
  { href: "/subscription", label: "توسن پلاس", icon: Crown },
  { href: "/settings", label: "تنظیمات", icon: Settings },
  { href: "/tools/ai-profile", label: "پروفایل", icon: UserRound }
];

function ShellContent({children}:{children:React.ReactNode}) {
  const pathname = usePathname();
  const {resolvedMode,update} = useAppearance();
  const dark = resolvedMode === "dark";
  function toggleTheme() { update("mode", dark ? "light" : "dark"); }
  return <div className="app-shell">
    <div className="app-topbar">
      <Link href="/" className="brand-lockup" aria-label="صفحه اصلی ابزارهای توسن">
        <span className="brand-mark"><Sparkles size={19} strokeWidth={2.5}/></span>
        <span><strong>توسن</strong><small>مجموعه ابزارهای هوشمند</small></span>
      </Link>
      <div className="topbar-actions">\n        <Link href="/subscription" className="topbar-plus"><Crown size={16}/><span>توسن پلاس</span></Link>
        <Link href="/history" className="topbar-history" aria-label="سوابق ابزارها" title="سوابق ابزارها"><History size={17}/><span>سوابق</span></Link>
        <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={dark ? "فعال‌کردن حالت روشن" : "فعال‌کردن حالت تاریک"} title={dark ? "حالت روشن" : "حالت تاریک"}>{dark ? <Sun size={17}/> : <Moon size={17}/>}</button>
        <Link href="/settings" className="topbar-profile" aria-label="تنظیمات ظاهر"><Settings size={16}/><span>تنظیمات</span></Link>
        <Link href="/tools/ai-profile" className="topbar-profile"><UserRound size={17}/><span>حساب کاربری</span></Link>
      </div>
    </div>
    <div className="app-content">{children}</div>
    <nav className="bottom-nav" aria-label="ناوبری اصلی">
      {items.map(({href,label,icon:Icon,exact}) => {
        const active = exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
        return <Link key={href} href={href} className={active ? "bottom-nav-item active" : "bottom-nav-item"} aria-current={active ? "page" : undefined}>
          <Icon size={20} strokeWidth={active ? 2.5 : 2}/><span>{label}</span>
        </Link>;
      })}
    </nav>
  </div>;
}
export default function AppShell({ children }: { children: React.ReactNode }) {
  return <ShellContent>{children}</ShellContent>;
}

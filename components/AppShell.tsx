"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Home, Grid2X2, UserRound, Sparkles, Moon, Sun } from "lucide-react";

const items = [
  { href: "/", label: "خانه", icon: Home, exact: true },
  { href: "/tools", label: "همه ابزارها", icon: Grid2X2 },
  { href: "/tools/ai-profile", label: "پروفایل", icon: UserRound }
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem("tusan-theme");
    const enabled = saved === "dark";
    setDark(enabled);
    document.documentElement.dataset.theme = enabled ? "dark" : "light";
  }, []);
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    window.localStorage.setItem("tusan-theme", next ? "dark" : "light");
  }
  return (
    <div className="app-shell">
      <div className="app-topbar">
        <Link href="/" className="brand-lockup" aria-label="صفحه اصلی ابزارهای توسن">
          <span className="brand-mark"><Sparkles size={19} strokeWidth={2.5}/></span>
          <span><strong>توسن</strong><small>مجموعه ابزارهای هوشمند</small></span>
        </Link>
        <div className="topbar-actions">
          <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={dark ? "فعال‌کردن حالت روشن" : "فعال‌کردن حالت تاریک"} title={dark ? "حالت روشن" : "حالت تاریک"}>{dark ? <Sun size={17}/> : <Moon size={17}/>}</button>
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
    </div>
  );
}

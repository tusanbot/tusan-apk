"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Home, Grid2X2, UserRound, Sparkles, Moon, Sun, Settings, Crown, History, Headset } from "lucide-react";
import { useAppearance } from "@/components/AppearanceProvider";
import { getToolByPath } from "@/lib/tool-catalog";
import { getAppSupabase } from "@/lib/supabase/client";
import ToolHistoryPanel from "@/components/ToolHistoryPanel";
import BackgroundOperationsPanel from "@/components/BackgroundOperationsPanel";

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
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const activeTool = getToolByPath(normalizedPath);
  const isEditorTool = !!activeTool && (["image-manager","video-manager","student-council-poster","weekly-study-plan"].includes(activeTool.id) || activeTool.href.endsWith("/highlight-pdf"));
  const [fileToast, setFileToast] = useState<{message:string;location:string;fileName?:string} | null>(null);
  // Initialize the single Supabase client at the application shell, not only
  // when the account page is opened. This restores the persisted session and
  // binds Capacitor foreground/background refresh handling on every app launch.
  useEffect(() => {
    const supabase = getAppSupabase();
    if (!supabase) return;
    let active = true;
    const refreshBazaarSubscription = async () => {
      try {
        await supabase.functions.invoke("bazaar-payment", {
          body: { action: "refresh_my_subscription" },
        });
      } catch {
        // The app remains usable if Bazaar or the network is temporarily unavailable.
      }
    };
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        // A transient startup/network error must not sign the user out.
        return;
      }
      if (data.session) void refreshBazaarSubscription();
    }).catch(() => {
      // Preserve the locally persisted session while the device is offline.
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && session && event === "SIGNED_IN") {
        void Promise.resolve().then(refreshBazaarSubscription);
      }
    });
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const onSaved = (event: Event) => {
      const detail = (event as CustomEvent<{message?:string;location?:string;fileName?:string}>).detail;
      if (detail?.message) setFileToast({ message: detail.message, location: detail.location ?? "سوابق ابزارها", fileName: detail.fileName });
    };
    window.addEventListener("tusan:file-saved", onSaved);
    return () => window.removeEventListener("tusan:file-saved", onSaved);
  }, []);
  function toggleTheme() { update("mode", dark ? "light" : "dark"); }
  return <div className={activeTool ? "app-shell app-shell-tool" + (isEditorTool ? " app-shell-tool-editor" : "") : "app-shell"}>
    <div className="app-topbar">
      <Link href="/" className="brand-lockup" aria-label="صفحه اصلی ابزارهای توسن">
        <span className="brand-mark"><Sparkles size={19} strokeWidth={2.5}/></span>
        <span><strong>توسن</strong><small>مجموعه ابزارهای هوشمند</small></span>
      </Link>
      <div className="topbar-actions">
        <Link href="/subscription" className="topbar-plus"><Crown size={16}/><span>توسن پلاس</span></Link>
        <Link href="/history" className="topbar-history" aria-label="سوابق ابزارها" title="سوابق ابزارها"><History size={17}/><span>سوابق</span></Link>
        <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={dark ? "فعال‌کردن حالت روشن" : "فعال‌کردن حالت تاریک"} title={dark ? "حالت روشن" : "حالت تاریک"}>{dark ? <Sun size={17}/> : <Moon size={17}/>}</button>
        <Link href="/support" className="topbar-profile" aria-label="گزارش مشکل و پشتیبانی"><Headset size={16}/><span>پشتیبانی</span></Link>
        <Link href="/tools/ai-profile" className="topbar-profile"><UserRound size={17}/><span>حساب کاربری</span></Link>
      </div>
    </div>
    <div className="app-content">{children}<BackgroundOperationsPanel/>{activeTool && activeTool.id !== "ai-profile" && <ToolHistoryPanel toolId={activeTool.id} toolTitle={activeTool.title}/>}</div>
    {fileToast && <div role="status" className="file-saved-toast"><div><strong>{fileToast.message}</strong><small>{fileToast.fileName ? fileToast.fileName + " · " : ""}{fileToast.location}</small></div><button type="button" onClick={()=>setFileToast(null)} aria-label="بستن پیام">×</button></div>}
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

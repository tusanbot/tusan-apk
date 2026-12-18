"use client";

import Link from "next/link";
import Image from "next/image";
import tosanLogo from "../assets/brand/tosan-logo.webp";
import { usePathname, useRouter } from "next/navigation";
import { App } from "@capacitor/app";
import { useEffect, useState } from "react";
import { Home, Grid2X2, UserRound, Moon, Sun, Settings, Crown, History, Headset, Megaphone, Menu, X } from "lucide-react";
import { useAppearance } from "@/components/AppearanceProvider";
import { getToolByPath } from "@/lib/tool-catalog";
import { getAppSupabase } from "@/lib/supabase/client";
import ToolHistoryPanel from "@/components/ToolHistoryPanel";
import BackgroundOperationsPanel from "@/components/BackgroundOperationsPanel";
import { isNativeAndroid } from "@/lib/billing/bazaar";
import AppNotifications from "@/components/AppNotifications";

const items = [
  { href: "/", label: "خانه", icon: Home, exact: true },
  { href: "/tools", label: "همه ابزارها", icon: Grid2X2 },
  { href: "/subscription", label: "توسن پلاس", icon: Crown },
  { href: "/settings", label: "تنظیمات", icon: Settings },
  { href: "/tools/ai-profile", label: "پروفایل", icon: UserRound }
];

function ShellContent({children}:{children:React.ReactNode}) {
  const pathname = usePathname();
  const router = useRouter();
  const {resolvedMode,update} = useAppearance();
  const dark = resolvedMode === "dark";
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const activeTool = getToolByPath(normalizedPath);
  const isEditorTool = !!activeTool && (["image-manager","video-manager","student-council-poster","weekly-study-plan"].includes(activeTool.id) || activeTool.href.endsWith("/highlight-pdf"));
  const [isAdmin, setIsAdmin] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [fileToast, setFileToast] = useState<{message:string;location:string;fileName?:string} | null>(null);
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => {
    if (!activeTool) return;
    const message = "با خروج از این ابزار ممکن است اطلاعات واردشده از دست برود. آیا مطمئن هستید؟";
    const onDocumentClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin === window.location.origin && destination.pathname === "/tools" && !window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("click", onDocumentClick, true);
    let backListener: { remove: () => Promise<void> } | null = null;
    void App.addListener("backButton", () => {
      if (window.confirm(message)) router.push("/tools");
    }).then(listener => { backListener = listener; });
    return () => {
      document.removeEventListener("click", onDocumentClick, true);
      void backListener?.remove();
    };
  }, [activeTool?.id, pathname, router]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);
  // Refresh Bazaar entitlements on launch, sign-in and Android foreground.
  // A 30-minute safety interval also covers long-lived foreground sessions.
  useEffect(() => {
    const supabase = getAppSupabase();
    if (!supabase) return;
    let active = true;
    let inFlight = false;
    let lastRefreshAt = 0;
    const nativeAndroid = isNativeAndroid();
    const refreshBazaarSubscription = async (force = false) => {
      if (!active || inFlight || (!nativeAndroid && !force)) return;
      // Avoid duplicate API calls from focus + visibility + pageshow events.
      if (!force && Date.now() - lastRefreshAt < 10 * 60 * 1000) return;
      inFlight = true;
      lastRefreshAt = Date.now();
      try {
        await supabase.functions.invoke("bazaar-payment", {
          body: { action: "refresh_my_subscription" },
        });
      } catch {
        // The app remains usable if Bazaar or the network is temporarily unavailable.
      } finally {
        inFlight = false;
      }
    };
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active || error) return;
      if (data.session) void refreshBazaarSubscription(true);
    }).catch(() => {
      // Preserve the locally persisted session while the device is offline.
    });
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && session && event === "SIGNED_IN") {
        void Promise.resolve().then(() => refreshBazaarSubscription(true));
      }
    });
    const onForeground = () => {
      if (document.visibilityState === "visible") void refreshBazaarSubscription();
    };
    document.addEventListener("visibilitychange", onForeground);
    window.addEventListener("focus", onForeground);
    window.addEventListener("pageshow", onForeground);
    const interval = nativeAndroid
      ? window.setInterval(() => void refreshBazaarSubscription(), 30 * 60 * 1000)
      : null;
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onForeground);
      window.removeEventListener("focus", onForeground);
      window.removeEventListener("pageshow", onForeground);
      if (interval !== null) window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const supabase = getAppSupabase(); if (!supabase) return;
    let active = true;
    const sync = (user: { app_metadata?: Record<string, unknown> } | null) => setIsAdmin(active && user?.app_metadata?.role === "admin");
    void supabase.auth.getUser().then(({ data }) => { if (active) sync(data.user); });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => sync(session?.user ?? null));
    return () => { active = false; data.subscription.unsubscribe(); };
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
        <span className="brand-mark bg-[#117C76] p-1"><Image src={tosanLogo} alt="نشان ابزارهای توسن" width={38} height={38} priority unoptimized sizes="38px" className="h-full w-full rounded-[10px] object-contain"/></span>
        <span><strong>توسن</strong><small>ابزارهای کاربردی و هوش مصنوعی</small></span>
      </Link>
      <div className="topbar-actions">
        <AppNotifications/>
        <div className="relative">
          <button type="button" className="topbar-menu-toggle flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]" aria-label={menuOpen ? "بستن منوی اصلی" : "بازکردن منوی اصلی"} aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen(value => !value)}>
            {menuOpen ? <X size={20}/> : <Menu size={20}/>}
          </button>
          {menuOpen && <>
            <button type="button" aria-label="بستن منو" className="fixed inset-0 z-[80] cursor-default" onClick={() => setMenuOpen(false)}/>
            <nav className="absolute left-0 top-full z-[90] mt-2 w-64 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)] shadow-2xl" aria-label="منوی اصلی" role="menu">
              <Link role="menuitem" href="/" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Home size={17}/>خانه</Link>
              <Link role="menuitem" href="/tools" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Grid2X2 size={17}/>همه ابزارها</Link>
              <Link role="menuitem" href="/subscription" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Crown size={17}/>توسن پلاس</Link>
              <Link role="menuitem" href="/history" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><History size={17}/>سوابق ابزارها</Link>
              <Link role="menuitem" href="/settings" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Settings size={17}/>تنظیمات</Link>
              <Link role="menuitem" href="/support" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Headset size={17}/>پشتیبانی</Link>
              <Link role="menuitem" href="/tools/ai-profile" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><UserRound size={17}/>حساب کاربری</Link>
              {isAdmin && <Link role="menuitem" href="/admin/messages" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Megaphone size={17}/>مدیریت پیام‌ها</Link>}
              <div className="my-1 border-t border-[var(--border)]"/>
              <button role="menuitem" type="button" onClick={() => { toggleTheme(); setMenuOpen(false); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-right text-sm font-bold hover:bg-[var(--surface-muted)]">{dark ? <Sun size={17}/> : <Moon size={17}/>} {dark ? "حالت روشن" : "حالت تاریک"}</button>
            </nav>
          </>}
        </div>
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

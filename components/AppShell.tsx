"use client";

import Link from "next/link";
import Image from "next/image";
import tosanLogo from "../assets/brand/tosan-logo.webp";
import { usePathname, useRouter } from "next/navigation";
import { App } from "@capacitor/app";
import { registerPlugin } from "@capacitor/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { Home, Grid2X2, UserRound, Moon, Sun, Settings, Crown, History, Headset, Megaphone, Menu, X, RefreshCw } from "lucide-react";
import { useAppearance } from "@/components/AppearanceProvider";
import { getToolByPath } from "@/lib/tool-catalog";
import { getAppSupabase } from "@/lib/supabase/client";
import ToolHistoryPanel from "@/components/ToolHistoryPanel";
import BackgroundOperationsPanel from "@/components/BackgroundOperationsPanel";
import { isNativeAndroid } from "@/lib/billing/bazaar";
import AppNotifications from "@/components/AppNotifications";

interface NativeBazaarUpdaterPlugin {
  getNewVersionState(): Promise<{ state: string; error?: string }>;
  getAutoUpdateState(): Promise<{ state: string; error?: string }>;
  updateApplication(): Promise<void>;
  enableAutoUpdate(): Promise<void>;
  installDownloadedUpdate(): Promise<{ opened: boolean; message?: string }>;
}
const BazaarUpdaterBridge = registerPlugin<NativeBazaarUpdaterPlugin>("TosanBazaarUpdater");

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
  const [bazaarUpdateStatus, setBazaarUpdateStatus] = useState<{ version: string; automatic: string; error: string }>({ version: "UNKNOWN", automatic: "NOT_SUPPORTED", error: "" });
  const [checkingBazaarUpdate, setCheckingBazaarUpdate] = useState(false);
  const [bazaarUpdateBusy, setBazaarUpdateBusy] = useState(false);
  const [bazaarUpdatePanelOpen, setBazaarUpdatePanelOpen] = useState(false);
  const bazaarUpdateInFlight = useRef(false);
  const bazaarUpdateLastChecked = useRef(0);
  const hasBazaarUpdate = bazaarUpdateStatus.version === "NEW_VERSION_AVAILABLE" || bazaarUpdateStatus.version === "NEW_VERSION_DOWNLOADED";
  const refreshBazaarUpdateStatus = useCallback(async (force = false) => {
    if (!isNativeAndroid() || bazaarUpdateInFlight.current) return;
    if (!force && Date.now() - bazaarUpdateLastChecked.current < 90_000) return;
    bazaarUpdateInFlight.current = true;
    bazaarUpdateLastChecked.current = Date.now();
    setCheckingBazaarUpdate(true);
    try {
      const [version, automatic] = await Promise.all([
        BazaarUpdaterBridge.getNewVersionState(),
        BazaarUpdaterBridge.getAutoUpdateState(),
      ]);
      setBazaarUpdateStatus({
        version: version.state || "UNKNOWN",
        automatic: automatic.state || "NOT_SUPPORTED",
        error: [version.error, automatic.error].filter(Boolean).join(" · "),
      });
    } catch (error) {
      setBazaarUpdateStatus({
        version: "UNKNOWN",
        automatic: "NOT_SUPPORTED",
        error: error instanceof Error ? error.message : "بررسی وضعیت بازار انجام نشد.",
      });
    } finally {
      bazaarUpdateInFlight.current = false;
      setCheckingBazaarUpdate(false);
    }
  }, []);
  const openBazaarUpdate = useCallback(async () => {
    setBazaarUpdateBusy(true);
    try {
      await BazaarUpdaterBridge.updateApplication();
    } catch (error) {
      setBazaarUpdateStatus(current => ({ ...current, error: error instanceof Error ? error.message : "باز کردن کافه‌بازار ناموفق بود." }));
    } finally {
      setBazaarUpdateBusy(false);
    }
  }, []);
  const installDownloadedBazaarUpdate = useCallback(async () => {
    setBazaarUpdateBusy(true);
    try {
      await BazaarUpdaterBridge.installDownloadedUpdate();
    } catch {
      await openBazaarUpdate();
    } finally {
      setBazaarUpdateBusy(false);
      void refreshBazaarUpdateStatus(true);
    }
  }, [openBazaarUpdate, refreshBazaarUpdateStatus]);
  const enableBazaarAutoUpdate = useCallback(async () => {
    setBazaarUpdateBusy(true);
    try {
      await BazaarUpdaterBridge.enableAutoUpdate();
    } catch (error) {
      setBazaarUpdateStatus(current => ({ ...current, error: error instanceof Error ? error.message : "باز کردن تنظیمات به‌روزرسانی خودکار ناموفق بود." }));
    } finally {
      setBazaarUpdateBusy(false);
      void refreshBazaarUpdateStatus(true);
    }
  }, [refreshBazaarUpdateStatus]);
  useEffect(() => {
    if (!isNativeAndroid()) return;
    void refreshBazaarUpdateStatus(true);
    let listener: { remove: () => Promise<void> } | null = null;
    let disposed = false;
    void App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) void refreshBazaarUpdateStatus(true);
    }).then(value => {
      if (disposed) void value.remove();
      else listener = value;
    });
    return () => { disposed = true; void listener?.remove(); };
  }, [refreshBazaarUpdateStatus]);
  useEffect(() => {
    if (menuOpen) void refreshBazaarUpdateStatus(false);
  }, [menuOpen, refreshBazaarUpdateStatus]);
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
          <button type="button" className="topbar-menu-toggle relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]" aria-label={menuOpen ? "بستن منوی اصلی" : "بازکردن منوی اصلی"} aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen(value => !value)}>
            {menuOpen ? <X size={20}/> : <Menu size={20}/>}
            {hasBazaarUpdate && <span aria-label="نسخه جدید موجود است" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--surface)]"/>}
          </button>
          {menuOpen && <>
            <button type="button" aria-label="بستن منو" className="fixed inset-0 z-[80] cursor-default" onClick={() => setMenuOpen(false)}/>
            <nav className="absolute left-0 top-full z-[90] mt-2 w-64 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)] shadow-2xl" aria-label="منوی اصلی" role="menu">
              <Link role="menuitem" href="/" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Home size={17}/>خانه</Link>
              <Link role="menuitem" href="/tools" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Grid2X2 size={17}/>همه ابزارها</Link>
              <Link role="menuitem" href="/subscription" onClick={() => setMenuOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-bold hover:bg-[var(--surface-muted)]"><Crown size={17}/>توسن پلاس</Link>
              {isNativeAndroid() && <div className="my-1 rounded-xl border border-[var(--border)] p-1">
                <button role="menuitem" type="button" aria-expanded={bazaarUpdatePanelOpen} onClick={() => { setBazaarUpdatePanelOpen(value => !value); void refreshBazaarUpdateStatus(true); }} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-right text-sm font-bold hover:bg-[var(--surface-muted)]">
                  <RefreshCw size={17}/>
                  <span className="flex-1">به‌روزرسانی</span>
                  {hasBazaarUpdate && <span aria-label="نسخه جدید" className="h-2.5 w-2.5 rounded-full bg-emerald-500"/>}
                </button>
                {bazaarUpdatePanelOpen && <div className="space-y-2 px-2 pb-2 pt-1 text-xs leading-6">
                  <p>وضعیت نسخه: <strong>{bazaarUpdateStatus.version === "NO_NEW_VERSION" ? "برنامه به‌روز است" : bazaarUpdateStatus.version === "NEW_VERSION_AVAILABLE" ? "نسخه جدید موجود است" : bazaarUpdateStatus.version === "NEW_VERSION_DOWNLOADED" ? "نسخه جدید آماده نصب است" : "هنوز بررسی نشده یا نامشخص"}</strong></p>
                  <p>به‌روزرسانی خودکار: <strong>{bazaarUpdateStatus.automatic === "ENABLED" ? "فعال" : bazaarUpdateStatus.automatic === "DISABLED" ? "غیرفعال" : "نامشخص یا پشتیبانی‌نشده"}</strong></p>
                  {bazaarUpdateStatus.error && <p className="text-amber-600">{bazaarUpdateStatus.error}</p>}
                  <button type="button" disabled={checkingBazaarUpdate || bazaarUpdateBusy} onClick={() => void refreshBazaarUpdateStatus(true)} className="min-h-9 w-full rounded-lg border border-[var(--border)] font-bold disabled:opacity-50">{checkingBazaarUpdate ? "در حال بررسی…" : "بررسی وضعیت به‌روزرسانی"}</button>
                  {bazaarUpdateStatus.version === "NEW_VERSION_AVAILABLE" && <button type="button" disabled={bazaarUpdateBusy} onClick={() => void openBazaarUpdate()} className="min-h-9 w-full rounded-lg bg-[var(--primary)] px-2 font-bold text-white disabled:opacity-50">دریافت به‌روزرسانی از بازار</button>}
                  {bazaarUpdateStatus.version === "NEW_VERSION_DOWNLOADED" && <button type="button" disabled={bazaarUpdateBusy} onClick={() => void installDownloadedBazaarUpdate()} className="min-h-9 w-full rounded-lg bg-[var(--primary)] px-2 font-bold text-white disabled:opacity-50">تکمیل نصب نسخه دانلودشده</button>}
                  {bazaarUpdateStatus.automatic === "DISABLED" && <button type="button" disabled={bazaarUpdateBusy} onClick={() => void enableBazaarAutoUpdate()} className="min-h-9 w-full rounded-lg border border-[var(--primary)] px-2 font-bold text-[var(--primary)] disabled:opacity-50">فعال‌سازی به‌روزرسانی خودکار</button>}
                  {bazaarUpdateStatus.version === "UNKNOWN" && <button type="button" disabled={bazaarUpdateBusy} onClick={() => void openBazaarUpdate()} className="min-h-9 w-full rounded-lg border border-[var(--border)] px-2 font-bold disabled:opacity-50">باز کردن صفحه توسن در بازار</button>}
                </div>}
              </div>}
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

import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";
import { AppearanceProvider } from "@/components/AppearanceProvider";

export const metadata: Metadata = {
  title: { default: "توسن | ابزارهای کاربردی و هوش مصنوعی", template: "%s | توسن" },
  description: "توسن؛ مجموعه ابزارهای کاربردی و هوش مصنوعی",
  applicationName: "توسن | ابزارهای کاربردی و هوش مصنوعی",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "توسن | ابزارهای کاربردی و هوش مصنوعی" }
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#071d2c"
};

const appearanceInit = `(()=>{try{const raw=localStorage.getItem("tusan-appearance-v1");const s=raw?JSON.parse(raw):{mode:localStorage.getItem("tusan-theme")||"system"};const r=document.documentElement;const m=s.mode==="light"||s.mode==="dark"?s.mode:((window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light");r.dataset.theme=m;r.dataset.themeMode=["light","dark","system"].includes(s.mode)?s.mode:"system";r.dataset.accent=["emerald","blue","violet","amber","rose"].includes(s.accent)?s.accent:"emerald";r.dataset.font=["vazirmatn","system","markazi"].includes(s.font)?s.font:"vazirmatn";r.dataset.density=s.density==="compact"?"compact":"comfortable";r.dataset.motion=s.reducedMotion===true?"reduced":"full";r.style.setProperty("--font-scale",String(s.textScale==="90" ? 0.9 : s.textScale==="110" ? 1.1 : 1));}catch(e){document.documentElement.dataset.theme="light";}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fa" dir="rtl"><head><script dangerouslySetInnerHTML={{__html:appearanceInit}} /></head><body className="safe-area antialiased"><AppearanceProvider><AppShell>{children}</AppShell></AppearanceProvider></body></html>;
}

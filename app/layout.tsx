import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";

export const metadata: Metadata = {
  title: { default: "ابزارهای توسن", template: "%s | ابزارهای توسن" },
  description: "مجموعه ابزارهای کاربردی توسن؛ محاسبات، مدیریت فایل و ابزارهای هوشمند",
  applicationName: "ابزارهای توسن",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "ابزارهای توسن" }
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#071d2c"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fa" dir="rtl"><body className="safe-area antialiased"><AppShell>{children}</AppShell></body></html>;
}

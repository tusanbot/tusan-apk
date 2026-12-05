import type { Metadata, Viewport } from "next";
import "./globals.css";
import "docx-preview/dist/docx-preview.css";

export const metadata: Metadata = {
  title: {
    default: "ابزارهای آنلاین توسن",
    template: "%s | ابزارهای توسن"
  },
  description: "مجموعه ابزارهای کاربردی توسن؛ محاسبات، مدیریت فایل و ابزارهای آنلاین",
  applicationName: "ابزارهای توسن",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ابزارهای توسن"
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#071b2b"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body className="safe-area antialiased">{children}</body>
    </html>
  );
}

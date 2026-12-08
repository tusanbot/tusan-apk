import type { Metadata } from "next";
import ToolHistoryClient from "@/components/ToolHistoryClient";

export const metadata: Metadata = {
  title: "سوابق ابزارها | توسن",
  description: "مدیریت فایل‌ها و سوابق خروجی ابزارهای توسن",
};

export default function HistoryPage() {
  return <ToolHistoryClient/>;
}

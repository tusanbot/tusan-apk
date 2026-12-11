export type UsageMetric = "operations" | "files" | "pages" | "images" | "minutes" | "invoices" | "codes" | "resumes";

export type ToolQuotaPolicy = {
  title: string;
  metrics: Partial<Record<UsageMetric, { daily: number | null; monthly: number | null }>>;
  plusUnlimited: boolean;
};

export const toolQuotaPolicies: Record<string, ToolQuotaPolicy> = {
  "invoice-builder": { title: "فاکتورساز", metrics: { invoices: { daily: 3, monthly: 30 } }, plusUnlimited: true },
  "resume-builder": { title: "رزومه‌ساز", metrics: { resumes: { daily: 2, monthly: 10 } }, plusUnlimited: true },
  "qr-code-generator": { title: "ساخت QR Code", metrics: { codes: { daily: 20, monthly: 300 } }, plusUnlimited: true },
};

export const toolFeaturePolicies = [
  { code: "invoice.remove_watermark", title: "حذف واترمارک فاکتور", plusOnly: true },
  { code: "invoice.branding", title: "لوگو، مهر و امضای اختصاصی", plusOnly: true },
  { code: "invoice.saved_profiles", title: "ذخیره پروفایل فروشنده و مشتری", plusOnly: true },
  { code: "resume.premium_templates", title: "قالب‌های حرفه‌ای رزومه", plusOnly: true },
  { code: "resume.custom_colors", title: "پالت رنگ اختصاصی رزومه", plusOnly: true },
  { code: "resume.saved_profiles", title: "ذخیره پروفایل‌های رزومه", plusOnly: true },
  { code: "forms.saved_templates", title: "ذخیره الگوهای فرم", plusOnly: true },
  { code: "forms.advanced_export", title: "خروجی پیشرفته فرم", plusOnly: true },
  { code: "qr.branding", title: "رنگ، قاب و لوگوی اختصاصی QR", plusOnly: true },
  { code: "qr.batch_generation", title: "تولید گروهی QR", plusOnly: true },
] as const;

export const isPersonalKeyAiTool = (toolId: string) =>
  toolId.startsWith("ai-") || toolId.endsWith("-ai") || toolId === "speech-to-text";

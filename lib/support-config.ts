export const supportContacts = {
  // Official Tosan contact details already published on tusancn.ir.
  phone: process.env.NEXT_PUBLIC_SUPPORT_PHONE?.trim() || "09940838154",
  eitaa: process.env.NEXT_PUBLIC_SUPPORT_EITAA_URL?.trim() || "https://eitaa.com/tusan_c",
  rubika: process.env.NEXT_PUBLIC_SUPPORT_RUBIKA_URL?.trim() || "https://rubika.ir/tusan_c",
  bale: process.env.NEXT_PUBLIC_SUPPORT_BALE_URL?.trim() || "",
  telegram: process.env.NEXT_PUBLIC_SUPPORT_TELEGRAM_URL?.trim() || "https://t.me/Tusan_admin",
};

export const supportContactEnvironment = [
  "NEXT_PUBLIC_SUPPORT_PHONE",
  "NEXT_PUBLIC_SUPPORT_EITAA_URL",
  "NEXT_PUBLIC_SUPPORT_RUBIKA_URL",
  "NEXT_PUBLIC_SUPPORT_BALE_URL",
  "NEXT_PUBLIC_SUPPORT_TELEGRAM_URL",
] as const;

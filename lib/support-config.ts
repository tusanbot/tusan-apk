export const supportContacts = {
  // Support handle shared across all four messengers.
  phone: process.env.NEXT_PUBLIC_SUPPORT_PHONE?.trim() || "09940838154",
  eitaa: process.env.NEXT_PUBLIC_SUPPORT_EITAA_URL?.trim() || "https://eitaa.com/tusan_admin",
  rubika: process.env.NEXT_PUBLIC_SUPPORT_RUBIKA_URL?.trim() || "https://rubika.ir/tusan_admin",
  bale: process.env.NEXT_PUBLIC_SUPPORT_BALE_URL?.trim() || "https://ble.ir/tusan_admin",
  telegram: process.env.NEXT_PUBLIC_SUPPORT_TELEGRAM_URL?.trim() || "https://t.me/tusan_admin",
};

export const supportContactEnvironment = [
  "NEXT_PUBLIC_SUPPORT_PHONE",
  "NEXT_PUBLIC_SUPPORT_EITAA_URL",
  "NEXT_PUBLIC_SUPPORT_RUBIKA_URL",
  "NEXT_PUBLIC_SUPPORT_BALE_URL",
  "NEXT_PUBLIC_SUPPORT_TELEGRAM_URL",
] as const;

export const supportContacts = {
  phone: process.env.NEXT_PUBLIC_SUPPORT_PHONE?.trim() || "",
  eitaa: process.env.NEXT_PUBLIC_SUPPORT_EITAA_URL?.trim() || "",
  rubika: process.env.NEXT_PUBLIC_SUPPORT_RUBIKA_URL?.trim() || "",
  bale: process.env.NEXT_PUBLIC_SUPPORT_BALE_URL?.trim() || "",
  telegram: process.env.NEXT_PUBLIC_SUPPORT_TELEGRAM_URL?.trim() || "",
};

export const supportContactEnvironment = [
  "NEXT_PUBLIC_SUPPORT_PHONE",
  "NEXT_PUBLIC_SUPPORT_EITAA_URL",
  "NEXT_PUBLIC_SUPPORT_RUBIKA_URL",
  "NEXT_PUBLIC_SUPPORT_BALE_URL",
  "NEXT_PUBLIC_SUPPORT_TELEGRAM_URL",
] as const;

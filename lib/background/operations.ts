import { Capacitor, registerPlugin } from "@capacitor/core";

export type BackgroundOperationState =
  | "ENQUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "BLOCKED";

export type BackgroundOperation = {
  id: string;
  state: BackgroundOperationState | string;
  progress?: number;
  outputPath?: string;
  outputName?: string;
  operationType?: string;
  error?: string;
  processedPages?: number;
  processedMinutes?: number;
  processedImages?: number;
};

export type StagedBackgroundFile = {
  sourcePath: string;
  fileName: string;
  size: number;
};

type TosanBackgroundPlugin = {
  enqueuePdfSplit(options: { sourcePath: string; outputName: string; fromPage: number; toPage: number }): Promise<BackgroundOperation>;
  enqueuePdfMerge(options: { sourcePaths: string[]; outputName: string }): Promise<BackgroundOperation>;
  enqueuePdfCompress(options: { sourcePath: string; outputName: string; preset: "strong" | "balanced" | "light" }): Promise<BackgroundOperation>;
  enqueuePdfToImages(options: { sourcePath: string; outputName: string; fromPage: number; toPage: number; format: "png" | "jpeg"; scale: number }): Promise<BackgroundOperation>;
  enqueueOcr(options: { sourcePath: string; outputName: string; language: "fas+eng" | "eng" }): Promise<BackgroundOperation>;
  enqueuePdfToWord(options: { sourcePath: string; outputName: string; font: string; pageBreaks: boolean; preserveTables: boolean }): Promise<BackgroundOperation>;
  enqueueWordToPdf(options: { sourcePath: string; outputName: string }): Promise<BackgroundOperation>;
  enqueueImageEdit(options: { sourcePaths: string[]; outputName: string; format: "jpg" | "png" | "webp"; filter: string; watermark: string; watermarkColor: string; watermarkFont: string; rotation: number; outputWidth: number; quality: number; cropX: number; cropY: number; cropW: number; cropH: number; textX: number; textY: number; textSize: number; flipH: boolean; flipV: boolean }): Promise<BackgroundOperation>;
  enqueueVideoEdit(options: { sourcePath: string; outputName: string; startMs: number; endMs: number; cropLeft: number; cropRight: number; cropBottom: number; cropTop: number; outputLongSide: number; bitrate: number; mute: boolean; watermark?: string; watermarkColor?: string; watermarkFont?: string; watermarkX: number; watermarkY: number; watermarkScale: number }): Promise<BackgroundOperation>;
  exportOutputFile(options: { path: string }): Promise<{ fileName: string; size: number }>;
  enqueueImagesToPdf(options: { sourcePaths: string[]; outputName: string }): Promise<BackgroundOperation>;
  readOutputFile(options: { path: string }): Promise<{ base64: string; fileName: string; size: number }>;
  stageFile(options: { base64: string; fileName: string }): Promise<StagedBackgroundFile>;
  pickAndStageFile(options: { mimeType: string }): Promise<StagedBackgroundFile>;
  deleteStagedFile(options: { sourcePath: string }): Promise<void>;
  enqueueCopy(options: { sourcePath: string; outputName: string }): Promise<BackgroundOperation>;
  getOperation(options: { id: string }): Promise<BackgroundOperation>;
  listOperations(): Promise<{ items: BackgroundOperation[] }>;
  cancelOperation(options: { id: string }): Promise<BackgroundOperation>;
  dismissOperation(options: { id: string }): Promise<{ id: string; dismissed: boolean }>;
};

const NativeBackground = registerPlugin<TosanBackgroundPlugin>("TosanBackground");
const MAX_STAGE_BYTES = 25 * 1024 * 1024;

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("خواندن فایل انتخاب‌شده ناموفق بود."));
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error("محتوای فایل قابل خواندن نیست."));
    reader.readAsDataURL(file);
  });
}

function safeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  return (cleaned || "input-file").slice(0, 120);
}

/**
 * Durable Android WorkManager bridge.
 * Selected files are copied into app-private storage before a job is enqueued.
 * Staging is intentionally capped because Capacitor's JS bridge transports a
 * base64 payload; large media needs a streaming native picker/import path.
 */
export const backgroundOperations = {
  isAvailable: () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android",

  stageFile: async (file: File): Promise<StagedBackgroundFile> => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
      throw new Error("انتقال پایدار فایل به فضای خصوصی در نسخه اندروید در دسترس است.");
    }
    if (!(file instanceof File) || file.size <= 0) {
      throw new Error("فایل انتخاب‌شده معتبر نیست یا خالی است.");
    }
    if (file.size > MAX_STAGE_BYTES) {
      // Large files are streamed by Android from the system document provider.
      const extension = file.name.split(".").pop()?.toLowerCase();
      const mimeType = extension === "pdf" ? "application/pdf"
        : ["jpg", "jpeg", "png", "webp"].includes(extension || "") ? "image/*" : (file.type || "*/*");
      const staged = await NativeBackground.pickAndStageFile({ mimeType });
      if (staged.size !== file.size || staged.fileName !== safeFileName(file.name)) {
        await NativeBackground.deleteStagedFile({ sourcePath: staged.sourcePath }).catch(() => undefined);
        throw new Error("فایل انتخاب‌شده در پنجره اندروید با فایل اولیه مطابقت ندارد؛ همان فایل را انتخاب کنید.");
      }
      return staged;
    }
    const base64 = await readAsDataUrl(file);
    return NativeBackground.stageFile({ base64, fileName: safeFileName(file.name) });
  },

  enqueuePdfCompress: (sourcePath: string, outputName: string, preset: "strong" | "balanced" | "light") => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("فشرده‌سازی PDF در پس‌زمینه فقط در نسخه اندروید در دسترس است.");
    return NativeBackground.enqueuePdfCompress({ sourcePath, outputName: safeFileName(outputName), preset });
  },

  enqueuePdfMerge: (sourcePaths: string[], outputName: string) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("ادغام PDF در پس‌زمینه فقط در نسخه اندروید در دسترس است.");
    if (sourcePaths.length < 2 || sourcePaths.length > 5) throw new Error("برای ادغام پس‌زمینه ۲ تا ۵ فایل انتخاب کنید.");
    return NativeBackground.enqueuePdfMerge({ sourcePaths, outputName: safeFileName(outputName) });
  },

  enqueueImagesToPdf: (sourcePaths: string[], outputName: string) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("تبدیل تصاویر به PDF در پس‌زمینه فقط در نسخه اندروید در دسترس است.");
    if (sourcePaths.length < 1 || sourcePaths.length > 30) throw new Error("برای تبدیل پس‌زمینه ۱ تا ۳۰ تصویر انتخاب کنید.");
    return NativeBackground.enqueueImagesToPdf({ sourcePaths, outputName: safeFileName(outputName) });
  },

  enqueuePdfToImages: (sourcePath: string, outputName: string, fromPage: number, toPage: number, format: "png" | "jpeg", scale: number) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("تبدیل PDF به تصویر در پس‌زمینه فقط در نسخه اندروید در دسترس است.");
    return NativeBackground.enqueuePdfToImages({ sourcePath, outputName: safeFileName(outputName), fromPage, toPage, format, scale });
  },

  enqueuePdfSplit: (sourcePath: string, outputName: string, fromPage: number, toPage: number) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("تقسیم PDF در پس‌زمینه فقط در نسخه اندروید در دسترس است.");
    return NativeBackground.enqueuePdfSplit({ sourcePath, outputName: safeFileName(outputName), fromPage, toPage });
  },

  enqueueVideoEdit: (options: { sourcePath: string; outputName: string; startMs: number; endMs: number; cropLeft: number; cropRight: number; cropBottom: number; cropTop: number; outputLongSide: number; bitrate: number; mute: boolean; watermark?: string; watermarkColor?: string; watermarkFont?: string; watermarkX: number; watermarkY: number; watermarkScale: number }) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("پردازش پایدار ویدیو فقط در نسخه اندروید در دسترس است.");
    return NativeBackground.enqueueVideoEdit({ ...options, outputName: safeFileName(options.outputName) });
  },

  exportOutputFile: (path: string) => NativeBackground.exportOutputFile({ path }),

  enqueueImageEdit: (options: { sourcePaths: string[]; outputName: string; format: "jpg" | "png" | "webp"; filter: string; watermark: string; watermarkColor: string; watermarkFont: string; rotation: number; outputWidth: number; quality: number; cropX: number; cropY: number; cropW: number; cropH: number; textX: number; textY: number; textSize: number; flipH: boolean; flipV: boolean }) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("ویرایش پایدار عکس فقط در نسخه اندروید در دسترس است.");
    if (options.sourcePaths.length < 1 || options.sourcePaths.length > 20) throw new Error("برای ویرایش گروهی ۱ تا ۲۰ تصویر انتخاب کنید.");
    return NativeBackground.enqueueImageEdit({ ...options, outputName: safeFileName(options.outputName) });
  },

  enqueueWordToPdf: (options: { sourcePath: string; outputName: string }) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("تبدیل پایدار Word به PDF فقط در نسخه اندروید در دسترس است.");
    return NativeBackground.enqueueWordToPdf({ ...options, outputName: safeFileName(options.outputName) });
  },

  enqueuePdfToWord: (options: { sourcePath: string; outputName: string; font: string; pageBreaks: boolean; preserveTables: boolean }) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") throw new Error("تبدیل پایدار PDF به Word فقط در نسخه اندروید در دسترس است.");
    return NativeBackground.enqueuePdfToWord({ ...options, outputName: safeFileName(options.outputName) });
  },

  enqueueOcr: (sourcePath: string, outputName: string, language: "fas+eng" | "eng") => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
      throw new Error("OCR پایدار در پس‌زمینه فقط در نسخه اندروید در دسترس است.");
    }
    return NativeBackground.enqueueOcr({ sourcePath, outputName: safeFileName(outputName), language });
  },

  readTextOutput: async (path: string): Promise<string> => {
    const file = await NativeBackground.readOutputFile({ path });
    const binary = atob(file.base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    return new TextDecoder("utf-8").decode(bytes);
  },

  readOutputFile: (path: string) => NativeBackground.readOutputFile({ path }),

  deleteStagedFile: (sourcePath: string) => NativeBackground.deleteStagedFile({ sourcePath }),

  enqueuePrivateFileCopy: (sourcePath: string, outputName: string) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
      throw new Error("عملیات پس‌زمینه پایدار در نسخه اندروید در دسترس است.");
    }
    return NativeBackground.enqueueCopy({ sourcePath, outputName: safeFileName(outputName) });
  },

  get: (id: string) => NativeBackground.getOperation({ id }),
  list: () => NativeBackground.listOperations(),
  cancel: (id: string) => NativeBackground.cancelOperation({ id }),
  dismiss: (id: string) => NativeBackground.dismissOperation({ id })
};
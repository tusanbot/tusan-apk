import { Capacitor, registerPlugin } from "@capacitor/core";

export type BackgroundOperationState =
  | "ENQUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "BLOCKED";

export type BackgroundOperation = {
  id: string;
  state: BackgroundOperationState | string;
  progress?: number;
  outputPath?: string;
  error?: string;
};

type TosanBackgroundPlugin = {
  enqueueCopy(options: { sourcePath: string; outputName: string }): Promise<BackgroundOperation>;
  getOperation(options: { id: string }): Promise<BackgroundOperation>;
  listOperations(): Promise<{ items: BackgroundOperation[] }>;
  cancelOperation(options: { id: string }): Promise<BackgroundOperation>;
};

const NativeBackground = registerPlugin<TosanBackgroundPlugin>("TosanBackground");

/**
 * Durable Android WorkManager bridge. Input files must first be copied into
 * Capacitor's private data directory; arbitrary content:// and temporary
 * WebView paths are intentionally rejected by the native side.
 */
export const backgroundOperations = {
  isAvailable: () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android",
  enqueuePrivateFileCopy: (sourcePath: string, outputName: string) => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
      throw new Error("عملیات پس‌زمینه پایدار در نسخه اندروید در دسترس است.");
    }
    return NativeBackground.enqueueCopy({ sourcePath, outputName });
  },
  get: (id: string) => NativeBackground.getOperation({ id }),
  list: () => NativeBackground.listOperations(),
  cancel: (id: string) => NativeBackground.cancelOperation({ id })
};

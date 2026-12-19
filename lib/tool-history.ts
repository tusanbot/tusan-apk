"use client";

import { getAppSupabase } from "@/lib/supabase/client";

export type ToolHistoryItem = {
  id: string;
  toolId: string;
  toolTitle: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  blob?: Blob;
  storagePath?: string;
  remote?: boolean;
  dirtyTitle?: boolean;
};

type SaveHistoryInput = {
  toolId: string;
  toolTitle: string;
  fileName: string;
  blob: Blob;
  openAfterSave?: boolean;
};

const DB_NAME = "tusan-tool-history-v1";
const STORE_NAME = "items";
const BUCKET = "tusan-tool-history";
const PENDING_DELETES_KEY = "tusan-tool-history-pending-deletes-v1";

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("ذخیره‌سازی محلی این مرورگر در دسترس نیست."));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("بازکردن تاریخچه ناموفق بود."));
  });
}

async function localRequest<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openHistoryDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("عملیات تاریخچه ناموفق بود."));
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error("ذخیره تاریخچه ناموفق بود.")); };
  });
}

function withTimeout<T>(promise: PromiseLike<T>, milliseconds: number): Promise<T | null> {
  return new Promise(resolve => {
    const timer = window.setTimeout(() => resolve(null), milliseconds);
    Promise.resolve(promise).then(value => { window.clearTimeout(timer); resolve(value); }, () => { window.clearTimeout(timer); resolve(null); });
  });
}

function getPendingDeletes(): string[] {
  try { const value = JSON.parse(localStorage.getItem(PENDING_DELETES_KEY) ?? "[]"); return Array.isArray(value) ? value.filter(item => typeof item === "string") : []; }
  catch { return []; }
}

function setPendingDeletes(ids: string[]) {
  try { localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(ids)); } catch { /* Local deletion still applies to this device. */ }
}

function isPlus(entitlements: unknown) {
  return !!entitlements && typeof entitlements === "object" && (entitlements as { plan_code?: string }).plan_code === "plus";
}

async function syncHistoryTitle(item: ToolHistoryItem) {
  const supabase = getAppSupabase();
  if (!supabase) return false;
  const sessionResult = await withTimeout(supabase.auth.getSession(), 1200);
  if (!sessionResult?.data.session) return false;
  const entitlementResult = await withTimeout(supabase.rpc("get_my_entitlements"), 1800);
  if (!entitlementResult || entitlementResult.error || !isPlus(entitlementResult.data)) return false;
  const result = await withTimeout(supabase.from("tool_operation_history").update({ tool_title: item.toolTitle, updated_at: new Date().toISOString() }).eq("id", item.id), 1800);
  if (!result || result.error) return false;
  await localRequest("readwrite", store => store.put({ ...item, dirtyTitle: false }));
  return true;
}

async function syncHistoryToCloud(item: ToolHistoryItem, blob: Blob) {
  const supabase = getAppSupabase();
  if (!supabase) return false;
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return false;
  const { data: entitlements, error: entitlementError } = await supabase.rpc("get_my_entitlements");
  if (entitlementError || !isPlus(entitlements)) return false;

  if (getPendingDeletes().includes(item.id)) return false;
  const storagePath = user.id + "/" + item.id + "/" + item.fileName;
  const upload = await supabase.storage.from(BUCKET).upload(storagePath, blob, {
    contentType: item.mimeType,
    upsert: false,
  });
  if (upload.error) return false;
  if (getPendingDeletes().includes(item.id)) { await supabase.storage.from(BUCKET).remove([storagePath]); return false; }
  const insert = await supabase.from("tool_operation_history").insert({
    id: item.id,
    user_id: user.id,
    tool_id: item.toolId,
    tool_title: item.toolTitle,
    file_name: item.fileName,
    mime_type: item.mimeType,
    size_bytes: item.sizeBytes,
    storage_path: storagePath,
  });
  if (insert.error) {
    await supabase.storage.from(BUCKET).remove([storagePath]);
    return false;
  }
  if (getPendingDeletes().includes(item.id)) {
    await supabase.storage.from(BUCKET).remove([storagePath]);
    await supabase.from("tool_operation_history").delete().eq("id", item.id);
    return false;
  }
  const latest = await localRequest<ToolHistoryItem | undefined>("readonly", store => store.get(item.id)).catch(() => undefined);
  await localRequest("readwrite", store => store.put({ ...item, ...latest, storagePath, remote: true }));
  return true;
}

export async function saveToolHistory(input: SaveHistoryInput) {
  const id = crypto.randomUUID();
  const item: ToolHistoryItem = {
    id,
    toolId: input.toolId,
    toolTitle: input.toolTitle,
    fileName: input.fileName,
    mimeType: input.blob.type || "application/octet-stream",
    sizeBytes: input.blob.size,
    createdAt: new Date().toISOString(),
    blob: input.blob,
  };
  await localRequest("readwrite", store => store.put(item));
  void syncHistoryToCloud(item, input.blob).catch(() => false);
  return { id, cloud: false };
}

export async function listToolHistory(): Promise<ToolHistoryItem[]> {
  const local = await localRequest<ToolHistoryItem[]>("readonly", store => store.getAll()).catch(() => []);
  const localSorted = () => local.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (typeof navigator !== "undefined" && !navigator.onLine) return localSorted();

  const supabase = getAppSupabase();
  if (!supabase) return localSorted();
  const sessionResult = await withTimeout(supabase.auth.getSession(), 1800);
  if (!sessionResult?.data.session) return localSorted();
  const entitlementResult = await withTimeout(supabase.rpc("get_my_entitlements"), 2200);
  if (!entitlementResult || entitlementResult.error || !isPlus(entitlementResult.data)) return localSorted();

  for (const id of getPendingDeletes()) {
    const rowResult = await withTimeout(supabase.from("tool_operation_history").select("storage_path").eq("id", id).maybeSingle(), 1500);
    if (rowResult?.data) {
      if (rowResult.data.storage_path) await withTimeout(supabase.storage.from(BUCKET).remove([rowResult.data.storage_path]), 1500);
      const deleted = await withTimeout(supabase.from("tool_operation_history").delete().eq("id", id), 1500);
      if (deleted && !deleted.error) setPendingDeletes(getPendingDeletes().filter(value => value !== id));
    }
  }
  for (const item of local.slice(0, 200)) {
    if (item.dirtyTitle && item.remote) void syncHistoryTitle(item).catch(() => false);
    else if (!item.remote && item.blob) void syncHistoryToCloud(item, item.blob).catch(() => false);
  }
  const remoteResult = await withTimeout(
    Promise.resolve(supabase.from("tool_operation_history")
      .select("id,tool_id,tool_title,file_name,mime_type,size_bytes,storage_path,created_at")
      .order("created_at", { ascending: false }).limit(200)),
    2500
  );
  if (!remoteResult || remoteResult.error || !remoteResult.data) return localSorted();
  const localById = new Map(local.map(item => [item.id, item]));
  for (const row of remoteResult.data) {
    const existing = localById.get(row.id);
    localById.set(row.id, {
      id: row.id,
      toolId: row.tool_id,
      toolTitle: existing?.dirtyTitle ? existing.toolTitle : row.tool_title,
      fileName: row.file_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      storagePath: row.storage_path,
      createdAt: row.created_at,
      blob: existing?.blob,
      remote: true,
      dirtyTitle: existing?.dirtyTitle,
    });
  }
  return [...localById.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function cacheToolHistoryItem(item: ToolHistoryItem, blob: Blob) {
  await localRequest("readwrite", store => store.put({ ...item, blob }));
}

export async function renameToolHistory(id: string, title: string) {
  const items = await localRequest<ToolHistoryItem[]>("readonly", store => store.getAll()).catch(() => []);
  const current = items.find(item => item.id === id);
  if (!current) return;
  const updated = { ...current, toolTitle: title, dirtyTitle: current.remote === true };
  await localRequest("readwrite", store => store.put(updated));
  if (current.remote && typeof navigator !== "undefined" && navigator.onLine) void syncHistoryTitle(updated).catch(() => false);
}

export async function deleteToolHistory(id: string) {
  const localItems = await localRequest<ToolHistoryItem[]>("readonly", store => store.getAll()).catch(() => []);
  const localItem = localItems.find(item => item.id === id);
  if (localItem && typeof navigator !== "undefined") {
    try {
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        await Filesystem.deleteFile({ path: "Tosan/" + localItem.fileName, directory: Directory.Documents });
      }
    } catch { /* The history entry can still be removed if the device file is already missing. */ }
  }
  const pending = getPendingDeletes();
  if (!pending.includes(id)) setPendingDeletes([...pending, id]);
  await localRequest("readwrite", store => store.delete(id)).catch(() => undefined);
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  const supabase = getAppSupabase();
  if (!supabase) return;
  const sessionResult = await withTimeout(supabase.auth.getSession(), 1200);
  if (!sessionResult?.data.session) return;
  const rowResult = await withTimeout(supabase.from("tool_operation_history").select("storage_path").eq("id", id).maybeSingle(), 1800);
  if (rowResult?.data) {
    if (rowResult.data.storage_path) await withTimeout(supabase.storage.from(BUCKET).remove([rowResult.data.storage_path]), 1800);
    const deleted = await withTimeout(supabase.from("tool_operation_history").delete().eq("id", id), 1800);
    if (deleted && !deleted.error) setPendingDeletes(getPendingDeletes().filter(value => value !== id));
  }
}

export async function getToolHistoryBlob(item: ToolHistoryItem): Promise<Blob | null> {
  if (item.blob) return item.blob;
  if (!item.storagePath) return null;
  const supabase = getAppSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(item.storagePath);
  return error ? null : data;
}

function safeFileName(name: string) {
  const cleaned = name.normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim();
  return cleaned || "tusan-output.bin";
}

function timestampedName(name: string, title: string) {
  const now = new Date();
  const stamp = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-")
    + "_" + [now.getHours(), now.getMinutes(), now.getSeconds()].map(value => String(value).padStart(2, "0")).join("-");
  const safe = safeFileName(name);
  const dot = safe.lastIndexOf(".");
  const prefix = safeFileName(title).replace(/\s+/g, "-").slice(0, 40);
  return dot > 0 ? prefix + "_" + stamp + "_" + safe.slice(0, dot) + safe.slice(dot) : prefix + "_" + stamp + "_" + safe;
}

async function blobToBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export async function saveOutputFile(input: SaveHistoryInput) {
  const fileName = timestampedName(input.fileName, input.toolTitle);
  const blob = input.blob;
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) {
    let location = "فضای اسناد برنامه";
    let message = "فایل در فضای اسناد برنامه ذخیره شد.";
    if (blob.size > 0 && blob.size <= 25 * 1024 * 1024) {
      const { backgroundOperations } = await import("@/lib/background/operations");
      const nativeName = fileName.normalize("NFKD").replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 120) || "tusan-output.bin";
      const staged = await backgroundOperations.stageFile(new File([blob], nativeName, { type: blob.type || "application/octet-stream" }));
      let operationId = "";
      try {
        const operation = await backgroundOperations.enqueuePrivateFileCopy(staged.sourcePath, nativeName);
        operationId = operation.id;
        const deadline = Date.now() + 60_000;
        let current = operation;
        while (Date.now() < deadline && !["SUCCEEDED", "FAILED", "CANCELLED"].includes(current.state)) {
          await new Promise(resolve => window.setTimeout(resolve, 350));
          current = await backgroundOperations.get(operationId);
        }
        if (current.state !== "SUCCEEDED" || !current.outputPath) throw new Error(current.error || "آماده‌سازی فایل برای ذخیره ناموفق بود.");
        await backgroundOperations.exportOutputFile(current.outputPath);
        location = "محل انتخاب‌شده در پنجره ذخیره اندروید";
        message = "فایل با موفقیت در محل انتخاب‌شده ذخیره شد.";
        await backgroundOperations.dismiss(operationId).catch(() => undefined);
      } catch (error) {
        if (operationId) {
          const current = await backgroundOperations.get(operationId).catch(() => null);
          if (current && ["SUCCEEDED", "FAILED", "CANCELLED"].includes(current.state)) await backgroundOperations.dismiss(operationId).catch(() => undefined);
        } else await backgroundOperations.deleteStagedFile(staged.sourcePath).catch(() => undefined);
        throw error;
      }
    } else {
      const { Filesystem, Directory } = await import("@capacitor/filesystem");
      const saved = await Filesystem.writeFile({ path: "Tosan/" + fileName, data: await blobToBase64(blob), directory: Directory.Documents, recursive: true });
      location = saved.uri;
      message = "فایل در Documents/Tosan ذخیره شد.";
    }
    const history = await saveToolHistory({ ...input, fileName }).catch(() => ({ id: "", cloud: false }));
    const result = { fileName, location, message, historyId: history.id, cloud: history.cloud };
    window.dispatchEvent(new CustomEvent("tusan:file-saved", { detail: result }));
    return result;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  // A browser download has been handed to the browser before adding its history row.
  const history = await saveToolHistory({ ...input, fileName }).catch(() => ({ id: "", cloud: false }));
  const result = { fileName, location: "پوشه دانلود مرورگر", message: "دانلود فایل آغاز شد.", historyId: history.id, cloud: history.cloud };
  window.dispatchEvent(new CustomEvent("tusan:file-saved", { detail: result }));
  return result;
}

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

function isPlus(entitlements: unknown) {
  return !!entitlements && typeof entitlements === "object" && (entitlements as { plan_code?: string }).plan_code === "plus";
}

async function syncHistoryToCloud(item: ToolHistoryItem, blob: Blob) {
  const supabase = getAppSupabase();
  if (!supabase) return false;
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return false;
  const { data: entitlements, error: entitlementError } = await supabase.rpc("get_my_entitlements");
  if (entitlementError || !isPlus(entitlements)) return false;

  const storagePath = user.id + "/" + item.id + "/" + item.fileName;
  const upload = await supabase.storage.from(BUCKET).upload(storagePath, blob, {
    contentType: item.mimeType,
    upsert: false,
  });
  if (upload.error) return false;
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
  await localRequest("readwrite", store => store.put({ ...item, storagePath, remote: true }));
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
  const cloud = await syncHistoryToCloud(item, input.blob).catch(() => false);
  return { id, cloud };
}

export async function listToolHistory(): Promise<ToolHistoryItem[]> {
  const local = await localRequest<ToolHistoryItem[]>("readonly", store => store.getAll()).catch(() => []);
  const supabase = getAppSupabase();
  if (!supabase) return local.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return local.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const { data: entitlements } = await supabase.rpc("get_my_entitlements");
  if (!isPlus(entitlements)) return local.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const item of local) {
    if (!item.remote && item.blob) await syncHistoryToCloud(item, item.blob).catch(() => false);
  }
  const refreshedLocal = await localRequest<ToolHistoryItem[]>("readonly", store => store.getAll()).catch(() => local);
  const { data: remote, error } = await supabase.from("tool_operation_history")
    .select("id,tool_id,tool_title,file_name,mime_type,size_bytes,storage_path,created_at")
    .order("created_at", { ascending: false }).limit(200);
  if (error || !remote) return local.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const localById = new Map(refreshedLocal.map(item => [item.id, item]));
  for (const row of remote) {
    const existing = localById.get(row.id);
    localById.set(row.id, {
      id: row.id,
      toolId: row.tool_id,
      toolTitle: row.tool_title,
      fileName: row.file_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      storagePath: row.storage_path,
      createdAt: row.created_at,
      blob: existing?.blob,
      remote: true,
    });
  }
  return [...localById.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function renameToolHistory(id: string, title: string) {
  const items = await localRequest<ToolHistoryItem[]>("readonly", store => store.getAll()).catch(() => []);
  const current = items.find(item => item.id === id);
  if (current) await localRequest("readwrite", store => store.put({ ...current, toolTitle: title }));
  const supabase = getAppSupabase();
  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) await supabase.from("tool_operation_history").update({ tool_title: title }).eq("id", id);
  }
}

export async function deleteToolHistory(id: string) {
  await localRequest("readwrite", store => store.delete(id)).catch(() => undefined);
  const supabase = getAppSupabase();
  if (!supabase) return;
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return;
  const { data } = await supabase.from("tool_operation_history").select("storage_path").eq("id", id).maybeSingle();
  if (data?.storage_path) await supabase.storage.from(BUCKET).remove([data.storage_path]);
  await supabase.from("tool_operation_history").delete().eq("id", id);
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
  const prefix = safeFileName(title).replace(/\\s+/g, "-").slice(0, 40);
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
  const history = await saveToolHistory({ ...input, fileName }).catch(() => ({ id: "", cloud: false }));
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const saved = await Filesystem.writeFile({
      path: "Tosan/" + fileName,
      data: await blobToBase64(blob),
      directory: Directory.Documents,
      recursive: true,
    });
    try {
      if (input.openAfterSave === false) throw new Error("skip_share");
      const { Share } = await import("@capacitor/share");
      await Share.share({
        title: input.toolTitle,
        text: "فایل در پوشه Documents/Tosan ذخیره شد.",
        url: saved.uri,
        dialogTitle: "بازکردن یا اشتراک‌گذاری فایل",
      });
    } catch { /* The file is already saved even if the share sheet is unavailable. */ }
    const result = { fileName, location: saved.uri, message: "فایل در Documents/Tosan ذخیره شد.", historyId: history.id, cloud: history.cloud };
    window.dispatchEvent(new CustomEvent("tusan:file-saved", { detail: result }));
    return result;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  const result = { fileName, location: "پوشه دانلود مرورگر", message: "دانلود فایل آغاز شد.", historyId: history.id, cloud: history.cloud };
  window.dispatchEvent(new CustomEvent("tusan:file-saved", { detail: result }));
  return result;
}

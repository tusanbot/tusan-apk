const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

type Json = Record<string, unknown>;

class PublicApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "PublicApiError";
  }
}
const json = (body: Json, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing Edge Function secret: ${name}`);
  return value;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}
function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function encryptionKey(): Promise<CryptoKey> {
  const material = new TextEncoder().encode(env("AI_KEY_ENCRYPTION_SECRET"));
  if (material.length < 32) throw new Error("AI_KEY_ENCRYPTION_SECRET must contain at least 32 bytes");
  const digest = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptSecret(secret: string) {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    await encryptionKey(),
    new TextEncoder().encode(secret),
  );
  const fingerprint = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret)))).slice(0, 12);
  return { ciphertext: base64(new Uint8Array(encrypted)), nonce: base64(nonce), fingerprint };
}
async function decryptSecret(ciphertext: string, nonce: string): Promise<string> {
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(nonce) },
    await encryptionKey(),
    fromBase64(ciphertext),
  );
  return new TextDecoder().decode(decrypted);
}

async function authenticatedUser(req: Request): Promise<{ id: string } | null> {
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const supabaseUrl = env("SUPABASE_URL");
  const apiKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!apiKey) throw new Error("Missing SUPABASE_ANON_KEY or SUPABASE_PUBLISHABLE_KEY");
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: apiKey, Authorization: authorization },
  });
  if (!response.ok) return null;
  const user = await response.json();
  return typeof user.id === "string" ? { id: user.id } : null;
}

async function adminRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function loadCredential(userId: string): Promise<{ apiKey: string; fingerprint: string } | null> {
  const query = new URLSearchParams({
    select: "ciphertext,nonce,key_fingerprint",
    user_id: `eq.${userId}`,
    provider: "eq.groq",
    limit: "1",
  });
  const response = await adminRequest(`ai_provider_credentials?${query}`);
  if (!response.ok) throw new Error("Could not read provider credential");
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows[0]) return null;
  return {
    apiKey: await decryptSecret(rows[0].ciphertext, rows[0].nonce),
    fingerprint: rows[0].key_fingerprint,
  };
}

async function groqModels(apiKey: string): Promise<string[]> {
  const response = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) {
    if (response.status === 401) throw new PublicApiError("کلید Groq معتبر نیست یا دسترسی آن لغو شده است.", 401);
    if (response.status === 403) throw new PublicApiError("Groq دسترسی این کلید را نپذیرفت؛ مجوز و وضعیت حساب را بررسی کنید.", 403);
    if (response.status === 429) throw new PublicApiError("محدودیت درخواست Groq فعال شده است؛ کمی بعد دوباره تلاش کنید.", 429);
    throw new PublicApiError("سرویس Groq در حال حاضر پاسخ معتبر نمی‌دهد.", 502);
  }
  const payload = await response.json();
  return Array.isArray(payload.data)
    ? payload.data.map((item: { id?: unknown }) => item.id).filter((id: unknown): id is string => typeof id === "string").sort()
    : [];
}

async function saveCredential(userId: string, apiKey: string) {
  if (!apiKey.startsWith("gsk_") || apiKey.length < 20 || apiKey.length > 500) {
    return json({ error: "ساختار کلید Groq معتبر نیست." }, 400);
  }
  const models = await groqModels(apiKey);
  const encrypted = await encryptSecret(apiKey);
  const response = await adminRequest("ai_provider_credentials?on_conflict=user_id,provider", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      user_id: userId,
      provider: "groq",
      ciphertext: encrypted.ciphertext,
      nonce: encrypted.nonce,
      key_fingerprint: encrypted.fingerprint,
      key_version: 1,
      validated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) {
    console.error("AI_GATEWAY_STORAGE_ERROR", response.status);
    throw new PublicApiError("کلید از نظر Groq معتبر است، اما ذخیره امن آن در سرور انجام نشد. تنظیمات پایگاه داده باید بررسی شود.", 500);
  }
  return json({ saved: true, fingerprint: encrypted.fingerprint, models });
}

async function recordUsage(userId: string, model: string, usage: Json) {
  const input = Number(usage.prompt_tokens ?? 0);
  const output = Number(usage.completion_tokens ?? 0);
  await adminRequest("ai_usage_ledger", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      user_id: userId,
      provider: "groq",
      model,
      source: "personal_key",
      input_tokens: Number.isFinite(input) ? input : 0,
      output_tokens: Number.isFinite(output) ? output : 0,
    }),
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const user = await authenticatedUser(req);
    if (!user) return json({ error: "برای استفاده ابتدا وارد حساب اپلیکیشن شوید." }, 401);

    let formData: FormData | null = null;
    let body: Json;
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      formData = await req.formData();
      body = {
        action: formData.get("action"),
        model: formData.get("model"),
        language: formData.get("language"),
      };
    } else {
      body = await req.json() as Json;
    }
    const action = body.action;

    if (action === "save_key") {
      if (typeof body.apiKey !== "string") return json({ error: "کلید Groq را وارد کنید." }, 400);
      return await saveCredential(user.id, body.apiKey.trim());
    }

    if (action === "delete_key") {
      const query = new URLSearchParams({ user_id: `eq.${user.id}`, provider: "eq.groq" });
      const response = await adminRequest(`ai_provider_credentials?${query}`, { method: "DELETE" });
      if (!response.ok) throw new Error("حذف کلید انجام نشد.");
      return json({ deleted: true });
    }

    const credential = await loadCredential(user.id);
    if (!credential) return json({ error: "ابتدا کلید شخصی Groq را در پروفایل ثبت کنید." }, 409);

    if (action === "models") {
      return json({ models: await groqModels(credential.apiKey), fingerprint: credential.fingerprint });
    }
    const apiKey = credential.apiKey;

    if (action === "transcribe") {
      const model = typeof body.model === "string" ? body.model : "";
      const file = formData?.get("file");
      if (!model.startsWith("whisper-") || !(file instanceof File)) {
        return json({ error: "مدل Whisper یا فایل صوتی معتبر انتخاب نشده است." }, 400);
      }
      if (file.size < 1 || file.size > 24 * 1024 * 1024) {
        return json({ error: "حجم فایل باید کمتر از ۲۴ مگابایت باشد." }, 413);
      }
      const available = await groqModels(apiKey);
      if (!available.includes(model)) return json({ error: "مدل انتخاب‌شده در کلید Groq شما فعال نیست." }, 400);
      const upstreamForm = new FormData();
      upstreamForm.append("file", file, file.name);
      upstreamForm.append("model", model);
      upstreamForm.append("response_format", "json");
      const language = typeof body.language === "string" ? body.language.trim() : "";
      if (language) upstreamForm.append("language", language);
      const upstream = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: upstreamForm,
      });
      const result = await upstream.json();
      if (!upstream.ok) {
        const message = typeof result?.error?.message === "string" ? result.error.message.slice(0, 300) : "تبدیل گفتار توسط Groq ناموفق بود.";
        return json({ error: message }, upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502);
      }
      return json({ text: typeof result.text === "string" ? result.text : "", model });
    }

    if (action === "speech") {
      const model = typeof body.model === "string" ? body.model.trim() : "";
      const input = typeof body.input === "string" ? body.input.trim() : "";
      const voice = typeof body.voice === "string" ? body.voice.trim() : "";
      if (!model || !/^canopylabs\\/orpheus-(v1-english|arabic-saudi)$/.test(model) || !input || input.length > (model.includes("arabic") ? 200 : 5000) || !voice || voice.length > 80) {
        return json({ error: "مدل، متن یا شناسه صدای انتخاب‌شده معتبر نیست." }, 400);
      }
      const available = await groqModels(apiKey);
      if (!available.includes(model)) return json({ error: "مدل تبدیل متن به گفتار در کلید شما فعال نیست." }, 400);
      const validVoices = model.includes("arabic") ? ["Abdullah", "Fahad", "Sultan", "Lulwa", "Noura", "Aisha"] : ["troy", "hannah", "austin"];
      if (!validVoices.includes(voice)) return json({ error: "صدای انتخاب‌شده برای این مدل معتبر نیست." }, 400);
      const upstream = await fetch("https://api.groq.com/openai/v1/audio/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, input, voice, response_format: "wav" }),
      });
      if (!upstream.ok) {
        const detail = await upstream.text();
        let message = "تولید گفتار توسط Groq ناموفق بود.";
        try {
          const parsed = JSON.parse(detail);
          if (typeof parsed?.error?.message === "string") message = parsed.error.message.slice(0, 300);
        } catch { /* Keep the safe fallback. */ }
        return json({ error: message }, upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502);
      }
      const bytes = new Uint8Array(await upstream.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return json({ audioBase64: btoa(binary), contentType: upstream.headers.get("content-type") ?? "audio/wav", model });
    }

    if (action === "chat") {
      const model = typeof body.model === "string" ? body.model.trim() : "";
      const messages = body.messages;
      if (!model || model.length > 120 || !Array.isArray(messages) || messages.length < 1 || messages.length > 40) {
        return json({ error: "مدل یا پیام‌های ارسالی معتبر نیستند." }, 400);
      }
      const available = await groqModels(apiKey);
      if (!available.includes(model) || /(whisper|tts|orpheus|prompt-guard)/i.test(model)) {
        return json({ error: "مدل انتخاب‌شده برای تولید متن در دسترس یا سازگار نیست." }, 400);
      }
      const safeMessages = messages.map((message: unknown) => {
        if (!message || typeof message !== "object") throw new Error("ساختار پیام معتبر نیست.");
        const item = message as Json;
        if (!["system", "user", "assistant"].includes(String(item.role)) || typeof item.content !== "string" || item.content.length > 30000) {
          throw new Error("ساختار پیام معتبر نیست.");
        }
        return { role: item.role, content: item.content };
      });
      const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: safeMessages,
          temperature: typeof body.temperature === "number" ? Math.min(1.5, Math.max(0, body.temperature)) : 0.7,
          max_tokens: typeof body.maxTokens === "number" ? Math.min(4096, Math.max(1, Math.floor(body.maxTokens))) : 1200,
        }),
      });
      const result = await upstream.json();
      if (!upstream.ok) {
        const message = typeof result?.error?.message === "string" ? result.error.message.slice(0, 300) : "درخواست به Groq ناموفق بود.";
        return json({ error: message }, upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502);
      }
      await recordUsage(user.id, model, result.usage ?? {});
      return json({
        content: result.choices?.[0]?.message?.content ?? "",
        model: result.model ?? model,
        usage: result.usage ?? null,
      });
    }

    return json({ error: "عملیات پشتیبانی نمی‌شود." }, 400);
  } catch (error) {
    // Log only sanitized error messages; never log request bodies, authorization headers, or provider credentials.
    console.error("AI_GATEWAY_ERROR", error instanceof Error ? error.message : "Unknown error");
    if (error instanceof PublicApiError) return json({ error: error.message }, error.status);
    return json({ error: "خطای داخلی سرویس هوش مصنوعی رخ داد. گزارش فنی در لاگ سرور ثبت شد." }, 500);
  }
});

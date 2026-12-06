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

async function loadCredential(userId: string, provider = "groq"): Promise<{ apiKey: string; fingerprint: string } | null> {
  const query = new URLSearchParams({
    select: "ciphertext,nonce,key_fingerprint",
    user_id: `eq.${userId}`,
    provider: "eq." + provider,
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


async function saveAzureSpeechCredential(userId: string, apiKey: string, region: string) {
  const normalizedRegion = region.trim().toLowerCase();
  if (apiKey.length < 16 || apiKey.length > 300 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedRegion)) {
    return json({ error: "کلید یا منطقه Azure Speech معتبر نیست." }, 400);
  }
  const voicesResponse = await fetch("https://" + normalizedRegion + ".tts.speech.microsoft.com/cognitiveservices/voices/list", {
    headers: { "Ocp-Apim-Subscription-Key": apiKey },
  });
  if (!voicesResponse.ok) {
    if (voicesResponse.status === 401 || voicesResponse.status === 403) {
      throw new PublicApiError("کلید یا منطقه Azure Speech صحیح نیست؛ مقادیر بخش Keys and Endpoint را بررسی کنید.", 401);
    }
    throw new PublicApiError("Azure Speech در این منطقه پاسخ معتبر نداد. منطقه و وضعیت منبع را بررسی کنید.", 502);
  }
  const voices = await voicesResponse.json();
  const persianVoices = Array.isArray(voices)
    ? voices.filter((voice: { Locale?: string }) => voice.Locale === "fa-IR").map((voice: { ShortName?: string }) => voice.ShortName).filter((name: unknown): name is string => typeof name === "string")
    : [];
  if (!persianVoices.includes("fa-IR-DilaraNeural") || !persianVoices.includes("fa-IR-FaridNeural")) {
    throw new PublicApiError("اتصال برقرار شد، اما صداهای فارسی موردنیاز در منطقه انتخابی در دسترس نیستند.", 422);
  }
  const encrypted = await encryptSecret(JSON.stringify({ apiKey, region: normalizedRegion }));
  const response = await adminRequest("ai_provider_credentials?on_conflict=user_id,provider", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      user_id: userId, provider: "azure_speech",
      ciphertext: encrypted.ciphertext, nonce: encrypted.nonce,
      key_fingerprint: encrypted.fingerprint, key_version: 1,
      validated_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) throw new PublicApiError("اتصال Azure معتبر است، اما ذخیره امن تنظیمات انجام نشد.", 500);
  return json({ saved: true, fingerprint: encrypted.fingerprint, voices: persianVoices });
}


async function saveDitfaCredential(userId: string, apiKey: string) {
  if (!/^sk-dp-[A-Za-z0-9_-]{16,480}$/.test(apiKey)) {
    return json({ error: "ساختار کلید Ditfa معتبر نیست؛ کلید باید با sk-dp- شروع شود." }, 400);
  }
  const validation = await fetch("https://gateway.ditfa.com/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
  });
  if (!validation.ok) {
    if (validation.status === 401 || validation.status === 403) {
      throw new PublicApiError("کلید Ditfa معتبر نیست یا دسترسی آن محدود شده است.", 401);
    }
    if (validation.status === 429) throw new PublicApiError("محدودیت درخواست Ditfa فعال شده است؛ کمی بعد دوباره تلاش کنید.", 429);
    throw new PublicApiError("درگاه Ditfa در حال حاضر پاسخ معتبر نمی‌دهد.", 502);
  }
  const catalog = await validation.json().catch(() => null);
  if (!catalog || !Array.isArray(catalog.data)) {
    throw new PublicApiError("پاسخ فهرست مدل‌های Ditfa معتبر نیست.", 502);
  }
  const encrypted = await encryptSecret(apiKey);
  const response = await adminRequest("ai_provider_credentials?on_conflict=user_id,provider", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      user_id: userId, provider: "ditfa",
      ciphertext: encrypted.ciphertext, nonce: encrypted.nonce,
      key_fingerprint: encrypted.fingerprint, key_version: 1,
      validated_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) {
    console.error("AI_GATEWAY_STORAGE_ERROR", response.status);
    throw new PublicApiError("کلید Ditfa معتبر است، اما ذخیره امن آن در سرور انجام نشد.", 500);
  }
  return json({ saved: true, fingerprint: encrypted.fingerprint });
}

async function loadDitfaCredential(userId: string): Promise<{ apiKey: string; fingerprint: string } | null> {
  return await loadCredential(userId, "ditfa");
}

async function loadAzureSpeech(userId: string): Promise<{ apiKey: string; region: string; fingerprint: string } | null> {
  const credential = await loadCredential(userId, "azure_speech");
  if (!credential) return null;
  try {
    const config = JSON.parse(credential.apiKey) as { apiKey?: unknown; region?: unknown };
    if (typeof config.apiKey !== "string" || typeof config.region !== "string") return null;
    return { apiKey: config.apiKey, region: config.region, fingerprint: credential.fingerprint };
  } catch {
    return null;
  }
}

function xmlEscape(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] ?? char);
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

    if (action === "delete_key" || action === "delete_azure_speech_key" || action === "delete_ditfa_key") {
      const provider = action === "delete_key" ? "groq" : action === "delete_azure_speech_key" ? "azure_speech" : "ditfa";
      const query = new URLSearchParams({ user_id: "eq." + user.id, provider: "eq." + provider });
      const response = await adminRequest("ai_provider_credentials?" + query, { method: "DELETE" });
      if (!response.ok) throw new Error("حذف کلید انجام نشد.");
      return json({ deleted: true });
    }

    if (action === "provider_status") {
      const [groq, azureSpeech, ditfaSpeech] = await Promise.all([
        loadCredential(user.id, "groq"),
        loadCredential(user.id, "azure_speech"),
        loadCredential(user.id, "ditfa"),
      ]);
      return json({
        groq: { configured: !!groq, fingerprint: groq?.fingerprint ?? "" },
        azureSpeech: { configured: !!azureSpeech, fingerprint: azureSpeech?.fingerprint ?? "" },
        ditfaSpeech: { configured: !!ditfaSpeech, fingerprint: ditfaSpeech?.fingerprint ?? "" },
      });
    }

    if (action === "save_ditfa_key") {
      if (typeof body.apiKey !== "string") return json({ error: "کلید Ditfa را وارد کنید." }, 400);
      return await saveDitfaCredential(user.id, body.apiKey.trim());
    }

    if (action === "save_azure_speech_key") {
      if (typeof body.apiKey !== "string" || typeof body.region !== "string") {
        return json({ error: "کلید و منطقه Azure Speech را وارد کنید." }, 400);
      }
      return await saveAzureSpeechCredential(user.id, body.apiKey.trim(), body.region.trim());
    }


    if (action === "ditfa_transcribe" || action === "ditfa_speech") {
      const ditfa = await loadDitfaCredential(user.id);
      if (!ditfa) return json({ error: "ابتدا کلید Ditfa را در پروفایل هوش مصنوعی ثبت کنید." }, 409);

      if (action === "ditfa_transcribe") {
        const file = formData?.get("file");
        if (!(file instanceof File) || file.size < 1 || file.size > 25 * 1024 * 1024) {
          return json({ error: "فایل صوتی معتبر با حجم حداکثر ۲۵ مگابایت انتخاب کنید." }, 413);
        }
        const allowed = /\.(wav|mp3|m4a|ogg|webm|flac)$/i.test(file.name)
          || ["audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/ogg", "audio/webm", "audio/flac"].includes(file.type);
        if (!allowed) return json({ error: "فرمت فایل پشتیبانی نمی‌شود؛ WAV، MP3، M4A، OGG، WEBM یا FLAC انتخاب کنید." }, 415);
        const upstreamForm = new FormData();
        upstreamForm.append("model", "ditfa/fa-stt-v1");
        upstreamForm.append("file", file, file.name);
        upstreamForm.append("response_format", "json");
        upstreamForm.append("language", "fa");
        const upstream = await fetch("https://gateway.ditfa.com/v1/audio/transcriptions", {
          method: "POST",
          headers: { Authorization: `Bearer ${ditfa.apiKey}` },
          body: upstreamForm,
        });
        const raw = await upstream.text();
        let result: Json = {};
        try { result = JSON.parse(raw) as Json; } catch { /* The provider may return plain text. */ }
        if (!upstream.ok) {
          const message = upstream.status === 401 || upstream.status === 403
            ? "Ditfa کلید را نپذیرفت یا دسترسی مدل گفتار به متن برای این کلید فعال نیست."
            : upstream.status === 429 ? "سهمیه رایگان یا محدودیت درخواست Ditfa تمام شده است."
            : upstream.status === 413 ? "حجم فایل از محدودیت Ditfa بیشتر است."
            : "تبدیل گفتار توسط Ditfa انجام نشد؛ فرمت فایل یا وضعیت سرویس را بررسی کنید.";
          return json({ error: message }, upstream.status === 429 ? 429 : upstream.status >= 500 ? 502 : upstream.status);
        }
        const text = typeof result.text === "string" ? result.text : raw;
        return json({ text, provider: "ditfa", model: "ditfa/fa-stt-v1" });
      }

      const input = typeof body.input === "string" ? body.input.trim() : "";
      if (!input || input.length > 4096) {
        return json({ error: "متن باید بین ۱ تا ۴۰۹۶ نویسه باشد." }, 400);
      }
      const upstream = await fetch("https://gateway.ditfa.com/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ditfa.apiKey}`,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          model: "ditfa/fa-tts-v1",
          input,
          voice: "default",
          response_format: "mp3",
        }),
      });
      if (!upstream.ok) {
        const message = upstream.status === 401 || upstream.status === 403
          ? "Ditfa کلید را نپذیرفت یا دسترسی مدل متن به گفتار برای این کلید فعال نیست."
          : upstream.status === 429 ? "سهمیه رایگان یا محدودیت درخواست Ditfa تمام شده است."
          : "تبدیل متن به گفتار توسط Ditfa ناموفق بود.";
        return json({ error: message }, upstream.status === 429 ? 429 : upstream.status >= 500 ? 502 : upstream.status);
      }
      const bytes = new Uint8Array(await upstream.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return json({ audioBase64: btoa(binary), contentType: upstream.headers.get("content-type") ?? "audio/mpeg", provider: "ditfa", model: "ditfa/fa-tts-v1" });
    }

    if (action === "azure_transcribe" || action === "azure_speech") {
      const azure = await loadAzureSpeech(user.id);
      if (!azure) return json({ error: "ابتدا کلید Azure Speech را در پروفایل هوش مصنوعی ثبت کنید." }, 409);

      if (action === "azure_transcribe") {
        const file = formData?.get("file");
        if (!(file instanceof File) || file.size < 1 || file.size > 24 * 1024 * 1024) {
          return json({ error: "فایل صوتی معتبر با حجم کمتر از ۲۴ مگابایت انتخاب کنید." }, 413);
        }
        const isWav = file.type === "audio/wav" || file.name.toLowerCase().endsWith(".wav");
        const isOgg = file.type === "audio/ogg" || file.name.toLowerCase().endsWith(".ogg");
        if (!isWav && !isOgg) return json({ error: "برای این نسخه فایل WAV با PCM مونو ۱۶ کیلوهرتز یا OGG با کدک Opus انتخاب کنید." }, 415);
        const url = new URL("https://" + azure.region + ".stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1");
        url.searchParams.set("language", "fa-IR");
        url.searchParams.set("format", "simple");
        const upstream = await fetch(url, {
          method: "POST",
          headers: {
            "Ocp-Apim-Subscription-Key": azure.apiKey,
            "Content-Type": isWav ? "audio/wav; codecs=audio/pcm; samplerate=16000" : "audio/ogg; codecs=opus",
            "Accept": "application/json",
          },
          body: await file.arrayBuffer(),
        });
        const result = await upstream.json().catch(() => ({}));
        if (!upstream.ok) {
          const message = upstream.status === 401 || upstream.status === 403
            ? "Azure Speech کلید یا منطقه را نپذیرفت."
            : upstream.status === 429 ? "سهمیه یا محدودیت درخواست Azure Speech فعال شده است."
            : "تبدیل گفتار توسط Azure Speech انجام نشد؛ فرمت فایل و منطقه را بررسی کنید.";
          return json({ error: message }, upstream.status === 429 ? 429 : upstream.status >= 500 ? 502 : 400);
        }
        if (result.RecognitionStatus !== "Success") {
          return json({ error: "گفتار فارسی قابل تشخیص نبود یا فایل فقط شامل سکوت/صدای نامعتبر است." }, 422);
        }
        return json({ text: typeof result.DisplayText === "string" ? result.DisplayText : "", provider: "azure_speech" });
      }

      const input = typeof body.input === "string" ? body.input.trim() : "";
      const voice = typeof body.voice === "string" ? body.voice.trim() : "";
      if (!input || input.length > 5000 || !["fa-IR-DilaraNeural", "fa-IR-FaridNeural"].includes(voice)) {
        return json({ error: "متن یا صدای فارسی انتخاب‌شده معتبر نیست." }, 400);
      }
      const ssml = '<speak version="1.0" xml:lang="fa-IR"><voice xml:lang="fa-IR" name="' + voice + '">' + xmlEscape(input) + '</voice></speak>';
      const upstream = await fetch("https://" + azure.region + ".tts.speech.microsoft.com/cognitiveservices/v1", {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": azure.apiKey,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        },
        body: ssml,
      });
      if (!upstream.ok) {
        const message = upstream.status === 401 || upstream.status === 403
          ? "Azure Speech کلید یا منطقه را نپذیرفت."
          : upstream.status === 429 ? "محدودیت درخواست Azure Speech فعال شده است."
          : "تبدیل متن به گفتار توسط Azure Speech ناموفق بود.";
        return json({ error: message }, upstream.status === 429 ? 429 : upstream.status >= 500 ? 502 : 400);
      }
      const bytes = new Uint8Array(await upstream.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return json({ audioBase64: btoa(binary), contentType: "audio/mpeg", provider: "azure_speech", voice });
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
      if (!model || !/^canopylabs\/orpheus-(v1-english|arabic-saudi)$/.test(model) || !input || input.length > (model.includes("arabic") ? 200 : 5000) || !voice || voice.length > 80) {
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

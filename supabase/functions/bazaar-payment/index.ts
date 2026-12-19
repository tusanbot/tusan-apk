const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

type Json = Record<string, unknown>;
type SignedPurchase = {
  orderId: string;
  purchaseToken: string;
  developerPayload: string;
  packageName: string;
  purchaseState: number;
  purchaseTime: number;
  productId: string;
};

const json = (body: Json, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing Edge Function secret: ${name}`);
  return value;
}

const supabaseUrl = () => env("SUPABASE_URL").replace(/\/$/, "");
const serviceKey = () => env("SUPABASE_SERVICE_ROLE_KEY");
const BAZAAR_API_BASE = "https://pardakht.cafebazaar.ir";
const BAZAAR_PACKAGE_NAME = "ir.tusancn.tools";
let cachedBazaarAccessToken: string | null = null;
let bazaarAccessTokenExpiresAt = 0;
let bazaarTokenRefresh: Promise<string> | null = null;

async function getBazaarAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedBazaarAccessToken && bazaarAccessTokenExpiresAt > Date.now() + 60_000) {
    return cachedBazaarAccessToken;
  }
  if (bazaarTokenRefresh) return await bazaarTokenRefresh;

  const refreshPromise: Promise<string> = (async () => {
    const form = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: env("BAZAAR_CLIENT_ID"),
      client_secret: env("BAZAAR_CLIENT_SECRET"),
      refresh_token: env("BAZAAR_REFRESH_TOKEN"),
    });
    const response = await fetch(`${BAZAAR_API_BASE}/devapi/v2/auth/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    const expiresIn = Number(data?.expires_in);
    if (!response.ok || typeof data?.access_token !== "string" || !Number.isFinite(expiresIn) || expiresIn <= 0) {
      console.error("BAZAAR_TOKEN_REFRESH_FAILED", response.status);
      throw new Error("Cafe Bazaar Developer API authorization failed");
    }
    const accessToken = data.access_token as string;
    cachedBazaarAccessToken = accessToken;
    bazaarAccessTokenExpiresAt = Date.now() + expiresIn * 1000;
    return accessToken;
  })();

  bazaarTokenRefresh = refreshPromise;
  try {
    return await refreshPromise;
  } finally {
    if (bazaarTokenRefresh === refreshPromise) bazaarTokenRefresh = null;
  }
}

type BazaarSubscriptionValidity = {
  initiationTimeMs: number;
  validUntilMs: number;
  autoRenewing: boolean;
};

async function validateBazaarSubscription(
  productId: string,
  purchaseToken: string,
): Promise<BazaarSubscriptionValidity> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const accessToken = await getBazaarAccessToken(attempt > 0);
    const url = `${BAZAAR_API_BASE}/devapi/v2/api/applications/${BAZAAR_PACKAGE_NAME}/subscriptions/${encodeURIComponent(productId)}/purchases/${encodeURIComponent(purchaseToken)}/?access_token=${encodeURIComponent(accessToken)}`;
    const response = await fetch(url, { method: "GET" });
    if (response.status === 401 && attempt === 0) {
      cachedBazaarAccessToken = null;
      bazaarAccessTokenExpiresAt = 0;
      continue;
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("BAZAAR_SUBSCRIPTION_VALIDATION_FAILED", response.status);
      throw new Error("Cafe Bazaar Developer API could not validate the subscription");
    }
    const initiationTimeMs = Number(data?.initiationTimestampMsec);
    const validUntilMs = Number(data?.validUntilTimestampMsec);
    if (
      (data?.kind && data.kind !== "androidpublisher#subscriptionPurchase") ||
      !Number.isSafeInteger(initiationTimeMs) ||
      !Number.isSafeInteger(validUntilMs) ||
      initiationTimeMs <= 0 ||
      validUntilMs <= initiationTimeMs ||
      typeof data?.autoRenewing !== "boolean"
    ) {
      throw new Error("Cafe Bazaar returned an invalid subscription validity response");
    }
    return { initiationTimeMs, validUntilMs, autoRenewing: data.autoRenewing };
  }
  throw new Error("Cafe Bazaar Developer API authorization expired");
}


async function admin(path: string, init: RequestInit = {}) {
  return fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey(),
      Authorization: `Bearer ${serviceKey()}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function userFromRequest(req: Request): Promise<{ id: string } | null> {
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const apiKey = Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!apiKey) throw new Error("Missing Supabase publishable/anon key");
  const response = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: { apikey: apiKey, Authorization: authorization },
  });
  if (!response.ok) return null;
  const user = await response.json();
  return typeof user.id === "string" ? { id: user.id } : null;
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/\s/g, "");
  const binary = atob(normalized);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function publicKeyBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s/g, "");
  return decodeBase64(base64);
}

async function verifyBazaarSignature(originalJson: string, signature: string): Promise<boolean> {
  const encodedKey = env("BAZAAR_RSA_PUBLIC_KEY");
  const key = await crypto.subtle.importKey(
    "spki",
    publicKeyBytes(encodedKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-1" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    decodeBase64(signature),
    new TextEncoder().encode(originalJson),
  );
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function createOrder(userId: string, body: Json) {
  const months = Number(body.months);
  if (![1, 3, 6, 12].includes(months)) {
    return json({ error: "دوره اشتراک معتبر نیست." }, 400);
  }

  const idempotencyKey = typeof body.idempotencyKey === "string" &&
      /^[0-9a-f-]{36}$/i.test(body.idempotencyKey)
    ? body.idempotencyKey
    : crypto.randomUUID();

  const currentSubscriptionQuery = new URLSearchParams({
    select: "plan_code,status,current_period_end,payment_provider",
    user_id: `eq.${userId}`,
    status: "in.(active,trialing)",
    limit: "1",
  });
  const currentSubscriptionResponse = await admin(`app_subscriptions?${currentSubscriptionQuery}`);
  if (!currentSubscriptionResponse.ok) throw new Error("Could not check current subscription");
  const currentSubscription = (await currentSubscriptionResponse.json())?.[0];
  const currentPeriodIsActive = currentSubscription &&
    (!currentSubscription.current_period_end || new Date(currentSubscription.current_period_end).getTime() > Date.now());
  if (currentSubscription?.plan_code === "plus" && currentPeriodIsActive) {
    return json({
      error: currentSubscription.payment_provider === "bazaar"
        ? "اشتراک کافه‌بازار شما هنوز معتبر است و تمدید آن به‌صورت خودکار انجام می‌شود."
        : "ابتدا باید دوره اشتراک فعلی شما به پایان برسد.",
    }, 409);
  }

  const periodQuery = new URLSearchParams({
    select: "duration_months,price_amount,currency,checkout_enabled,bazaar_product_id",
    plan_code: "eq.plus",
    duration_months: `eq.${months}`,
    limit: "1",
  });
  const periodResponse = await admin(`subscription_periods?${periodQuery}`);
  if (!periodResponse.ok) throw new Error("Could not load subscription period");
  const period = (await periodResponse.json())?.[0];

  if (
    !period || period.checkout_enabled !== true ||
    !Number.isSafeInteger(Number(period.price_amount)) ||
    Number(period.price_amount) < 1000 ||
    typeof period.bazaar_product_id !== "string" ||
    !/^[a-zA-Z0-9._-]{3,100}$/.test(period.bazaar_product_id)
  ) {
    return json({ error: "خرید کافه‌بازار هنوز برای این دوره فعال نشده است." }, 409);
  }

  const existingQuery = new URLSearchParams({
    select: "id,status,metadata,bazaar_purchase_token",
    user_id: `eq.${userId}`,
    idempotency_key: `eq.${idempotencyKey}`,
    payment_provider: "eq.bazaar",
    limit: "1",
  });
  const existingResponse = await admin(`subscription_orders?${existingQuery}`);
  if (!existingResponse.ok) throw new Error("Could not check existing order");
  const existing = (await existingResponse.json())?.[0];

  if (existing) {
    if (existing.metadata?.bazaar_product_id !== period.bazaar_product_id) {
      return json({ error: "کلید سفارش قبلاً برای دوره دیگری استفاده شده است." }, 409);
    }
    if (existing.status === "paid") {
      return json({ alreadyPaid: true, orderId: existing.id }, 200);
    }
    if (existing.status === "pending") {
      return json({
        orderId: existing.id,
        productId: period.bazaar_product_id,
        payload: existing.id,
        reused: true,
      });
    }
    return json({ error: "این سفارش دیگر قابل پرداخت نیست؛ دوباره تلاش کنید." }, 409);
  }

  const insertResponse = await admin("subscription_orders", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({
      user_id: userId,
      plan_code: "plus",
      duration_months: months,
      amount: Number(period.price_amount),
      currency: period.currency ?? "IRR",
      status: "pending",
      payment_provider: "bazaar",
      idempotency_key: idempotencyKey,
      metadata: {
        source: "tosan_plus",
        bazaar_product_id: period.bazaar_product_id,
      },
    }),
  });
  if (!insertResponse.ok) {
    console.error("BAZAAR_ORDER_INSERT_FAILED", insertResponse.status);
    return json({ error: "ثبت سفارش انجام نشد." }, 500);
  }
  const order = (await insertResponse.json())?.[0];
  if (!isUuid(order?.id)) throw new Error("Order insert did not return a valid id");

  return json({
    orderId: order.id,
    productId: period.bazaar_product_id,
    payload: order.id,
  });
}

async function verifyReceipt(userId: string, body: Json) {
  const receipt = body.receipt as Record<string, unknown> | undefined;
  if (!receipt || typeof receipt.originalJson !== "string" ||
      typeof receipt.dataSignature !== "string" ||
      receipt.originalJson.length > 16_384 || receipt.dataSignature.length > 4_096) {
    return json({ error: "رسید خرید ناقص یا نامعتبر است." }, 400);
  }

  let signed: SignedPurchase;
  try {
    if (!await verifyBazaarSignature(receipt.originalJson, receipt.dataSignature)) {
      return json({ error: "امضای رسید کافه‌بازار معتبر نیست." }, 400);
    }
    const parsed = JSON.parse(receipt.originalJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return json({ error: "ساختار رسید معتبر نیست." }, 400);
    }
    signed = parsed as SignedPurchase;
  } catch (error) {
    console.error("BAZAAR_SIGNATURE_CHECK_ERROR", error instanceof Error ? error.message : "unknown");
    return json({ error: "اعتبارسنجی رمزنگاری رسید انجام نشد." }, 400);
  }

  const outerFieldsMatch =
    receipt.orderId === signed.orderId &&
    receipt.purchaseToken === signed.purchaseToken &&
    receipt.payload === signed.developerPayload &&
    receipt.packageName === signed.packageName &&
    receipt.productId === signed.productId &&
    Number(receipt.purchaseTime) === Number(signed.purchaseTime);

  if (!outerFieldsMatch || !isUuid(signed.developerPayload) ||
      typeof signed.purchaseToken !== "string" || signed.purchaseToken.length < 8 ||
      signed.purchaseToken.length > 2048 ||
      typeof signed.orderId !== "string" || signed.orderId.length < 3 ||
      typeof signed.productId !== "string" ||
      signed.packageName !== "ir.tusancn.tools" ||
      !Number.isSafeInteger(Number(signed.purchaseTime))) {
    return json({ error: "اطلاعات رسید با داده‌های امضاشده مطابقت ندارد." }, 400);
  }

  const orderQuery = new URLSearchParams({
    select: "id,user_id,status,duration_months,metadata,bazaar_purchase_token,provider_order_id",
    id: `eq.${signed.developerPayload}`,
    user_id: `eq.${userId}`,
    payment_provider: "eq.bazaar",
    limit: "1",
  });
  const orderResponse = await admin(`subscription_orders?${orderQuery}`);
  if (!orderResponse.ok) throw new Error("Could not load Bazaar order");
  const order = (await orderResponse.json())?.[0];
  // Restore queries can include a valid Tosan subscription bought while the
  // user was signed into a different Tosan account. Return a structured
  // non-match so the client can continue checking other owned subscriptions.
  if (!order) {
    return json({
      ok: false,
      reason: "purchase_not_found",
      error: "سفارش متناظر با این رسید برای حساب کاربری فعلی پیدا نشد.",
    });
  }

  if (order.metadata?.bazaar_product_id !== signed.productId) {
    return json({ error: "محصول رسید با سفارش ثبت‌شده مطابقت ندارد." }, 400);
  }

  if (signed.purchaseState === 1) {
    if (!["paid", "refunded"].includes(order.status) || order.bazaar_purchase_token !== signed.purchaseToken) {
      return json({ error: "رسید بازپرداخت‌شده با خرید ثبت‌شده مطابقت ندارد." }, 409);
    }
    const revoke = await admin("rpc/revoke_bazaar_subscription", {
      method: "POST",
      body: JSON.stringify({
        p_order_id: order.id,
        p_purchase_token: signed.purchaseToken,
        p_bazaar_order_id: signed.orderId,
      }),
    });
    if (!revoke.ok) throw new Error("Could not reconcile refunded Bazaar subscription");
    return json(await revoke.json());
  }

  if (signed.purchaseState !== 0) {
    return json({ error: "وضعیت خرید کافه‌بازار قابل قبول نیست." }, 400);
  }

  let validity: BazaarSubscriptionValidity;
  try {
    validity = await validateBazaarSubscription(signed.productId, signed.purchaseToken);
  } catch (error) {
    console.error("BAZAAR_SUBSCRIPTION_API_ERROR", error instanceof Error ? error.message : "unknown");
    return json({ error: "استعلام اعتبار اشتراک از کافه‌بازار انجام نشد؛ فعال‌سازی تا تأیید نهایی متوقف ماند." }, 503);
  }

  const complete = await admin("rpc/complete_bazaar_subscription", {
    method: "POST",
    body: JSON.stringify({
      p_order_id: order.id,
      p_bazaar_order_id: signed.orderId,
      p_purchase_token: signed.purchaseToken,
      p_product_id: signed.productId,
      p_package_name: signed.packageName,
      p_purchase_time: Number(signed.purchaseTime),
      p_initiation_time: new Date(validity.initiationTimeMs).toISOString(),
      p_valid_until: new Date(validity.validUntilMs).toISOString(),
      p_auto_renewing: validity.autoRenewing,
    }),
  });
  if (!complete.ok) {
    console.error("BAZAAR_ACTIVATION_FAILED", order.id, complete.status);
    return json({ error: "رسید تأیید شد اما فعال‌سازی اشتراک کامل نشد؛ سفارش برای پیگیری محفوظ است." }, 503);
  }
  const result = await complete.json();
  if (!result?.ok) return json({ error: "تکمیل سفارش تأیید نشد.", reason: result?.reason }, 409);
  return json({
    ok: true,
    alreadyPaid: result.already_paid === true,
    renewed: result.renewed === true,
    expired: result.expired === true,
    periodEnd: result.period_end ?? null,
  });
}


async function refreshMySubscription(userId: string) {
  const subscriptionQuery = new URLSearchParams({
    select: "provider_subscription_id",
    user_id: `eq.${userId}`,
    payment_provider: "eq.bazaar",
    // Include locally expired rows: the same Bazaar purchase token can be
    // renewed after a gap, and must remain discoverable for server validation.
    status: "in.(active,trialing,expired)",
    limit: "1",
  });
  const subscriptionResponse = await admin(`app_subscriptions?${subscriptionQuery}`);
  if (!subscriptionResponse.ok) throw new Error("Could not load current Bazaar subscription");
  const subscription = (await subscriptionResponse.json())?.[0];
  if (!subscription?.provider_subscription_id) return json({ ok: true, refreshed: false });

  const orderQuery = new URLSearchParams({
    select: "id,provider_order_id,bazaar_purchase_token,metadata",
    user_id: `eq.${userId}`,
    payment_provider: "eq.bazaar",
    status: "eq.paid",
    bazaar_purchase_token: `eq.${subscription.provider_subscription_id}`,
    order: "updated_at.desc",
    limit: "1",
  });
  const orderResponse = await admin(`subscription_orders?${orderQuery}`);
  if (!orderResponse.ok) throw new Error("Could not load Bazaar subscription order");
  const order = (await orderResponse.json())?.[0];
  const productId = order?.metadata?.bazaar_product_id;
  if (!order || typeof productId !== "string" || typeof order.provider_order_id !== "string") {
    throw new Error("Bazaar subscription order metadata is incomplete");
  }

  const validity = await validateBazaarSubscription(productId, subscription.provider_subscription_id);
  const resultResponse = await admin("rpc/complete_bazaar_subscription", {
    method: "POST",
    body: JSON.stringify({
      p_order_id: order.id,
      p_bazaar_order_id: order.provider_order_id,
      p_purchase_token: subscription.provider_subscription_id,
      p_product_id: productId,
      p_package_name: BAZAAR_PACKAGE_NAME,
      p_purchase_time: Number(order.metadata?.bazaar_purchase_time),
      p_initiation_time: new Date(validity.initiationTimeMs).toISOString(),
      p_valid_until: new Date(validity.validUntilMs).toISOString(),
      p_auto_renewing: validity.autoRenewing,
    }),
  });
  if (!resultResponse.ok) throw new Error("Could not refresh Bazaar subscription entitlement");
  const result = await resultResponse.json();
  if (!result?.ok) return json({ ok: false, reason: result?.reason }, 409);
  return json({ ok: true, refreshed: true, expired: result.expired === true, periodEnd: result.period_end ?? null, autoRenewing: validity.autoRenewing });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const user = await userFromRequest(req);
    if (!user) return json({ error: "ابتدا وارد حساب کاربری شوید." }, 401);
    const body = await req.json() as Json;
    if (body.action === "create_order") return await createOrder(user.id, body);
    if (body.action === "verify_receipt") return await verifyReceipt(user.id, body);
    if (body.action === "refresh_my_subscription") return await refreshMySubscription(user.id);
    return json({ error: "عملیات پرداخت معتبر نیست." }, 400);
  } catch (error) {
    console.error("BAZAAR_PAYMENT_FUNCTION_ERROR", error instanceof Error ? error.message : "unknown");
    return json({ error: "پردازش پرداخت کافه‌بازار در حال حاضر انجام نشد." }, 500);
  }
});

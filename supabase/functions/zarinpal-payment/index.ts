const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
type Json = Record<string, unknown>;
const json = (body: Json, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });
function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing Edge Function secret: ${name}`);
  return value;
}
const supabaseUrl = () => env("SUPABASE_URL").replace(/\/$/, "");
const serviceKey = () => env("SUPABASE_SERVICE_ROLE_KEY");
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
async function userFromRequest(req: Request): Promise<{id:string}|null> {
  const authorization=req.headers.get("Authorization");
  if(!authorization?.startsWith("Bearer "))return null;
  const anon=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if(!anon)throw new Error("Missing SUPABASE_ANON_KEY");
  const response=await fetch(`${supabaseUrl()}/auth/v1/user`,{headers:{apikey:anon,Authorization:authorization}});
  if(!response.ok)return null;
  const user=await response.json();
  return typeof user.id==="string"?{id:user.id}:null;
}
const sandbox=()=>Deno.env.get("ZARINPAL_SANDBOX")==="true";
const apiBase=()=>sandbox()?"https://sandbox.zarinpal.com":"https://payment.zarinpal.com";
const startPay=(authority:string)=>`${sandbox()?"https://sandbox.zarinpal.com":"https://www.zarinpal.com"}/pg/StartPay/${encodeURIComponent(authority)}`;
const callbackUrl=()=>`${supabaseUrl()}/functions/v1/zarinpal-payment`;
const resultUrl=(status:string)=>`${env("APP_SITE_URL").replace(/\/$/,"")}/subscription?payment=${encodeURIComponent(status)}`;
async function createOrder(req:Request){
  const user=await userFromRequest(req);
  if(!user)return json({error:"ابتدا وارد حساب کاربری شوید."},401);
  const body=await req.json() as Json;
  const months=Number(body.months);
  if(![1,3,6,12].includes(months))return json({error:"دوره اشتراک معتبر نیست."},400);
  const idempotencyKey=typeof body.idempotencyKey==="string"&&/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)?body.idempotencyKey:crypto.randomUUID();
  const existingQuery=new URLSearchParams({select:"id,provider_order_id,status,duration_months,payment_provider",user_id:"eq."+user.id,idempotency_key:"eq."+idempotencyKey,limit:"1"});
  const existingResponse=await admin("subscription_orders?"+existingQuery);
  if(!existingResponse.ok)throw new Error("Could not check existing order");
  const existing=(await existingResponse.json())?.[0];
  if(existing){
    if(existing.payment_provider!=="zarinpal")return json({error:"این کلید سفارش قبلاً برای روش پرداخت دیگری استفاده شده است."},409);
    if(Number(existing.duration_months)!==months)return json({error:"این کلید قبلاً برای دوره اشتراک دیگری استفاده شده است."},409);
    if(existing.status==="paid")return json({alreadyPaid:true,orderId:existing.id});
    if(existing.status==="pending"){
      if(typeof existing.provider_order_id==="string"&&existing.provider_order_id.length>0){
        return json({paymentUrl:startPay(existing.provider_order_id),orderId:existing.id,reused:true});
      }
      return json({error:"درخواست پرداخت این سفارش در حال آماده‌سازی است؛ کمی بعد دوباره تلاش کنید.",orderId:existing.id},409);
    }
    return json({error:"این تلاش پرداخت ناموفق یا منقضی شده است؛ برای تلاش جدید دوباره دکمه خرید را بزنید."},409);
  }

  const currentSubscriptionQuery=new URLSearchParams({select:"plan_code,status,current_period_end,payment_provider",user_id:"eq."+user.id,status:"in.(active,trialing)",limit:"1"});
  const currentSubscriptionResponse=await admin("app_subscriptions?"+currentSubscriptionQuery);
  if(!currentSubscriptionResponse.ok)throw new Error("Could not check current subscription");
  const currentSubscription=(await currentSubscriptionResponse.json())?.[0];
  const currentPeriodIsActive=currentSubscription&&(!currentSubscription.current_period_end||new Date(currentSubscription.current_period_end).getTime()>Date.now());
  if(currentSubscription?.plan_code==="plus"&&currentPeriodIsActive){
    return json({error:currentSubscription.payment_provider==="bazaar"?"اشتراک کافه‌بازار شما هنوز معتبر است و تمدید آن به‌صورت خودکار انجام می‌شود.":"اشتراک توسن پلاس شما هنوز معتبر است؛ پس از پایان دوره فعلی می‌توانید خرید جدید انجام دهید."},409);
  }

  const merchant=env("ZARINPAL_MERCHANT_ID");
  const query=new URLSearchParams({select:"duration_months,price_amount,currency,checkout_enabled",plan_code:"eq.plus",duration_months:"eq."+months,limit:"1"});
  const periodResponse=await admin("subscription_periods?"+query);
  if(!periodResponse.ok)throw new Error("Could not load subscription period");
  const periods=await periodResponse.json();
  const period=periods?.[0];
  if(!period||period.checkout_enabled!==true||!Number.isSafeInteger(Number(period.price_amount))||Number(period.price_amount)<1000){
    return json({error:"خرید آنلاین هنوز برای این دوره فعال نشده است."},409);
  }
  const insertResponse=await admin("subscription_orders",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({
    user_id:user.id,plan_code:"plus",duration_months:months,amount:Number(period.price_amount),currency:"IRR",
    status:"pending",payment_provider:"zarinpal",idempotency_key:idempotencyKey,metadata:{source:"tosan_plus"}
  })});
  if(!insertResponse.ok){console.error("ZARINPAL_ORDER_INSERT_FAILED",insertResponse.status);return json({error:"ثبت سفارش انجام نشد."},500);}
  const order=(await insertResponse.json())?.[0];
  if(!order?.id)throw new Error("Order insert did not return an id");
  const requestResponse=await fetch(apiBase()+"/pg/v4/payment/request.json",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({
    merchant_id:merchant,amount:Number(period.price_amount),currency:"IRR",
    description:"اشتراک توسن پلاس - "+months+" ماهه",
    callback_url:callbackUrl(),
    metadata:{order_id:order.id}
  })});
  const gateway=await requestResponse.json().catch(()=>null);
  const authority=gateway?.data?.authority;
  if(!requestResponse.ok||gateway?.data?.code!==100||typeof authority!=="string"){
    await admin("subscription_orders?id=eq."+order.id,{method:"PATCH",body:JSON.stringify({status:"failed",metadata:{source:"tosan_plus",gateway_code:gateway?.data?.code??null}})});
    console.error("ZARINPAL_REQUEST_FAILED",requestResponse.status,gateway?.data?.code);
    return json({error:"درخواست پرداخت از زرین‌پال پذیرفته نشد."},502);
  }
  const update=await admin("subscription_orders?id=eq."+order.id,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({provider_order_id:authority})});
  if(!update.ok)throw new Error("Could not attach payment authority to order");
  return json({paymentUrl:startPay(authority),orderId:order.id});
}
async function callback(req:Request){
  const url=new URL(req.url);
  const authority=url.searchParams.get("Authority")??"";
  const status=url.searchParams.get("Status")??"";
  if(!authority||authority.length>64)return Response.redirect(resultUrl("failed"),303);
  const query=new URLSearchParams({select:"id,user_id,amount,status,provider_order_id",payment_provider:"eq.zarinpal",provider_order_id:"eq."+authority,limit:"1"});
  const orderResponse=await admin("subscription_orders?"+query);
  if(!orderResponse.ok)throw new Error("Could not load payment order");
  const order=(await orderResponse.json())?.[0];
  if(!order)return Response.redirect(resultUrl("not-found"),303);
  if(order.status==="paid")return Response.redirect(resultUrl("success"),303);
  if(order.status!=="pending")return Response.redirect(resultUrl("failed"),303);
  if(status!=="OK"){
    await admin("subscription_orders?id=eq."+order.id+"&status=eq.pending",{method:"PATCH",body:JSON.stringify({status:"failed"})});
    return Response.redirect(resultUrl("cancelled"),303);
  }
  const verifyResponse=await fetch(apiBase()+"/pg/v4/payment/verify.json",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({
    merchant_id:env("ZARINPAL_MERCHANT_ID"),amount:Number(order.amount),authority
  })});
  const verification=await verifyResponse.json().catch(()=>null);
  const code=Number(verification?.data?.code);
  const refId=verification?.data?.ref_id;
  if(!verifyResponse.ok||![100,101].includes(code)||refId===undefined||refId===null||String(refId).trim().length===0||String(refId).length>128){
    console.error("ZARINPAL_VERIFY_FAILED",order.id,verification?.data?.code);
    await admin("subscription_orders?id=eq."+order.id+"&status=eq.pending",{method:"PATCH",body:JSON.stringify({status:"failed",metadata:{verification_code:Number.isFinite(code)?code:null}})});
    return Response.redirect(resultUrl("verification-failed"),303);
  }
  const complete=await admin("rpc/complete_zarinpal_subscription",{method:"POST",body:JSON.stringify({p_order_id:order.id,p_authority:authority,p_ref_id:String(refId)})});
  if(!complete.ok){console.error("ZARINPAL_ACTIVATION_FAILED",order.id,complete.status);return Response.redirect(resultUrl("activation-pending"),303);}
  const result=await complete.json();
  return Response.redirect(result?.ok?resultUrl("success"):resultUrl("activation-pending"),303);
}
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
  try{
    if(req.method==="GET")return await callback(req);
    if(req.method==="POST")return await createOrder(req);
    return json({error:"Method not allowed"},405);
  }catch(error){
    console.error("ZARINPAL_FUNCTION_ERROR",error instanceof Error?error.message:"unknown");
    return json({error:"پردازش پرداخت در حال حاضر انجام نشد؛ تنظیمات درگاه و سرویس را بررسی کنید."},500);
  }
});

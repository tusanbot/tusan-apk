const corsHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8"};
const json=(data:Record<string,unknown>,status=200)=>new Response(JSON.stringify(data),{status,headers:corsHeaders});
const env=(key:string)=>{const v=Deno.env.get(key);if(!v)throw new Error("Missing secret "+key);return v;};
async function userFromRequest(req:Request){const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return null;const key=Deno.env.get("SUPABASE_ANON_KEY")??Deno.env.get("SUPABASE_PUBLISHABLE_KEY")??"";const r=await fetch(env("SUPABASE_URL")+"/auth/v1/user",{headers:{apikey:key,Authorization:auth}});if(!r.ok)return null;const u=await r.json();return typeof u.id==="string"?u:null;}
async function db(path:string,init:RequestInit={}){const key=env("SUPABASE_SERVICE_ROLE_KEY");return fetch(env("SUPABASE_URL")+"/rest/v1/"+path,{...init,headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",...(init.headers??{})}});}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const user=await userFromRequest(req);if(!user)return json({error:"برای ادامه وارد حساب شوید."},401);
  const body=await req.json().catch(()=>({})) as Record<string,unknown>;const action=typeof body.action==="string"?body.action:"";const isAdmin=user.app_metadata?.role==="admin";
  if(action==="publish"){
   if(!isAdmin)return json({error:"دسترسی مدیر برای ارسال اعلان لازم است."},403);
   const title=typeof body.title==="string"?body.title.trim():"";const message=typeof body.body==="string"?body.body.trim():"";const target=typeof body.targetUserId==="string"?body.targetUserId.trim():"";
   if(!title||title.length>120||!message||message.length>4000)return json({error:"عنوان و متن پیام را کامل و در محدوده مجاز وارد کنید."},400);
   if(target&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target))return json({error:"شناسه کاربر معتبر نیست."},400);
   const r=await db("app_announcements",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({title,body:message,target_user_id:target||null,created_by:user.id,published_at:new Date().toISOString()})});
   const data=await r.json().catch(()=>null);if(!r.ok)return json({error:"ثبت اعلان در پایگاه داده انجام نشد."},502);return json({ok:true,announcement:Array.isArray(data)?data[0]:data});
  }
  if(action==="list"){
   const filter=isAdmin?"published_at=not.is.null":"or=(target_user_id.is.null,target_user_id.eq."+user.id+")&published_at=not.is.null";
   const r=await db("app_announcements?select=id,title,body,target_user_id,created_at,published_at&"+filter+"&order=published_at.desc&limit=50");if(!r.ok)return json({error:"دریافت اعلان‌ها انجام نشد."},502);
   const items=await r.json();const reads=await db("app_notification_reads?select=announcement_id&user_id=eq."+user.id);const readRows=reads.ok?await reads.json():[];
   return json({items,readIds:Array.isArray(readRows)?readRows.map((x:Record<string,unknown>)=>x.announcement_id):[],isAdmin});
  }
  if(action==="read"){
   const announcementId=typeof body.announcementId==="string"?body.announcementId:"";if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(announcementId))return json({error:"شناسه اعلان معتبر نیست."},400);
   const r=await db("app_notification_reads?on_conflict=announcement_id,user_id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({announcement_id:announcementId,user_id:user.id})});if(!r.ok)return json({error:"ثبت وضعیت خوانده‌شدن انجام نشد."},502);return json({ok:true});
  }
  return json({error:"عملیات ناشناخته است."},400);
 }catch(e){return json({error:e instanceof Error?e.message:"خطای داخلی اعلان‌ها."},500);}
});
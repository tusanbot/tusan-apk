-- Central feature gates and independent daily/monthly quota ledger.
create table if not exists public.tool_quota_rules(
 feature_code text not null, metric_code text not null,
 free_access boolean not null default true, free_daily_limit integer, free_monthly_limit integer,
 plus_access boolean not null default true, plus_daily_limit integer, plus_monthly_limit integer,
 description text not null default '', updated_at timestamptz not null default now(),
 primary key(feature_code,metric_code),
 check(free_daily_limit is null or free_daily_limit>=0),check(free_monthly_limit is null or free_monthly_limit>=0),
 check(plus_daily_limit is null or plus_daily_limit>=0),check(plus_monthly_limit is null or plus_monthly_limit>=0)
);
create table if not exists public.app_usage_quota_counters(
 user_id uuid not null references auth.users(id) on delete cascade,feature_code text not null,metric_code text not null,
 period_kind text not null check(period_kind in('daily','monthly')),period_start timestamptz not null,period_end timestamptz not null,
 usage_count integer not null default 0 check(usage_count>=0),updated_at timestamptz not null default now(),
 primary key(user_id,feature_code,metric_code,period_kind,period_start)
);
create index if not exists app_usage_quota_counters_user_idx on public.app_usage_quota_counters(user_id,updated_at desc);
create table if not exists public.tool_feature_access(
 feature_code text primary key,free_enabled boolean not null default true,plus_enabled boolean not null default true,
 description text not null default '',updated_at timestamptz not null default now()
);
alter table public.tool_quota_rules enable row level security;
alter table public.app_usage_quota_counters enable row level security;
alter table public.tool_feature_access enable row level security;
revoke all on public.tool_quota_rules,public.tool_feature_access from public,anon,authenticated;
grant select on public.tool_quota_rules,public.tool_feature_access to anon,authenticated;
create policy "Public can read quota rules" on public.tool_quota_rules for select to anon,authenticated using(true);
create policy "Public can read tool feature access" on public.tool_feature_access for select to anon,authenticated using(true);
revoke all on public.app_usage_quota_counters from public,anon,authenticated;
grant select on public.app_usage_quota_counters to authenticated;
grant all on public.app_usage_quota_counters to service_role;
create policy "Users can read own quota counters" on public.app_usage_quota_counters for select to authenticated using((select auth.uid())=user_id);

insert into public.tool_quota_rules(feature_code,metric_code,free_access,free_daily_limit,free_monthly_limit,plus_access,plus_daily_limit,plus_monthly_limit,description) values
('invoice-builder','invoices',true,3,30,true,null,null,'فاکتور در روز و ماه'),
('pdf-to-word','files',true,2,20,true,null,null,'تعداد فایل تبدیل‌شده'),
('pdf-to-word','pages',true,100,500,true,null,null,'تعداد صفحات تبدیل‌شده'),
('image-pdf-to-text','files',true,3,30,true,null,null,'تعداد فایل OCR'),
('image-pdf-to-text','pages',true,30,200,true,null,null,'تعداد صفحات OCR'),
('image-manager','images',true,10,150,true,null,null,'تعداد تصاویر پردازش‌شده'),
('video-manager','files',true,2,15,true,null,null,'تعداد فایل ویدیو'),
('video-manager','minutes',true,10,60,true,null,null,'دقایق ویدیوی پردازش‌شده'),
('pdf-scan-enhancer','files',true,3,30,true,null,null,'تعداد فایل اسکن'),
('pdf-scan-enhancer','pages',true,30,200,true,null,null,'صفحات اسکن‌شده'),
('pdf-merge','operations',true,3,30,true,null,null,'عملیات ادغام'),
('pdf-split','operations',true,3,30,true,null,null,'عملیات تقسیم'),
('pdf-compress','files',true,3,30,true,null,null,'فایل‌های فشرده‌شده'),
('pdf-to-image','files',true,3,30,true,null,null,'فایل‌های تبدیل‌شده'),
('image-to-pdf','operations',true,5,50,true,null,null,'عملیات ساخت PDF'),
('word-to-pdf','files',true,3,30,true,null,null,'فایل‌های تبدیل‌شده'),
('qr-code-generator','codes',true,20,300,true,null,null,'تعداد کد QR')
on conflict(feature_code,metric_code) do update set free_access=excluded.free_access,free_daily_limit=excluded.free_daily_limit,free_monthly_limit=excluded.free_monthly_limit,plus_access=excluded.plus_access,plus_daily_limit=excluded.plus_daily_limit,plus_monthly_limit=excluded.plus_monthly_limit,description=excluded.description,updated_at=now();

insert into public.tool_feature_access(feature_code,free_enabled,plus_enabled,description) values
('invoice.remove_watermark',false,true,'حذف واترمارک فاکتور'),
('invoice.branding',false,true,'لوگو، مهر و امضای اختصاصی فاکتور'),
('invoice.saved_profiles',false,true,'ذخیره پروفایل فروشنده و مشتری'),
('pdf-to-word.font_controls',false,true,'انتخاب فونت و تنظیمات تایپوگرافی'),
('pdf-to-word.table_reconstruction',false,true,'بازسازی جدول‌ها'),
('pdf-to-word.advanced_layout',false,true,'تنظیمات پیشرفته چیدمان'),
('resume.premium_templates',false,true,'قالب‌های حرفه‌ای رزومه'),
('resume.export_docx',false,true,'خروجی DOCX رزومه'),
('forms.saved_templates',false,true,'ذخیره الگوهای فرم'),
('forms.advanced_export',false,true,'خروجی پیشرفته فرم'),
('pdf.batch_processing',false,true,'پردازش گروهی PDF'),
('pdf.advanced_export',false,true,'تنظیمات پیشرفته خروجی PDF'),
('scan.batch_processing',false,true,'پردازش گروهی صفحات اسکن'),
('scan.advanced_cleanup',false,true,'پاک‌سازی پیشرفته اسکن'),
('image.batch_processing',false,true,'پردازش گروهی تصاویر'),
('image.custom_watermark',false,true,'واترمارک اختصاصی تصاویر'),
('video.advanced_profiles',false,true,'پروفایل‌های پیشرفته ویدیو'),
('qr.branding',false,true,'رنگ، قاب و لوگوی اختصاصی QR'),
('qr.batch_generation',false,true,'تولید گروهی QR')
on conflict(feature_code) do update set free_enabled=excluded.free_enabled,plus_enabled=excluded.plus_enabled,description=excluded.description,updated_at=now();

create or replace function public.check_tool_feature_access(p_feature_code text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();v_plan text:='free';v_free boolean;v_plus boolean;v_desc text;
begin
 if v_user is not null then
  select s.plan_code into v_plan from public.app_subscriptions s where s.user_id=v_user and s.status in('active','trialing') and(s.current_period_end is null or s.current_period_end>now()) limit 1;
  if v_plan is null then v_plan:='free';end if;
 end if;
 select free_enabled,plus_enabled,description into v_free,v_plus,v_desc from public.tool_feature_access where feature_code=p_feature_code;
 if not found then return jsonb_build_object('allowed',true,'tracked',false,'plan_code',v_plan);end if;
 return jsonb_build_object('allowed',case when v_plan='plus' then v_plus else v_free end,'plan_code',v_plan,'feature_code',p_feature_code,'description',v_desc,'required_plan','plus');
end;$$;

create or replace function public.consume_tool_usage(p_feature_code text,p_metric_code text default 'operations',p_units integer default 1)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_user uuid:=auth.uid();v_plan text:='free';v_rule public.tool_quota_rules%rowtype;v_access boolean;
 v_daily_limit integer;v_monthly_limit integer;v_daily_used integer:=0;v_monthly_used integer:=0;
 v_day timestamptz:=date_trunc('day',now());v_month timestamptz:=date_trunc('month',now());v_retry timestamptz;
begin
 if v_user is null then return jsonb_build_object('allowed',false,'reason','authentication_required');end if;
 if p_feature_code is null or length(p_feature_code)>120 or p_metric_code is null or length(p_metric_code)>40 or p_units is null or p_units<1 or p_units>100000 then return jsonb_build_object('allowed',false,'reason','invalid_usage_request');end if;
 if p_feature_code like 'ai-%' or p_feature_code in('speech-to-text','text-to-speech-ai') then return jsonb_build_object('allowed',true,'tracked',false,'reason','personal_api_key_exempt','plan_code','free');end if;
 select s.plan_code into v_plan from public.app_subscriptions s where s.user_id=v_user and s.status in('active','trialing') and(s.current_period_end is null or s.current_period_end>now()) limit 1;
 if v_plan is null then v_plan:='free';end if;
 select * into v_rule from public.tool_quota_rules where feature_code=p_feature_code and metric_code=p_metric_code;
 if not found then return jsonb_build_object('allowed',true,'tracked',false,'plan_code',v_plan,'reason','no_quota_rule');end if;
 if v_plan='plus' then v_access:=v_rule.plus_access;v_daily_limit:=v_rule.plus_daily_limit;v_monthly_limit:=v_rule.plus_monthly_limit;else v_access:=v_rule.free_access;v_daily_limit:=v_rule.free_daily_limit;v_monthly_limit:=v_rule.free_monthly_limit;end if;
 if not v_access then return jsonb_build_object('allowed',false,'reason','plan_required','required_plan','plus','plan_code',v_plan);end if;
 perform pg_advisory_xact_lock(hashtextextended(v_user::text||':'||p_feature_code||':'||p_metric_code,0));
 if v_daily_limit is not null then select usage_count into v_daily_used from public.app_usage_quota_counters where user_id=v_user and feature_code=p_feature_code and metric_code=p_metric_code and period_kind='daily' and period_start=v_day;v_daily_used:=coalesce(v_daily_used,0);end if;
 if v_monthly_limit is not null then select usage_count into v_monthly_used from public.app_usage_quota_counters where user_id=v_user and feature_code=p_feature_code and metric_code=p_metric_code and period_kind='monthly' and period_start=v_month;v_monthly_used:=coalesce(v_monthly_used,0);end if;
 if (v_daily_limit is not null and v_daily_used+p_units>v_daily_limit) or (v_monthly_limit is not null and v_monthly_used+p_units>v_monthly_limit) then
  v_retry:=case when v_daily_limit is not null and v_daily_used+p_units>v_daily_limit then v_day+interval '1 day' else v_month+interval '1 month' end;
  insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed,usage_count) values(v_user,p_feature_code,v_plan,false,greatest(v_daily_used,v_monthly_used));
  return jsonb_build_object('allowed',false,'reason','quota_exceeded','plan_code',v_plan,'daily_limit',v_daily_limit,'daily_used',v_daily_used,'monthly_limit',v_monthly_limit,'monthly_used',v_monthly_used,'retry_at',v_retry);
 end if;
 if v_daily_limit is not null then insert into public.app_usage_quota_counters(user_id,feature_code,metric_code,period_kind,period_start,period_end,usage_count) values(v_user,p_feature_code,p_metric_code,'daily',v_day,v_day+interval '1 day',p_units) on conflict(user_id,feature_code,metric_code,period_kind,period_start) do update set usage_count=public.app_usage_quota_counters.usage_count+excluded.usage_count,updated_at=now();end if;
 if v_monthly_limit is not null then insert into public.app_usage_quota_counters(user_id,feature_code,metric_code,period_kind,period_start,period_end,usage_count) values(v_user,p_feature_code,p_metric_code,'monthly',v_month,v_month+interval '1 month',p_units) on conflict(user_id,feature_code,metric_code,period_kind,period_start) do update set usage_count=public.app_usage_quota_counters.usage_count+excluded.usage_count,updated_at=now();end if;
 insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed,usage_count) values(v_user,p_feature_code,v_plan,true,greatest(v_daily_used,v_monthly_used)+p_units);
 return jsonb_build_object('allowed',true,'tracked',true,'plan_code',v_plan,'daily_limit',v_daily_limit,'daily_used',case when v_daily_limit is null then null else v_daily_used+p_units end,'daily_remaining',case when v_daily_limit is null then null else greatest(0,v_daily_limit-v_daily_used-p_units) end,'monthly_limit',v_monthly_limit,'monthly_used',case when v_monthly_limit is null then null else v_monthly_used+p_units end,'monthly_remaining',case when v_monthly_limit is null then null else greatest(0,v_monthly_limit-v_monthly_used-p_units) end);
end;$$;
create or replace function public.consume_tool_usage(p_feature_code text)
returns jsonb language sql security definer set search_path=public as $$ select public.consume_tool_usage(p_feature_code,'operations',1); $$;
revoke all on function public.check_tool_feature_access(text) from public,anon;
grant execute on function public.check_tool_feature_access(text) to authenticated;
revoke all on function public.consume_tool_usage(text) from public,anon;
revoke all on function public.consume_tool_usage(text,text,integer) from public,anon;
grant execute on function public.consume_tool_usage(text) to authenticated;
grant execute on function public.consume_tool_usage(text,text,integer) to authenticated;

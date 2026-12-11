-- Use the user's primary app calendar (Asia/Tehran) for daily/monthly quota boundaries.
create or replace function public.consume_tool_usage(p_feature_code text,p_metric_code text default 'operations',p_units integer default 1)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_user uuid:=auth.uid();v_plan text:='free';v_rule public.tool_quota_rules%rowtype;v_access boolean;
 v_daily_limit integer;v_monthly_limit integer;v_daily_used integer:=0;v_monthly_used integer:=0;
 v_day timestamptz:=date_trunc('day',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';
 v_month timestamptz:=date_trunc('month',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';v_retry timestamptz;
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
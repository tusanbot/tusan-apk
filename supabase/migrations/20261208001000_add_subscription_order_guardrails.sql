alter table public.subscription_orders drop constraint if exists subscription_orders_plan_code_check;
alter table public.subscription_orders add constraint subscription_orders_plan_code_check check(plan_code='plus');

create or replace function public.consume_tool_usage(p_feature_code text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_user uuid:=auth.uid();v_plan text:='free';v_rule public.tool_access_rules%rowtype;
 v_limit integer;v_access boolean;v_start timestamptz;v_end timestamptz;v_count integer;
begin
 if v_user is null then return jsonb_build_object('allowed',false,'reason','authentication_required');end if;
 if p_feature_code is null or length(p_feature_code)>120 then return jsonb_build_object('allowed',false,'reason','invalid_feature');end if;
 select s.plan_code into v_plan from public.app_subscriptions s where s.user_id=v_user and s.status in('active','trialing') and(s.current_period_end is null or s.current_period_end>now()) limit 1;
 if v_plan is null then v_plan:='free';end if;
 select * into v_rule from public.tool_access_rules where feature_code=p_feature_code;
 if not found then return jsonb_build_object('allowed',true,'tracked',false,'plan_code',v_plan);end if;
 if v_plan='plus' then v_access:=v_rule.plus_access;v_limit:=v_rule.plus_limit;else v_access:=v_rule.free_access;v_limit:=v_rule.free_limit;end if;
 if not v_access then
  insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed) values(v_user,p_feature_code,v_plan,false);
  return jsonb_build_object('allowed',false,'reason','plan_required','required_plan','plus','plan_code',v_plan);
 end if;
 if v_rule.reset_period='daily' then v_start:=date_trunc('day',now());v_end:=v_start+interval '1 day';
 elsif v_rule.reset_period='lifetime' then v_start:='epoch'::timestamptz;v_end:=null;
 else v_start:=date_trunc('month',now());v_end:=v_start+interval '1 month';end if;
 if v_limit=0 then
  select usage_count into v_count from public.app_usage_counters where user_id=v_user and feature_code=p_feature_code and period_start=v_start;
  insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed,usage_count) values(v_user,p_feature_code,v_plan,false,coalesce(v_count,0));
  return jsonb_build_object('allowed',false,'reason','quota_exceeded','limit',0,'used',coalesce(v_count,0),'plan_code',v_plan);
 end if;
 insert into public.app_usage_counters(user_id,feature_code,period_start,period_end,usage_count) values(v_user,p_feature_code,v_start,v_end,1)
 on conflict(user_id,feature_code,period_start) do update set usage_count=public.app_usage_counters.usage_count+1,updated_at=now()
 where v_limit is null or public.app_usage_counters.usage_count<v_limit returning usage_count into v_count;
 if v_count is null then
  select usage_count into v_count from public.app_usage_counters where user_id=v_user and feature_code=p_feature_code and period_start=v_start;
  insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed,usage_count) values(v_user,p_feature_code,v_plan,false,v_count);
  return jsonb_build_object('allowed',false,'reason','quota_exceeded','limit',v_limit,'used',v_count,'plan_code',v_plan);
 end if;
 insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed,usage_count) values(v_user,p_feature_code,v_plan,true,v_count);
 return jsonb_build_object('allowed',true,'tracked',true,'limit',v_limit,'used',v_count,'remaining',case when v_limit is null then null else greatest(v_limit-v_count,0) end,'plan_code',v_plan);
end;$$;
comment on function public.consume_tool_usage(text) is 'Atomic quota enforcement. Limits are read from tool_access_rules and cannot be supplied by the client.';
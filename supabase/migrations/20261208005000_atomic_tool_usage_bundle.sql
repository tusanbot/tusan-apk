-- Bundle multiple quota metrics into one atomic successful-operation charge.
create or replace function public.consume_tool_usage_bundle(p_feature_code text, p_metrics jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_plan text := 'free';
  v_item jsonb;
  v_metric text;
  v_units integer;
  v_rule public.tool_quota_rules%rowtype;
  v_access boolean;
  v_daily_limit integer;
  v_monthly_limit integer;
  v_daily_used integer;
  v_monthly_used integer;
  v_day timestamptz := date_trunc('day', now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';
  v_tracked boolean := false;
begin
  if v_user is null then return jsonb_build_object('allowed', false, 'reason', 'authentication_required'); end if;
  if p_feature_code is null or length(p_feature_code) > 120 or p_metrics is null
     or jsonb_typeof(p_metrics) is distinct from 'array'
     or jsonb_array_length(p_metrics) < 1 or jsonb_array_length(p_metrics) > 8 then
    return jsonb_build_object('allowed', false, 'reason', 'invalid_usage_request');
  end if;
  if exists (select 1 from jsonb_array_elements(p_metrics) as e(value)
             group by value->>'metric_code' having count(*) > 1) then
    return jsonb_build_object('allowed', false, 'reason', 'duplicate_metric');
  end if;
  if p_feature_code like 'ai-%' or p_feature_code like '%-ai' or p_feature_code = 'speech-to-text' then
    return jsonb_build_object('allowed', true, 'tracked', false, 'reason', 'personal_api_key_exempt', 'plan_code', 'free');
  end if;
  select s.plan_code into v_plan from public.app_subscriptions s
  where s.user_id = v_user and s.status in ('active', 'trialing')
    and (s.current_period_end is null or s.current_period_end > now()) limit 1;
  if v_plan is null then v_plan := 'free'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || ':' || p_feature_code, 0));

  for v_item in select value from jsonb_array_elements(p_metrics)
  loop
    v_metric := v_item->>'metric_code';
    begin v_units := (v_item->>'units')::integer;
    exception when others then return jsonb_build_object('allowed', false, 'reason', 'invalid_usage_request'); end;
    if v_metric is null or length(v_metric) > 40 or v_units is null or v_units < 1 or v_units > 100000 then
      return jsonb_build_object('allowed', false, 'reason', 'invalid_usage_request');
    end if;
    select * into v_rule from public.tool_quota_rules where feature_code = p_feature_code and metric_code = v_metric;
    if not found then continue; end if;
    v_tracked := true;
    if v_plan = 'plus' then
      v_access := v_rule.plus_access; v_daily_limit := v_rule.plus_daily_limit; v_monthly_limit := v_rule.plus_monthly_limit;
    else
      v_access := v_rule.free_access; v_daily_limit := v_rule.free_daily_limit; v_monthly_limit := v_rule.free_monthly_limit;
    end if;
    if not v_access then return jsonb_build_object('allowed', false, 'reason', 'plan_required', 'required_plan', 'plus', 'plan_code', v_plan); end if;
    v_daily_used := 0; v_monthly_used := 0;
    if v_daily_limit is not null then
      select usage_count into v_daily_used from public.app_usage_quota_counters
      where user_id = v_user and feature_code = p_feature_code and metric_code = v_metric and period_kind = 'daily' and period_start = v_day;
      v_daily_used := coalesce(v_daily_used, 0);
    end if;
    if v_monthly_limit is not null then
      select usage_count into v_monthly_used from public.app_usage_quota_counters
      where user_id = v_user and feature_code = p_feature_code and metric_code = v_metric and period_kind = 'monthly' and period_start = v_month;
      v_monthly_used := coalesce(v_monthly_used, 0);
    end if;
    if (v_daily_limit is not null and v_daily_used + v_units > v_daily_limit)
       or (v_monthly_limit is not null and v_monthly_used + v_units > v_monthly_limit) then
      insert into public.app_usage_events(user_id, feature_code, subscription_plan, allowed, usage_count)
      values (v_user, p_feature_code, v_plan, false, greatest(v_daily_used, v_monthly_used));
      return jsonb_build_object('allowed', false, 'reason', 'quota_exceeded', 'plan_code', v_plan,
        'metric_code', v_metric, 'daily_limit', v_daily_limit, 'daily_used', v_daily_used,
        'monthly_limit', v_monthly_limit, 'monthly_used', v_monthly_used);
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(p_metrics)
  loop
    v_metric := v_item->>'metric_code'; v_units := (v_item->>'units')::integer;
    select * into v_rule from public.tool_quota_rules where feature_code = p_feature_code and metric_code = v_metric;
    if not found then continue; end if;
    if v_rule.free_daily_limit is not null or v_rule.plus_daily_limit is not null then
      insert into public.app_usage_quota_counters(user_id, feature_code, metric_code, period_kind, period_start, period_end, usage_count)
      values (v_user, p_feature_code, v_metric, 'daily', v_day, v_day + interval '1 day', v_units)
      on conflict (user_id, feature_code, metric_code, period_kind, period_start)
      do update set usage_count = public.app_usage_quota_counters.usage_count + excluded.usage_count, updated_at = now();
    end if;
    if v_rule.free_monthly_limit is not null or v_rule.plus_monthly_limit is not null then
      insert into public.app_usage_quota_counters(user_id, feature_code, metric_code, period_kind, period_start, period_end, usage_count)
      values (v_user, p_feature_code, v_metric, 'monthly', v_month, v_month + interval '1 month', v_units)
      on conflict (user_id, feature_code, metric_code, period_kind, period_start)
      do update set usage_count = public.app_usage_quota_counters.usage_count + excluded.usage_count, updated_at = now();
    end if;
  end loop;
  insert into public.app_usage_events(user_id, feature_code, subscription_plan, allowed, usage_count)
  values (v_user, p_feature_code, v_plan, true,
    (select coalesce(sum((e.value->>'units')::integer), 0) from jsonb_array_elements(p_metrics) as e(value)));
  return jsonb_build_object('allowed', true, 'tracked', v_tracked, 'plan_code', v_plan);
end;
$$;

drop function if exists public.consume_tool_usage(text, text, integer);

create or replace function public.consume_tool_usage(p_feature_code text, p_metric_code text, p_units integer)
returns jsonb language sql security definer set search_path = public as $$
  select public.consume_tool_usage_bundle(p_feature_code, jsonb_build_array(jsonb_build_object('metric_code', p_metric_code, 'units', p_units)));
$$;
create or replace function public.consume_tool_usage(p_feature_code text)
returns jsonb language sql security definer set search_path = public as $$
  select public.consume_tool_usage_bundle(p_feature_code, jsonb_build_array(jsonb_build_object('metric_code', 'operations', 'units', 1)));
$$;
revoke all on function public.consume_tool_usage_bundle(text, jsonb) from public, anon;
grant execute on function public.consume_tool_usage_bundle(text, jsonb) to authenticated;

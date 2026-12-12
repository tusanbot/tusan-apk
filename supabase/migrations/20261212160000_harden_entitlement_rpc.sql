-- Security hardening: expose only non-sensitive subscription fields to the owning user.
-- provider_subscription_id may contain a Cafe Bazaar purchase token and must never
-- be serialized into a client-facing entitlement response.
create or replace function public.get_my_entitlements()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
  v_plan text := 'free';
  v_entitlements jsonb := '{"ads_free":false,"tools":{}}'::jsonb;
  v_subscription jsonb := null;
  v_subscription_row record;
begin
  if v_user is null then
    return jsonb_build_object(
      'authenticated', false,
      'plan_code', 'free',
      'plan_title', 'رایگان',
      'ads_free', false,
      'entitlements', v_entitlements,
      'subscription', null
    );
  end if;

  select
    s.plan_code,
    s.status,
    s.current_period_start,
    s.current_period_end,
    s.period_months,
    s.cancel_at_period_end,
    s.payment_provider,
    s.created_at,
    s.updated_at
  into v_subscription_row
  from public.app_subscriptions s
  where s.user_id = v_user
    and s.status in ('active', 'trialing')
    and (s.current_period_end is null or s.current_period_end > now())
  limit 1;

  if found then
    v_plan := v_subscription_row.plan_code;
    v_subscription := jsonb_build_object(
      'plan_code', v_subscription_row.plan_code,
      'status', v_subscription_row.status,
      'current_period_start', v_subscription_row.current_period_start,
      'current_period_end', v_subscription_row.current_period_end,
      'period_months', v_subscription_row.period_months,
      'cancel_at_period_end', v_subscription_row.cancel_at_period_end,
      'payment_provider', v_subscription_row.payment_provider,
      'created_at', v_subscription_row.created_at,
      'updated_at', v_subscription_row.updated_at
    );
  end if;

  select p.entitlements
  into v_entitlements
  from public.subscription_plans p
  where p.plan_code = v_plan and p.is_active;

  if v_entitlements is null then
    v_plan := 'free';
    v_entitlements := '{"ads_free":false,"tools":{}}'::jsonb;
    v_subscription := null;
  end if;

  return jsonb_build_object(
    'authenticated', true,
    'plan_code', v_plan,
    'plan_title', case when v_plan = 'plus' then 'توسن پلاس' else 'رایگان' end,
    'ads_free', coalesce((v_entitlements->>'ads_free')::boolean, false),
    'entitlements', v_entitlements,
    'subscription', v_subscription
  );
end;
$function$;

-- Keep these RPCs callable by authenticated clients only. SECURITY DEFINER is
-- intentional: the functions enforce auth.uid() and perform quota reads/writes
-- that must remain atomic across RLS-protected tables.
revoke all on function public.check_tool_feature_access(text) from public, anon;
revoke all on function public.consume_tool_usage(text) from public, anon;
revoke all on function public.consume_tool_usage(text, text, integer) from public, anon;
revoke all on function public.consume_tool_usage_bundle(text, jsonb) from public, anon;
revoke all on function public.get_my_entitlements() from public, anon;

grant execute on function public.check_tool_feature_access(text) to authenticated;
grant execute on function public.consume_tool_usage(text) to authenticated;
grant execute on function public.consume_tool_usage(text, text, integer) to authenticated;
grant execute on function public.consume_tool_usage_bundle(text, jsonb) to authenticated;
grant execute on function public.get_my_entitlements() to authenticated;

-- Suggested Tosan Plus prices. All amounts are stored in IRR (10x Toman).
-- Checkout remains disabled until the merchant credential and callback domain are configured.
update public.subscription_periods
set price_amount = case duration_months
  when 1 then 4900000
  when 3 then 13900000
  when 6 then 26500000
  when 12 then 49000000
end,
currency = 'IRR',
checkout_enabled = false,
updated_at = now()
where plan_code = 'plus' and duration_months in (1,3,6,12);

create or replace function public.complete_zarinpal_subscription(
  p_order_id uuid,
  p_authority text,
  p_ref_id text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.subscription_orders%rowtype;
  v_start timestamptz;
  v_end timestamptz;
begin
  select * into v_order from public.subscription_orders where id = p_order_id for update;
  if not found then return jsonb_build_object('ok',false,'reason','order_not_found'); end if;
  if v_order.payment_provider <> 'zarinpal' or v_order.provider_order_id <> p_authority then
    return jsonb_build_object('ok',false,'reason','authority_mismatch');
  end if;
  if v_order.status = 'paid' then
    return jsonb_build_object('ok',true,'already_paid',true);
  end if;
  if v_order.status <> 'pending' then
    return jsonb_build_object('ok',false,'reason','order_not_pending');
  end if;

  update public.subscription_orders
  set status='paid',verified_at=now(),
      metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('ref_id',p_ref_id),
      updated_at=now()
  where id=p_order_id;

  select greatest(coalesce(current_period_end,now()),now()) into v_start
  from public.app_subscriptions where user_id=v_order.user_id and plan_code='plus' and status in('active','trialing');

  if v_start is null then v_start:=now(); end if;
  v_end:=v_start + make_interval(months=>v_order.duration_months);

  insert into public.app_subscriptions(
    user_id,plan_code,status,source,current_period_start,current_period_end,
    period_months,payment_provider,metadata,updated_at
  ) values (
    v_order.user_id,'plus','active','app',v_start,v_end,
    v_order.duration_months,'zarinpal',
    jsonb_build_object('last_order_id',p_order_id,'last_ref_id',p_ref_id),now()
  )
  on conflict(user_id) do update set
    plan_code='plus',status='active',source='app',
    current_period_start=excluded.current_period_start,
    current_period_end=excluded.current_period_end,
    period_months=excluded.period_months,payment_provider='zarinpal',
    metadata=coalesce(public.app_subscriptions.metadata,'{}'::jsonb)||excluded.metadata,
    updated_at=now();

  insert into public.subscription_payment_events(
    payment_provider,provider_event_id,order_id,event_type,payload,processed_at
  ) values (
    'zarinpal',p_authority||':'||p_ref_id,p_order_id,'payment_verified',
    jsonb_build_object('authority',p_authority,'ref_id',p_ref_id),now()
  ) on conflict(payment_provider,provider_event_id) do nothing;

  return jsonb_build_object('ok',true,'already_paid',false,'period_end',v_end);
end;
$$;

revoke all on function public.complete_zarinpal_subscription(uuid,text,text) from public,anon,authenticated;
grant execute on function public.complete_zarinpal_subscription(uuid,text,text) to service_role;
comment on function public.complete_zarinpal_subscription(uuid,text,text) is
'Service-role only. Call only after server-side ZarinPal v4 verification; locks and idempotently activates the paid period.';

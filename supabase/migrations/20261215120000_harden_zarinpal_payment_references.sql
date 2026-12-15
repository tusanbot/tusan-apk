-- Harden ZarinPal completion against malformed or replayed provider references.
-- A reference already associated with another order must never activate a second subscription.
create or replace function public.complete_zarinpal_subscription(
  p_order_id uuid,
  p_authority text,
  p_ref_id text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.subscription_orders%rowtype;
  v_start timestamptz;
  v_end timestamptz;
  v_event_id text;
begin
  if p_order_id is null
     or nullif(pg_catalog.btrim(p_authority), '') is null
     or nullif(pg_catalog.btrim(p_ref_id), '') is null
     or pg_catalog.length(p_authority) > 128
     or pg_catalog.length(p_ref_id) > 128 then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'invalid_payment_reference');
  end if;

  select * into v_order
  from public.subscription_orders
  where id = p_order_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  if v_order.payment_provider is distinct from 'zarinpal'
     or v_order.provider_order_id is distinct from p_authority then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'authority_mismatch');
  end if;

  if v_order.status = 'paid' then
    if v_order.metadata ->> 'ref_id' is distinct from p_ref_id then
      return pg_catalog.jsonb_build_object('ok', false, 'reason', 'payment_reference_mismatch');
    end if;
    return pg_catalog.jsonb_build_object('ok', true, 'already_paid', true);
  end if;

  if v_order.status <> 'pending' then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'order_not_pending');
  end if;

  v_event_id := p_authority || ':' || p_ref_id;
  -- Serialize this provider reference globally, even if duplicate callbacks target different accounts.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_event_id, 1)
  );
  if exists (
    select 1
    from public.subscription_payment_events
    where payment_provider = 'zarinpal'
      and provider_event_id = v_event_id
      and order_id is distinct from p_order_id
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'payment_reference_reused');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_order.user_id::text, 0)
  );

  update public.subscription_orders
  set status = 'paid',
      verified_at = pg_catalog.now(),
      metadata = coalesce(metadata, '{}'::jsonb) ||
        pg_catalog.jsonb_build_object('ref_id', p_ref_id),
      updated_at = pg_catalog.now()
  where id = p_order_id
    and status = 'pending';

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'order_not_pending');
  end if;

  select greatest(coalesce(current_period_end, pg_catalog.now()), pg_catalog.now())
  into v_start
  from public.app_subscriptions
  where user_id = v_order.user_id
    and plan_code = 'plus'
    and status in ('active', 'trialing')
  for update;

  if v_start is null then
    v_start := pg_catalog.now();
  end if;

  v_end := v_start + pg_catalog.make_interval(months => v_order.duration_months);

  insert into public.app_subscriptions(
    user_id, plan_code, status, source, current_period_start, current_period_end,
    period_months, payment_provider, metadata, updated_at
  ) values (
    v_order.user_id, 'plus', 'active', 'app', v_start, v_end,
    v_order.duration_months, 'zarinpal',
    pg_catalog.jsonb_build_object('last_order_id', p_order_id, 'last_ref_id', p_ref_id),
    pg_catalog.now()
  )
  on conflict (user_id) do update set
    plan_code = 'plus',
    status = 'active',
    source = 'app',
    current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end,
    period_months = excluded.period_months,
    payment_provider = 'zarinpal',
    metadata = coalesce(public.app_subscriptions.metadata, '{}'::jsonb) || excluded.metadata,
    updated_at = pg_catalog.now();

  insert into public.subscription_payment_events(
    payment_provider, provider_event_id, order_id, event_type, payload, processed_at
  ) values (
    'zarinpal',
    v_event_id,
    p_order_id,
    'payment_verified',
    pg_catalog.jsonb_build_object('authority', p_authority, 'ref_id', p_ref_id),
    pg_catalog.now()
  )
  on conflict (payment_provider, provider_event_id) do nothing;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'already_paid', false,
    'period_end', v_end
  );
end;
$$;

revoke all on function public.complete_zarinpal_subscription(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.complete_zarinpal_subscription(uuid, text, text)
  to service_role;

comment on function public.complete_zarinpal_subscription(uuid, text, text) is
  'Service-role only. Validates ZarinPal payment references, rejects a reference already used by another order, and atomically activates the subscription.';

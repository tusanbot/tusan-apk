-- ZarinPal refunds are reconciled only after an operator or trusted backend
-- has independently confirmed the refund with the provider. This RPC is never
-- exposed to authenticated clients and does not treat a client callback as proof.
create or replace function public.revoke_zarinpal_subscription(
  p_order_id uuid,
  p_authority text,
  p_ref_id text,
  p_refund_id text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.subscription_orders%rowtype;
  v_subscription public.app_subscriptions%rowtype;
  v_revoked boolean := false;
  v_event_id text;
begin
  if p_order_id is null
     or nullif(pg_catalog.btrim(p_authority), '') is null
     or nullif(pg_catalog.btrim(p_ref_id), '') is null
     or nullif(pg_catalog.btrim(p_refund_id), '') is null
     or pg_catalog.length(p_authority) > 128
     or pg_catalog.length(p_ref_id) > 128
     or pg_catalog.length(p_refund_id) > 200 then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'invalid_refund_reference');
  end if;

  select * into v_order
  from public.subscription_orders
  where id = p_order_id
    and payment_provider = 'zarinpal'
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  if v_order.provider_order_id is distinct from p_authority
     or v_order.metadata ->> 'ref_id' is distinct from p_ref_id then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'payment_reference_mismatch');
  end if;

  v_event_id := 'refund:' || p_refund_id;

  if exists (
    select 1
    from public.subscription_payment_events
    where payment_provider = 'zarinpal'
      and provider_event_id = v_event_id
      and order_id is distinct from p_order_id
  ) then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'refund_reference_reused');
  end if;

  if v_order.status = 'refunded' then
    return pg_catalog.jsonb_build_object('ok', true, 'already_refunded', true);
  end if;

  if v_order.status <> 'paid' then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'order_not_paid');
  end if;

  -- Serialize all subscription changes for this account.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_order.user_id::text, 0)
  );

  update public.subscription_orders
  set status = 'refunded',
      metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
        'zarinpal_refund_id', p_refund_id,
        'zarinpal_refunded_at', pg_catalog.now()
      ),
      updated_at = pg_catalog.now()
  where id = p_order_id;

  select * into v_subscription
  from public.app_subscriptions
  where user_id = v_order.user_id
  for update;

  -- A refund for an older payment must not revoke a later, separately paid
  -- subscription period. Only the order currently backing Plus can revoke it.
  if found
     and v_subscription.payment_provider = 'zarinpal'
     and v_subscription.metadata ->> 'last_order_id' = p_order_id::text
     and v_subscription.status in ('active', 'trialing') then
    update public.app_subscriptions
    set plan_code = 'free',
        status = 'expired',
        current_period_end = pg_catalog.now(),
        payment_provider = null,
        provider_subscription_id = null,
        metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
          'last_refunded_order_id', p_order_id,
          'last_refunded_ref_id', p_ref_id,
          'last_refund_id', p_refund_id
        ),
        updated_at = pg_catalog.now()
    where user_id = v_order.user_id;
    v_revoked := true;
  end if;

  insert into public.subscription_payment_events(
    payment_provider, provider_event_id, order_id, event_type, payload, processed_at
  ) values (
    'zarinpal',
    v_event_id,
    p_order_id,
    'payment_refunded',
    pg_catalog.jsonb_build_object(
      'authority', p_authority,
      'ref_id', p_ref_id,
      'refund_id', p_refund_id,
      'subscription_revoked', v_revoked
    ),
    pg_catalog.now()
  )
  on conflict (payment_provider, provider_event_id) do nothing;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'refunded', true,
    'subscription_revoked', v_revoked
  );
end;
$$;

revoke all on function public.revoke_zarinpal_subscription(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.revoke_zarinpal_subscription(uuid, text, text, text)
  to service_role;

comment on function public.revoke_zarinpal_subscription(uuid, text, text, text) is
  'Service-role only. Call only after independent ZarinPal refund confirmation. Validates the original paid order references, records an idempotent refund event, and revokes Plus only when this order is the currently backing subscription.';

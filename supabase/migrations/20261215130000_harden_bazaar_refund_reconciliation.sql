-- Make Cafe Bazaar refund reconciliation independently validate the signed order
-- and serialize revocation against subscription updates for the same account.
create or replace function public.revoke_bazaar_subscription(
  p_order_id uuid,
  p_purchase_token text,
  p_bazaar_order_id text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.subscription_orders%rowtype;
  v_subscription public.app_subscriptions%rowtype;
  v_revoked boolean := false;
  v_rows integer := 0;
  v_event_id text;
begin
  if p_order_id is null
     or nullif(pg_catalog.btrim(p_purchase_token), '') is null
     or nullif(pg_catalog.btrim(p_bazaar_order_id), '') is null
     or pg_catalog.length(p_purchase_token) > 2048
     or pg_catalog.length(p_bazaar_order_id) > 256 then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'invalid_refund_identifiers');
  end if;

  select * into v_order
  from public.subscription_orders
  where id = p_order_id
    and payment_provider = 'bazaar'
    and bazaar_purchase_token = p_purchase_token
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'purchase_not_found');
  end if;

  if v_order.provider_order_id is distinct from p_bazaar_order_id then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'bazaar_order_mismatch');
  end if;

  if v_order.status not in ('paid', 'refunded') then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'order_not_refundable');
  end if;

  v_event_id := 'refund:' || p_purchase_token;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_order.user_id::text, 0)
  );

  if v_order.status = 'refunded' then
    return pg_catalog.jsonb_build_object('ok', true, 'already_refunded', true, 'subscription_revoked', false);
  end if;

  select * into v_subscription
  from public.app_subscriptions
  where user_id = v_order.user_id
  for update;

  update public.subscription_orders
  set status = 'refunded',
      metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
        'bazaar_refunded_order_id', p_bazaar_order_id,
        'bazaar_refunded_at', pg_catalog.now()
      ),
      updated_at = pg_catalog.now()
  where id = p_order_id
    and status = 'paid';

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'order_state_changed');
  end if;

  if v_subscription.user_id is not null
     and v_subscription.payment_provider = 'bazaar'
     and v_subscription.provider_subscription_id = p_purchase_token
     and v_subscription.status in ('active', 'trialing') then
    update public.app_subscriptions
    set plan_code = 'free',
        status = 'expired',
        current_period_end = pg_catalog.now(),
        payment_provider = null,
        provider_subscription_id = null,
        metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
          'last_refunded_order_id', p_order_id,
          'last_refunded_purchase_token_suffix', pg_catalog.right(p_purchase_token, 6)
        ),
        updated_at = pg_catalog.now()
    where user_id = v_order.user_id
      and payment_provider = 'bazaar'
      and provider_subscription_id = p_purchase_token
      and status in ('active', 'trialing');

    get diagnostics v_rows = row_count;
    v_revoked := v_rows > 0;
  end if;

  insert into public.subscription_payment_events(
    payment_provider, provider_event_id, order_id, event_type, payload, processed_at
  ) values (
    'bazaar', v_event_id, p_order_id, 'subscription_refunded',
    pg_catalog.jsonb_build_object(
      'bazaar_order_id', p_bazaar_order_id,
      'subscription_revoked', v_revoked
    ),
    pg_catalog.now()
  )
  on conflict (payment_provider, provider_event_id) do nothing;

  return pg_catalog.jsonb_build_object('ok', true, 'subscription_revoked', v_revoked);
end;
$$;

revoke all on function public.revoke_bazaar_subscription(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.revoke_bazaar_subscription(uuid,text,text)
  to service_role;

comment on function public.revoke_bazaar_subscription(uuid,text,text) is
  'Service-role only. Validates the exact signed Cafe Bazaar order and token, rejects non-paid orders, and serializes refund revocation against account subscription updates.';

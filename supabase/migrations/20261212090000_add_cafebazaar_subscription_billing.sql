-- Cafe Bazaar subscription billing: bind each Plus period to a Bazaar SKU and
-- record signed purchase tokens independently from gateway order identifiers.
alter table public.subscription_periods
  add column if not exists bazaar_product_id text;

update public.subscription_periods
set bazaar_product_id = case duration_months
  when 1 then 'tosan_plus_1m'
  when 3 then 'tosan_plus_3m'
  when 6 then 'tosan_plus_6m'
  when 12 then 'tosan_plus_12m'
end,
price_amount = coalesce(price_amount, case duration_months
  when 1 then 4900000
  when 3 then 13900000
  when 6 then 26500000
  when 12 then 49000000
end),
currency = 'IRR',
checkout_enabled = false,
updated_at = now()
where plan_code = 'plus' and duration_months in (1,3,6,12);

alter table public.subscription_periods
  add constraint subscription_periods_bazaar_product_id_check
  check (bazaar_product_id is null or bazaar_product_id ~ '^[a-zA-Z0-9._-]{3,100}$');

create unique index if not exists subscription_periods_bazaar_product_uidx
  on public.subscription_periods(bazaar_product_id)
  where bazaar_product_id is not null;

alter table public.subscription_orders
  add column if not exists bazaar_purchase_token text;

create unique index if not exists subscription_orders_bazaar_purchase_token_uidx
  on public.subscription_orders(bazaar_purchase_token)
  where bazaar_purchase_token is not null;

comment on column public.subscription_periods.bazaar_product_id is
  'Cafe Bazaar subscription SKU. Checkout remains disabled until the SKU and public key are configured in Bazaar.';
comment on column public.subscription_orders.bazaar_purchase_token is
  'Signed Cafe Bazaar purchase token. Unique to prevent replay across orders and Tosan accounts.';

create or replace function public.complete_bazaar_subscription(
  p_order_id uuid,
  p_bazaar_order_id text,
  p_purchase_token text,
  p_product_id text,
  p_package_name text,
  p_purchase_time bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.subscription_orders%rowtype;
  v_start timestamptz;
  v_end timestamptz;
  v_existing_order uuid;
begin
  if p_purchase_token is null or length(p_purchase_token) < 8
     or p_bazaar_order_id is null or length(p_bazaar_order_id) < 3 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_receipt_identifiers');
  end if;

  select * into v_order
  from public.subscription_orders
  where id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'order_not_found');
  end if;

  if v_order.payment_provider <> 'bazaar' then
    return jsonb_build_object('ok', false, 'reason', 'provider_mismatch');
  end if;

  if v_order.status = 'paid' then
    if v_order.bazaar_purchase_token = p_purchase_token
       and v_order.provider_order_id = p_bazaar_order_id then
      return jsonb_build_object('ok', true, 'already_paid', true);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'order_already_completed');
  end if;

  if v_order.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'order_not_pending');
  end if;

  if coalesce(v_order.metadata->>'bazaar_product_id', '') <> p_product_id then
    return jsonb_build_object('ok', false, 'reason', 'product_mismatch');
  end if;

  select id into v_existing_order
  from public.subscription_orders
  where bazaar_purchase_token = p_purchase_token
  limit 1;

  if v_existing_order is not null and v_existing_order <> p_order_id then
    return jsonb_build_object('ok', false, 'reason', 'purchase_token_reused');
  end if;

  update public.subscription_orders
  set status = 'paid',
      provider_order_id = p_bazaar_order_id,
      bazaar_purchase_token = p_purchase_token,
      verified_at = pg_catalog.now(),
      metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
        'bazaar_product_id', p_product_id,
        'bazaar_package_name', p_package_name,
        'bazaar_purchase_time', p_purchase_time
      ),
      updated_at = pg_catalog.now()
  where id = p_order_id;

  select greatest(
    coalesce(current_period_end, pg_catalog.now()),
    pg_catalog.now()
  )
  into v_start
  from public.app_subscriptions
  where user_id = v_order.user_id
    and plan_code = 'plus'
    and status in ('active', 'trialing');

  if v_start is null then
    v_start := pg_catalog.now();
  end if;

  v_end := v_start + pg_catalog.make_interval(months => v_order.duration_months);

  insert into public.app_subscriptions(
    user_id, plan_code, status, source, current_period_start, current_period_end,
    period_months, payment_provider, provider_subscription_id, metadata, updated_at
  ) values (
    v_order.user_id, 'plus', 'active', 'app', v_start, v_end,
    v_order.duration_months, 'bazaar', p_purchase_token,
    pg_catalog.jsonb_build_object('last_order_id', p_order_id, 'bazaar_order_id', p_bazaar_order_id),
    pg_catalog.now()
  )
  on conflict (user_id) do update set
    plan_code = 'plus',
    status = 'active',
    source = 'app',
    current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end,
    period_months = excluded.period_months,
    payment_provider = 'bazaar',
    provider_subscription_id = excluded.provider_subscription_id,
    metadata = pg_catalog.coalesce(public.app_subscriptions.metadata, '{}'::jsonb) || excluded.metadata,
    updated_at = pg_catalog.now();

  insert into public.subscription_payment_events(
    payment_provider, provider_event_id, order_id, event_type, payload, processed_at
  ) values (
    'bazaar', 'purchase:' || p_purchase_token, p_order_id, 'subscription_purchase_verified',
    pg_catalog.jsonb_build_object(
      'bazaar_order_id', p_bazaar_order_id,
      'product_id', p_product_id,
      'package_name', p_package_name,
      'purchase_time', p_purchase_time
    ),
    pg_catalog.now()
  )
  on conflict (payment_provider, provider_event_id) do nothing;

  return pg_catalog.jsonb_build_object('ok', true, 'already_paid', false, 'period_end', v_end);
end;
$$;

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
  v_revoked boolean := false;\n  v_rows integer := 0;
begin
  select * into v_order
  from public.subscription_orders
  where id = p_order_id
    and payment_provider = 'bazaar'
    and bazaar_purchase_token = p_purchase_token
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'reason', 'purchase_not_found');
  end if;

  update public.subscription_orders
  set status = 'refunded',
      metadata = pg_catalog.coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
        'bazaar_refunded_order_id', p_bazaar_order_id,
        'bazaar_refunded_at', pg_catalog.now()
      ),
      updated_at = pg_catalog.now()
  where id = p_order_id
    and status = 'paid';

  update public.app_subscriptions
  set plan_code = 'free',
      status = 'expired',
      current_period_end = pg_catalog.now(),
      payment_provider = null,
      provider_subscription_id = null,
      metadata = pg_catalog.coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
        'last_refunded_order_id', p_order_id,
        'last_refunded_purchase_token_suffix', pg_catalog.right(p_purchase_token, 6)
      ),
      updated_at = pg_catalog.now()
  where user_id = v_order.user_id
    and payment_provider = 'bazaar'
    and provider_subscription_id = p_purchase_token
    and status in ('active', 'trialing');

  get diagnostics v_rows = row_count;\n  v_revoked := v_rows > 0;
  insert into public.subscription_payment_events(
    payment_provider, provider_event_id, order_id, event_type, payload, processed_at
  ) values (
    'bazaar', 'refund:' || p_purchase_token, p_order_id, 'subscription_refunded',
    pg_catalog.jsonb_build_object('bazaar_order_id', p_bazaar_order_id, 'subscription_revoked', v_revoked),
    pg_catalog.now()
  )
  on conflict (payment_provider, provider_event_id) do nothing;

  return pg_catalog.jsonb_build_object('ok', true, 'subscription_revoked', v_revoked);
end;
$$;

revoke all on function public.complete_bazaar_subscription(uuid,text,text,text,text,bigint)
  from public, anon, authenticated;
revoke all on function public.revoke_bazaar_subscription(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.complete_bazaar_subscription(uuid,text,text,text,text,bigint)
  to service_role;
grant execute on function public.revoke_bazaar_subscription(uuid,text,text)
  to service_role;

comment on function public.complete_bazaar_subscription(uuid,text,text,text,text,bigint) is
  'Service-role only. Call only after SHA1withRSA verification of the signed Cafe Bazaar originalJson. Atomically prevents purchase-token replay and activates Plus.';
comment on function public.revoke_bazaar_subscription(uuid,text,text) is
  'Service-role only. Reconciles a signed Cafe Bazaar refunded purchase and revokes only the matching active Bazaar subscription.';

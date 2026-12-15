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
  p_purchase_time bigint,
  p_initiation_time timestamptz,
  p_valid_until timestamptz,
  p_auto_renewing boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.subscription_orders%rowtype;
  v_subscription public.app_subscriptions%rowtype;
  v_event_type text := 'subscription_purchase_verified';
  v_is_renewal boolean := false;
begin
  if p_purchase_token is null or length(p_purchase_token) < 8
     or p_bazaar_order_id is null or length(p_bazaar_order_id) < 3
     or p_initiation_time is null or p_valid_until is null
     or p_valid_until <= p_initiation_time
     or p_purchase_time <= 0 then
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

  if coalesce(v_order.metadata->>'bazaar_product_id', '') <> p_product_id then
    return jsonb_build_object('ok', false, 'reason', 'product_mismatch');
  end if;

  if v_order.status = 'refunded' then
    return jsonb_build_object('ok', false, 'reason', 'purchase_refunded');
  end if;

  if v_order.status = 'paid' then
    if v_order.bazaar_purchase_token <> p_purchase_token then
      return jsonb_build_object('ok', false, 'reason', 'order_already_completed');
    end if;

    select * into v_subscription
    from public.app_subscriptions
    where user_id = v_order.user_id
    for update;

    if found and v_subscription.payment_provider is not null
       and (v_subscription.payment_provider <> 'bazaar'
            or v_subscription.provider_subscription_id <> p_purchase_token) then
      return jsonb_build_object('ok', false, 'reason', 'subscription_replaced');
    end if;

    if p_valid_until <= pg_catalog.now() then
      update public.app_subscriptions
      set plan_code = 'free',
          status = 'expired',
          current_period_end = p_valid_until,
          -- Retain the provider/token binding after local expiry. Bazaar can
          -- renew the same purchase token later; refresh/restore must be able to
          -- reconcile that renewal and reactivate the entitlement.
          payment_provider = 'bazaar',
          provider_subscription_id = p_purchase_token,
          metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
            'last_bazaar_valid_until', p_valid_until,
            'last_bazaar_auto_renewing', p_auto_renewing,
            'bazaar_expired_at', pg_catalog.now()
          ),
          updated_at = pg_catalog.now()
      where user_id = v_order.user_id
        and payment_provider = 'bazaar'
        and provider_subscription_id = p_purchase_token;

      insert into public.subscription_payment_events(
        payment_provider, provider_event_id, order_id, event_type, payload, processed_at
      ) values (
        'bazaar',
        'validity:' || p_purchase_token || ':' || extract(epoch from p_valid_until)::bigint::text,
        p_order_id,
        'subscription_expired',
        pg_catalog.jsonb_build_object('valid_until', p_valid_until, 'auto_renewing', p_auto_renewing),
        pg_catalog.now()
      )
      on conflict (payment_provider, provider_event_id) do nothing;

      return jsonb_build_object('ok', true, 'expired', true, 'period_end', p_valid_until);
    end if;

    v_is_renewal := true;
    v_event_type := 'subscription_renewal_verified';

    update public.app_subscriptions
    set plan_code = 'plus',
        status = 'active',
        current_period_end = p_valid_until,
        metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
          'last_order_id', p_order_id,
          'bazaar_order_id', p_bazaar_order_id,
          'bazaar_auto_renewing', p_auto_renewing,
          'bazaar_last_verified_at', pg_catalog.now()
        ),
        updated_at = pg_catalog.now()
    where user_id = v_order.user_id
      and payment_provider = 'bazaar'
      and provider_subscription_id = p_purchase_token;

    if not found then
      return jsonb_build_object('ok', false, 'reason', 'subscription_replaced');
    end if;

    update public.subscription_orders
    set provider_order_id = p_bazaar_order_id,
        metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
          'bazaar_product_id', p_product_id,
          'bazaar_package_name', p_package_name,
          'bazaar_purchase_time', p_purchase_time,
          'bazaar_initiation_time', p_initiation_time,
          'bazaar_valid_until', p_valid_until,
          'bazaar_auto_renewing', p_auto_renewing
        ),
        updated_at = pg_catalog.now()
    where id = p_order_id;

  elsif v_order.status = 'pending' then
    if p_valid_until <= pg_catalog.now() then
      return jsonb_build_object('ok', false, 'reason', 'subscription_expired');
    end if;

    -- Serialize completions for the same account, including the first purchase
    -- when no app_subscriptions row exists yet.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_order.user_id::text, 0)
    );

    select * into v_subscription
    from public.app_subscriptions
    where user_id = v_order.user_id
    for update;

    if found and v_subscription.status in ('active', 'trialing')
       and v_subscription.current_period_end > pg_catalog.now()
       and v_subscription.payment_provider is not null
       and (
         v_subscription.payment_provider <> 'bazaar'
         or v_subscription.provider_subscription_id is distinct from p_purchase_token
       ) then
      return jsonb_build_object('ok', false, 'reason', 'existing_active_subscription');
    end if;

    if exists (
      select 1 from public.subscription_orders
      where bazaar_purchase_token = p_purchase_token
        and id <> p_order_id
    ) then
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
          'bazaar_purchase_time', p_purchase_time,
          'bazaar_initiation_time', p_initiation_time,
          'bazaar_valid_until', p_valid_until,
          'bazaar_auto_renewing', p_auto_renewing
        ),
        updated_at = pg_catalog.now()
    where id = p_order_id;
  else
    return jsonb_build_object('ok', false, 'reason', 'order_not_pending');
  end if;

  if not v_is_renewal then
    insert into public.app_subscriptions(
      user_id, plan_code, status, source, current_period_start, current_period_end,
      period_months, payment_provider, provider_subscription_id, metadata, updated_at
    ) values (
      v_order.user_id, 'plus', 'active', 'app', p_initiation_time, p_valid_until,
      v_order.duration_months, 'bazaar', p_purchase_token,
      pg_catalog.jsonb_build_object(
        'last_order_id', p_order_id,
        'bazaar_order_id', p_bazaar_order_id,
        'bazaar_auto_renewing', p_auto_renewing
      ),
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
      metadata = coalesce(public.app_subscriptions.metadata, '{}'::jsonb) || excluded.metadata,
      updated_at = pg_catalog.now();
  end if;

  insert into public.subscription_payment_events(
    payment_provider, provider_event_id, order_id, event_type, payload, processed_at
  ) values (
    'bazaar',
    'validity:' || p_purchase_token || ':' || extract(epoch from p_valid_until)::bigint::text,
    p_order_id,
    v_event_type,
    pg_catalog.jsonb_build_object(
      'bazaar_order_id', p_bazaar_order_id,
      'product_id', p_product_id,
      'package_name', p_package_name,
      'purchase_time', p_purchase_time,
      'initiation_time', p_initiation_time,
      'valid_until', p_valid_until,
      'auto_renewing', p_auto_renewing
    ),
    pg_catalog.now()
  )
  on conflict (payment_provider, provider_event_id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'already_paid', v_is_renewal,
    'renewed', v_is_renewal,
    'period_end', p_valid_until,
    'auto_renewing', p_auto_renewing
  );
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
  v_revoked boolean := false;
  v_rows integer := 0;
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
      metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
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

revoke all on function public.complete_bazaar_subscription(uuid,text,text,text,text,bigint,timestamptz,timestamptz,boolean)
  from public, anon, authenticated;
revoke all on function public.revoke_bazaar_subscription(uuid,text,text)
  from public, anon, authenticated;
grant execute on function public.complete_bazaar_subscription(uuid,text,text,text,text,bigint,timestamptz,timestamptz,boolean)
  to service_role;
grant execute on function public.revoke_bazaar_subscription(uuid,text,text)
  to service_role;

comment on function public.complete_bazaar_subscription(uuid,text,text,text,text,bigint,timestamptz,timestamptz,boolean) is
  'Service-role only. Call only after SHA1withRSA signature verification and Cafe Bazaar Developer API validation of the subscription validity window. Atomically prevents purchase-token replay and reconciles renewals.';
comment on function public.revoke_bazaar_subscription(uuid,text,text) is
  'Service-role only. Reconciles a signed Cafe Bazaar refunded purchase and revokes only the matching active Bazaar subscription.';

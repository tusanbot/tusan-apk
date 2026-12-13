-- Register Android installations on the server so reinstalling or clearing app data
-- does not automatically grant a fresh free-account allowance.
--
-- The client must send a SHA-256 fingerprint derived from ANDROID_ID. Never send
-- the raw Android ID. This is a first registration layer, not hardware attestation:
-- Play Integrity verification must be added before treating a fingerprint as tamper-proof.

create table if not exists public.app_devices (
  device_fingerprint_hash text primary key
    check (device_fingerprint_hash ~ '^[0-9a-f]{64}$'),
  platform text not null check (platform in ('android', 'web')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  is_blocked boolean not null default false
);

create table if not exists public.app_device_accounts (
  device_fingerprint_hash text not null
    references public.app_devices(device_fingerprint_hash) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (device_fingerprint_hash, user_id)
);

create index if not exists app_device_accounts_user_id_idx
  on public.app_device_accounts(user_id);

alter table public.app_devices enable row level security;
alter table public.app_device_accounts enable row level security;
revoke all on table public.app_devices, public.app_device_accounts
  from public, anon, authenticated;

create or replace function public.register_app_device(
  p_device_fingerprint_hash text,
  p_platform text default 'android'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_device public.app_devices%rowtype;
  v_linked_accounts integer;
  v_user_devices integer;
  -- Keep these policy limits centralized here so they can be adjusted without
  -- changing client code. A device can be shared by up to three accounts; an
  -- account can use up to three registered devices.
  v_max_accounts_per_device constant integer := 3;
  v_max_devices_per_account constant integer := 3;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'authentication_required');
  end if;

  if p_device_fingerprint_hash is null
     or p_device_fingerprint_hash !~ '^[0-9a-f]{64}$'
     or p_platform is null
     or p_platform not in ('android', 'web') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_device_identity');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_device_fingerprint_hash, 0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 1)
  );

  select * into v_device
  from public.app_devices
  where device_fingerprint_hash = p_device_fingerprint_hash
  for update;

  if found and v_device.is_blocked then
    return jsonb_build_object('ok', false, 'reason', 'device_blocked');
  end if;

  select count(*) into v_linked_accounts
  from public.app_device_accounts
  where device_fingerprint_hash = p_device_fingerprint_hash;

  if not exists (
    select 1 from public.app_device_accounts
    where device_fingerprint_hash = p_device_fingerprint_hash
      and user_id = v_user_id
  ) and v_linked_accounts >= v_max_accounts_per_device then
    return jsonb_build_object('ok', false, 'reason', 'device_account_limit');
  end if;

  select count(*) into v_user_devices
  from public.app_device_accounts
  where user_id = v_user_id;

  if not exists (
    select 1 from public.app_device_accounts
    where device_fingerprint_hash = p_device_fingerprint_hash
      and user_id = v_user_id
  ) and v_user_devices >= v_max_devices_per_account then
    return jsonb_build_object('ok', false, 'reason', 'account_device_limit');
  end if;

  -- Do not create orphan device rows for rejected registrations.
  insert into public.app_devices (
    device_fingerprint_hash, platform, first_seen_at, last_seen_at
  ) values (
    p_device_fingerprint_hash, p_platform, now(), now()
  )
  on conflict (device_fingerprint_hash) do nothing;

  insert into public.app_device_accounts (
    device_fingerprint_hash, user_id, first_seen_at, last_seen_at
  ) values (
    p_device_fingerprint_hash, v_user_id, now(), now()
  )
  on conflict (device_fingerprint_hash, user_id)
  do update set last_seen_at = excluded.last_seen_at;

  update public.app_devices
  set last_seen_at = now(), platform = p_platform
  where device_fingerprint_hash = p_device_fingerprint_hash;

  return jsonb_build_object('ok', true, 'registered', true);
end;
$$;

revoke all on function public.register_app_device(text, text) from public, anon;
grant execute on function public.register_app_device(text, text) to authenticated;

comment on table public.app_devices is
  'Server-side registry of hashed app installation/device fingerprints. Raw Android identifiers must never be stored.';
comment on table public.app_device_accounts is
  'Associates authenticated accounts with registered device fingerprints to limit repeated free-account creation.';


-- Device-bound quota entry point. The legacy RPCs are no longer directly
-- executable by clients; this SECURITY DEFINER wrapper verifies the authenticated
-- user/device association before delegating to the idempotent quota transaction.
create or replace function public.consume_tool_usage_bundle_device_bound(
  p_feature_code text,
  p_metrics jsonb,
  p_operation_id uuid,
  p_device_fingerprint_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_device_blocked boolean;
begin
  if v_user_id is null then
    return jsonb_build_object('allowed', false, 'reason', 'authentication_required');
  end if;

  if p_device_fingerprint_hash is null
     or p_device_fingerprint_hash !~ '^[0-9a-f]{64}
$$;

revoke all on function public.consume_tool_usage_bundle_device_bound(text, jsonb, uuid, text)
  from public, anon;
grant execute on function public.consume_tool_usage_bundle_device_bound(text, jsonb, uuid, text)
  to authenticated;

do $
declare
  v_function record;
begin
  -- Revoke every public overload, not just one guessed argument signature.
  -- The device-bound SECURITY DEFINER entry point remains the sole client quota writer.
  for v_function in
    select p.oid::pg_catalog.regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('consume_tool_usage', 'consume_tool_usage_bundle_idempotent')
  loop
    execute pg_catalog.format(
      'revoke all on function %s from public, anon, authenticated',
      v_function.signature
    );
  end loop;
end;
$;
 then
    return jsonb_build_object('allowed', false, 'reason', 'invalid_device_identity');
  end if;

  select d.is_blocked into v_device_blocked
  from public.app_device_accounts a
  join public.app_devices d
    on d.device_fingerprint_hash = a.device_fingerprint_hash
  where a.user_id = v_user_id
    and a.device_fingerprint_hash = p_device_fingerprint_hash;

  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'device_not_registered');
  end if;

  if v_device_blocked then
    return jsonb_build_object('allowed', false, 'reason', 'device_blocked');
  end if;

  return public.consume_tool_usage_bundle_idempotent(
    p_feature_code, p_metrics, p_operation_id
  );
end;
$$;

revoke all on function public.consume_tool_usage_bundle_device_bound(text, jsonb, uuid, text)
  from public, anon;
grant execute on function public.consume_tool_usage_bundle_device_bound(text, jsonb, uuid, text)
  to authenticated;

do $
declare
  v_function record;
begin
  -- Revoke every public overload, not just one guessed argument signature.
  -- The device-bound SECURITY DEFINER entry point remains the sole client quota writer.
  for v_function in
    select p.oid::pg_catalog.regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('consume_tool_usage', 'consume_tool_usage_bundle_idempotent')
  loop
    execute pg_catalog.format(
      'revoke all on function %s from public, anon, authenticated',
      v_function.signature
    );
  end loop;
end;
$;

-- Persist one quota decision per completed native operation.
-- A retry with the same operation UUID returns the original decision and never charges twice.
create table if not exists public.tool_usage_idempotency (
  user_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  feature_code text not null,
  request_metrics jsonb not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);

alter table public.tool_usage_idempotency enable row level security;
revoke all on table public.tool_usage_idempotency from public, anon, authenticated;

create or replace function public.consume_tool_usage_bundle_idempotent(
  p_feature_code text,
  p_metrics jsonb,
  p_operation_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_existing public.tool_usage_idempotency%rowtype;
  v_response jsonb;
begin
  if v_user is null then
    return jsonb_build_object('allowed', false, 'reason', 'authentication_required');
  end if;

  if p_operation_id is null or p_feature_code is null or length(p_feature_code) > 120
     or p_metrics is null then
    return jsonb_build_object('allowed', false, 'reason', 'invalid_usage_request');
  end if;

  -- Keep type and length checks separate: jsonb_array_length raises on non-arrays.
  if jsonb_typeof(p_metrics) is distinct from 'array' then
    return jsonb_build_object('allowed', false, 'reason', 'invalid_usage_request');
  end if;

  if jsonb_array_length(p_metrics) < 1 or jsonb_array_length(p_metrics) > 8 then
    return jsonb_build_object('allowed', false, 'reason', 'invalid_usage_request');
  end if;

  -- Serialize retries for the same user/operation before checking the ledger.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user::text || ':' || p_operation_id::text, 0)
  );

  select * into v_existing
  from public.tool_usage_idempotency
  where user_id = v_user and operation_id = p_operation_id;

  if found then
    if v_existing.feature_code <> p_feature_code
       or v_existing.request_metrics <> p_metrics then
      return jsonb_build_object('allowed', false, 'reason', 'idempotency_conflict');
    end if;
    return v_existing.response;
  end if;

  v_response := public.consume_tool_usage_bundle(p_feature_code, p_metrics);

  -- Only successful decisions need an idempotency record. A denied request does
  -- not consume quota, and may become eligible later (for example after the
  -- quota period resets or the account upgrades). Persisting denials would make
  -- every retry return the stale denial forever.
  if coalesce((v_response ->> 'allowed')::boolean, false) then
    insert into public.tool_usage_idempotency (
      user_id, operation_id, feature_code, request_metrics, response
    ) values (
      v_user, p_operation_id, p_feature_code, p_metrics, v_response
    );
  end if;

  return v_response;
end;
$$;

-- This helper is intentionally not a client-facing RPC. The device-bound
-- SECURITY DEFINER wrapper is its only application entry point; granting it
-- directly to authenticated users would let them bypass device registration.
revoke all on function public.consume_tool_usage_bundle_idempotent(text, jsonb, uuid)
  from public, anon, authenticated;

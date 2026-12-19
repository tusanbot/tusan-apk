-- PHASE 2 ONLY: apply after the device-bound client is released and legacy
-- app versions are no longer supported. This intentionally stays separate
-- from additive device registration so old clients keep working during rollout.
--
-- Once applied, authenticated clients can write quota usage only through the
-- device-bound RPC, which validates the server-side account/device association.
do $revoke_legacy$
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
      and p.proname in (
        'consume_tool_usage',
        'consume_tool_usage_bundle',
        'consume_tool_usage_bundle_idempotent'
      )
  loop
    execute pg_catalog.format(
      'revoke all on function %s from public, anon, authenticated',
      v_function.signature
    );
  end loop;
end;
$revoke_legacy$;

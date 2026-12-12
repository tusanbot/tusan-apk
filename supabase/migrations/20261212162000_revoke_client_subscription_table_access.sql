-- Prevent authenticated clients from bypassing the sanitized entitlement RPC
-- by selecting app_subscriptions directly. The table contains provider tokens
-- and internal metadata; clients must use get_my_entitlements() instead.
revoke all on table public.app_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on table public.app_subscriptions to service_role;
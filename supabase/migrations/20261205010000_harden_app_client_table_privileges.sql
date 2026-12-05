-- Harden client privileges on app-owned tables.
-- Subscription state and AI usage accounting are written only by trusted backend code.
revoke all on table public.app_profiles from anon;
revoke all on table public.app_subscriptions from anon, authenticated;
revoke all on table public.ai_usage_ledger from anon, authenticated;
revoke all on table public.ai_provider_credentials from public, anon, authenticated;

grant select, insert, update on table public.app_profiles to authenticated;
grant select on table public.app_subscriptions to authenticated;
grant select on table public.ai_usage_ledger to authenticated;
grant all on table public.app_subscriptions to service_role;
grant all on table public.ai_usage_ledger to service_role;
grant all on table public.ai_provider_credentials to service_role;

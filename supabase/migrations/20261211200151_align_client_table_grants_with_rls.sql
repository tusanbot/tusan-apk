-- Align table-level privileges with the existing RLS policies.
-- Profile owners may create/read/update their own profile, but not delete it.
REVOKE DELETE ON TABLE public.app_profiles FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.app_profiles TO authenticated;

-- These tables expose read-only owner-scoped policies. Writes are performed
-- by trusted SECURITY DEFINER RPCs / service-role server code.
REVOKE INSERT, UPDATE, DELETE ON TABLE public.app_usage_counters FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.app_usage_events FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.subscription_orders FROM authenticated;
GRANT SELECT ON TABLE public.app_usage_counters TO authenticated;
GRANT SELECT ON TABLE public.app_usage_events TO authenticated;
GRANT SELECT ON TABLE public.subscription_orders TO authenticated;

-- tool_operation_history intentionally retains its owner-scoped ALL policy
-- for Plus history operations; dangerous TRUNCATE/REFERENCES/TRIGGER
-- privileges are revoked by 20261211193035_revoke_excess_public_table_privileges.sql.

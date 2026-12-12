-- This legacy quota configuration table is consumed only inside trusted
-- SECURITY DEFINER quota RPCs. Clients must not query it directly.
revoke all on table public.tool_access_rules from public, anon, authenticated;
grant select on table public.tool_access_rules to service_role;

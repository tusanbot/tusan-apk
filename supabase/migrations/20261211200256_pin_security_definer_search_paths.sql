-- These RPCs are intentionally callable by authenticated clients. Pin their
-- SECURITY DEFINER search_path to pg_catalog-only resolution; application and
-- auth objects are already explicitly schema-qualified in their definitions.
ALTER FUNCTION public.check_tool_feature_access(text) SET search_path = '';
ALTER FUNCTION public.consume_tool_usage(text) SET search_path = '';
ALTER FUNCTION public.consume_tool_usage(text, text, integer) SET search_path = '';
ALTER FUNCTION public.consume_tool_usage_bundle(text, jsonb) SET search_path = '';
ALTER FUNCTION public.get_my_entitlements() SET search_path = '';

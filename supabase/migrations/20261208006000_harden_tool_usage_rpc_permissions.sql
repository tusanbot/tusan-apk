-- Recreated overloads must not inherit PostgreSQL's default PUBLIC EXECUTE privilege.
revoke all on function public.consume_tool_usage(text, text, integer) from public, anon;
grant execute on function public.consume_tool_usage(text, text, integer) to authenticated;
revoke all on function public.consume_tool_usage(text) from public, anon;
grant execute on function public.consume_tool_usage(text) to authenticated;
revoke all on function public.consume_tool_usage_bundle(text, jsonb) from public, anon;
grant execute on function public.consume_tool_usage_bundle(text, jsonb) to authenticated;

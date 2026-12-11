-- Tighten client-role privileges without changing existing row-level policies.
-- Data API clients do not need TRUNCATE, REFERENCES, TRIGGER, MAINTAIN,
-- or direct sequence UPDATE privileges.

REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON ALL TABLES IN SCHEMA public
  FROM anon, authenticated;

REVOKE UPDATE ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- Tool history is private; only authenticated Plus users have row access via RLS.
REVOKE ALL ON TABLE public.tool_operation_history FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.tool_operation_history TO authenticated;

-- This function is an internal DDL event-trigger handler, not a public RPC.
-- The event trigger continues to invoke it internally.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable()
  FROM PUBLIC, anon, authenticated;

-- Make future postgres-owned public tables and sequences private by default.
-- Migrations must explicitly GRANT only the client operations they require.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON TABLES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE USAGE, SELECT, UPDATE ON SEQUENCES FROM anon, authenticated;

-- New RPCs require explicit grants. Remove PostgreSQL's global default
-- EXECUTE grant to PUBLIC for functions created by postgres.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

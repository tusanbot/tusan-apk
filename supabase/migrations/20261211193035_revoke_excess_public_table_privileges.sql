-- Remove non-DML table privileges from client roles on all existing public tables.
-- Preserve ordinary SELECT/INSERT/UPDATE/DELETE grants and all RLS policies.
REVOKE TRUNCATE, REFERENCES, TRIGGER
  ON ALL TABLES IN SCHEMA public
  FROM anon, authenticated;

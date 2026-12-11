-- Azure Speech is no longer an active app provider.
-- No Azure credential rows existed when this migration was applied.
alter table public.ai_provider_credentials
  drop constraint if exists ai_provider_credentials_provider_check;

alter table public.ai_provider_credentials
  add constraint ai_provider_credentials_provider_check
  check (provider in ('groq', 'ditfa'));

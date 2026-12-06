-- Allow Ditfa API credentials while preserving existing Groq and Azure Speech providers.
alter table public.ai_provider_credentials
  drop constraint if exists ai_provider_credentials_provider_check;

alter table public.ai_provider_credentials
  add constraint ai_provider_credentials_provider_check
  check (provider = any (array['groq'::text, 'azure_speech'::text, 'ditfa'::text]));

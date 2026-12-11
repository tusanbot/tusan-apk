-- Add Azure Speech credentials while keeping provider secrets encrypted server-side.
alter table public.ai_provider_credentials
  drop constraint if exists ai_provider_credentials_provider_check;

alter table public.ai_provider_credentials
  add constraint ai_provider_credentials_provider_check
  check (provider in ('groq', 'azure_speech'));

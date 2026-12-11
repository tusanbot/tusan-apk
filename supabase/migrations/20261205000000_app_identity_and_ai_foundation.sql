-- Independent identity, subscription and AI foundation for the Tosan Tools app.
-- Provider credentials are encrypted by the Edge Function and are never readable by client roles.

create table if not exists public.app_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  locale text not null default 'fa-IR',
  preferences jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_profiles_display_name_length check (display_name is null or char_length(display_name) <= 80)
);

alter table public.app_profiles enable row level security;
revoke all on public.app_profiles from anon;
grant select, insert, update on public.app_profiles to authenticated;
create policy "Users can read their own app profile"
  on public.app_profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own app profile"
  on public.app_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own app profile"
  on public.app_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table if not exists public.app_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_code text not null default 'free' check (plan_code in ('free', 'plus', 'pro')),
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'cancelled', 'expired')),
  source text not null default 'app' check (source in ('app', 'google_play', 'manual')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.app_subscriptions enable row level security;
revoke all on public.app_subscriptions from anon;
grant select on public.app_subscriptions to authenticated;
grant all on public.app_subscriptions to service_role;
create policy "Users can read their own subscription"
  on public.app_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.ai_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  model text not null,
  source text not null check (source in ('personal_key', 'shared_credit')),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  estimated_cost_usd numeric(14,8),
  request_id text,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_ledger_user_created_idx
  on public.ai_usage_ledger (user_id, created_at desc);
alter table public.ai_usage_ledger enable row level security;
revoke all on public.ai_usage_ledger from anon;
grant select on public.ai_usage_ledger to authenticated;
grant all on public.ai_usage_ledger to service_role;
create policy "Users can read their own AI usage"
  on public.ai_usage_ledger for select to authenticated
  using ((select auth.uid()) = user_id);

-- This table is intentionally inaccessible to anon/authenticated clients.
-- Only the trusted Edge Function service role may read or write encrypted credentials.
create table if not exists public.ai_provider_credentials (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('groq')),
  ciphertext text not null,
  nonce text not null,
  key_fingerprint text not null,
  key_version smallint not null default 1,
  validated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);

alter table public.ai_provider_credentials enable row level security;
revoke all on public.ai_provider_credentials from public, anon, authenticated;
grant all on public.ai_provider_credentials to service_role;

comment on table public.ai_provider_credentials is
  'Encrypted provider secrets. Never grant access to anon/authenticated; decrypt only inside trusted Edge Functions.';
comment on table public.ai_usage_ledger is
  'Append-only usage records for future app-owned free and paid quotas.';

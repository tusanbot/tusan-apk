-- Private in-app support inbox. Requests are tied to the authenticated user;
-- client users can create and read only their own requests.
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('problem', 'question', 'suggestion', 'other')),
  subject text not null check (char_length(subject) between 3 and 120),
  message text not null check (char_length(message) between 10 and 5000),
  contact_email text,
  contact_phone text,
  status text not null default 'new' check (status in ('new', 'in_progress', 'answered', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint support_requests_email_length check (contact_email is null or char_length(contact_email) <= 254),
  constraint support_requests_phone_length check (contact_phone is null or char_length(contact_phone) <= 32)
);

create index if not exists support_requests_user_created_idx
  on public.support_requests (user_id, created_at desc);

alter table public.support_requests enable row level security;
revoke all on public.support_requests from public, anon, authenticated;
grant insert, select on public.support_requests to authenticated;

create policy "Users can create their own support requests"
  on public.support_requests for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can read their own support requests"
  on public.support_requests for select to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.support_requests is
  'Private support and issue reports submitted from the Tosan Tools app. Only the owner can read their requests.';

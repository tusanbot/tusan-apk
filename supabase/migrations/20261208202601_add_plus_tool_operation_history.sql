create table if not exists public.tool_operation_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool_id text not null,
  tool_title text not null,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  storage_path text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tool_operation_history enable row level security;
grant select, insert, update, delete on public.tool_operation_history to authenticated;

create policy "Plus users manage their own tool history"
on public.tool_operation_history
for all
to authenticated
using (
  user_id = (select auth.uid())
  and coalesce((select public.get_my_entitlements() ->> 'plan_code') = 'plus', false)
)
with check (
  user_id = (select auth.uid())
  and coalesce((select public.get_my_entitlements() ->> 'plan_code') = 'plus', false)
);

insert into storage.buckets (id, name, public, file_size_limit)
values ('tusan-tool-history', 'tusan-tool-history', false, 52428800)
on conflict (id) do update
set public = false, file_size_limit = 52428800;

create policy "Plus users manage their own tool history files"
on storage.objects
for all
to authenticated
using (
  bucket_id = 'tusan-tool-history'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and coalesce((select public.get_my_entitlements() ->> 'plan_code') = 'plus', false)
)
with check (
  bucket_id = 'tusan-tool-history'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and coalesce((select public.get_my_entitlements() ->> 'plan_code') = 'plus', false)
);

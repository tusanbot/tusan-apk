create table if not exists public.app_announcements (
 id uuid primary key default gen_random_uuid(),
 title text not null check (char_length(title) between 1 and 120),
 body text not null check (char_length(body) between 1 and 4000),
 target_user_id uuid references auth.users(id) on delete cascade,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 published_at timestamptz not null default now()
);
create index if not exists app_announcements_published_idx on public.app_announcements(published_at desc);
create index if not exists app_announcements_target_idx on public.app_announcements(target_user_id,published_at desc);
create table if not exists public.app_notification_reads (
 announcement_id uuid not null references public.app_announcements(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 read_at timestamptz not null default now(),
 primary key (announcement_id,user_id)
);
alter table public.app_announcements enable row level security;
alter table public.app_notification_reads enable row level security;
revoke all on public.app_announcements from anon, authenticated;
revoke all on public.app_notification_reads from anon, authenticated;
grant all on public.app_announcements to service_role;
grant all on public.app_notification_reads to service_role;
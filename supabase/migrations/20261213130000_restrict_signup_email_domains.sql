-- Restrict account creation to established foreign and Iranian email providers.
-- Disposable/temporary mail domains are rejected by exact-domain allowlisting.
-- Supabase email confirmation must remain enabled in the Auth project settings.

create table if not exists public.allowed_email_domains (
  domain text primary key
    check (domain = lower(domain) and domain !~ '[^a-z0-9.-]' and position('.' in domain) > 0),
  provider_name text not null,
  provider_country text not null check (provider_country in ('foreign', 'iran')),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.allowed_email_domains enable row level security;
revoke all on table public.allowed_email_domains from public, anon, authenticated;
grant select, insert, update, delete on table public.allowed_email_domains to service_role;

insert into public.allowed_email_domains (domain, provider_name, provider_country) values
  ('gmail.com', 'Google Gmail', 'foreign'),
  ('googlemail.com', 'Google Gmail', 'foreign'),
  ('outlook.com', 'Microsoft Outlook', 'foreign'),
  ('hotmail.com', 'Microsoft Outlook', 'foreign'),
  ('live.com', 'Microsoft Outlook', 'foreign'),
  ('msn.com', 'Microsoft', 'foreign'),
  ('yahoo.com', 'Yahoo Mail', 'foreign'),
  ('yahoo.co.uk', 'Yahoo Mail', 'foreign'),
  ('icloud.com', 'Apple iCloud Mail', 'foreign'),
  ('me.com', 'Apple iCloud Mail', 'foreign'),
  ('mac.com', 'Apple iCloud Mail', 'foreign'),
  ('proton.me', 'Proton Mail', 'foreign'),
  ('protonmail.com', 'Proton Mail', 'foreign'),
  ('protonmail.ch', 'Proton Mail', 'foreign'),
  ('pm.me', 'Proton Mail', 'foreign'),
  ('fastmail.com', 'Fastmail', 'foreign'),
  ('gmx.com', 'GMX Mail', 'foreign'),
  ('gmx.de', 'GMX Mail', 'foreign'),
  ('zoho.com', 'Zoho Mail', 'foreign'),
  ('yandex.com', 'Yandex Mail', 'foreign'),
  ('yandex.ru', 'Yandex Mail', 'foreign'),
  ('tuta.com', 'Tuta Mail', 'foreign'),
  ('tutanota.com', 'Tuta Mail', 'foreign'),
  ('iran.ir', 'ایمیل ملی ایران', 'iran'),
  ('mail.iran.ir', 'ایمیل ملی ایران', 'iran'),
  ('post.ir', 'پست الکترونیکی ایران', 'iran'),
  ('mail.post.ir', 'پست الکترونیکی ایران', 'iran'),
  ('chmail.ir', 'چاپار', 'iran'),
  ('mailfa.com', 'میل‌فا', 'iran')
on conflict (domain) do update
set provider_name = excluded.provider_name,
    provider_country = excluded.provider_country,
    enabled = true;

create or replace function public.enforce_allowed_signup_email_domain()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_domain text;
begin
  v_email := pg_catalog.lower(pg_catalog.btrim(coalesce(new.email, '')));

  if v_email = '' or pg_catalog.length(v_email) > 320
     or pg_catalog.length(v_email) - pg_catalog.length(pg_catalog.replace(v_email, '@', '')) <> 1 then
    raise exception using
      errcode = '23514',
      message = 'برای ثبت‌نام باید از یک نشانی ایمیل معتبر استفاده کنید.';
  end if;

  v_domain := pg_catalog.split_part(v_email, '@', 2);

  if not exists (
    select 1
    from public.allowed_email_domains d
    where d.domain = v_domain
      and d.enabled = true
  ) then
    raise exception using
      errcode = '23514',
      message = 'دامنه ایمیل شما پشتیبانی نمی‌شود. از سرویس‌دهندگان معتبر ایرانی یا خارجی استفاده کنید.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_allowed_signup_email_domain() from public, anon, authenticated;

drop trigger if exists enforce_allowed_signup_email_domain on auth.users;
create trigger enforce_allowed_signup_email_domain
before insert or update of email on auth.users
for each row
execute function public.enforce_allowed_signup_email_domain();

comment on table public.allowed_email_domains is
  'Exact email provider domains accepted for new account registration; managed by service_role.';
comment on function public.enforce_allowed_signup_email_domain() is
  'Rejects signup or email changes unless the exact domain is enabled in allowed_email_domains.';

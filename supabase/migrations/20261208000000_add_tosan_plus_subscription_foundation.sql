-- Tosan app subscriptions: free + Tosan Plus, four purchase periods, central entitlements and payment groundwork.
create table if not exists public.subscription_plans (
  plan_code text primary key check (plan_code in ('free','plus')),
  title text not null, description text not null default '',
  entitlements jsonb not null default '{}'::jsonb, is_active boolean not null default true,
  display_order smallint not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
insert into public.subscription_plans(plan_code,title,description,entitlements,display_order) values
 ('free','رایگان','دسترسی پایه به ابزارهای توسن','{"ads_free":false,"tools":{}}'::jsonb,1),
 ('plus','توسن پلاس','دسترسی به امکانات ویژه و حذف تبلیغات','{"ads_free":true,"tools":{}}'::jsonb,2)
on conflict(plan_code) do update set title=excluded.title,description=excluded.description,entitlements=excluded.entitlements,display_order=excluded.display_order,updated_at=now();

create table if not exists public.subscription_periods (
 id uuid primary key default gen_random_uuid(), plan_code text not null references public.subscription_plans(plan_code) on delete cascade,
 duration_months smallint not null check(duration_months in(1,3,6,12)), price_amount bigint, currency text not null default 'IRR',
 checkout_enabled boolean not null default false, display_order smallint not null default 0,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(plan_code,duration_months),check(price_amount is null or price_amount>0)
);
insert into public.subscription_periods(plan_code,duration_months,price_amount,currency,checkout_enabled,display_order)
values('plus',1,null,'IRR',false,1),('plus',3,null,'IRR',false,2),('plus',6,null,'IRR',false,3),('plus',12,null,'IRR',false,4)
on conflict(plan_code,duration_months) do nothing;

alter table public.app_subscriptions add column if not exists period_months smallint,
 add column if not exists cancel_at_period_end boolean not null default false,
 add column if not exists payment_provider text,
 add column if not exists provider_subscription_id text,
 add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.app_subscriptions drop constraint if exists app_subscriptions_period_months_check;
alter table public.app_subscriptions add constraint app_subscriptions_period_months_check check(period_months is null or period_months in(1,3,6,12));
create unique index if not exists app_subscriptions_provider_subscription_uidx on public.app_subscriptions(payment_provider,provider_subscription_id) where payment_provider is not null and provider_subscription_id is not null;

create table if not exists public.tool_access_rules(
 feature_code text primary key,free_access boolean not null default true,free_limit integer,plus_access boolean not null default true,plus_limit integer,
 reset_period text not null default 'monthly' check(reset_period in('daily','monthly','lifetime')),updated_at timestamptz not null default now(),
 check(free_limit is null or free_limit>=0),check(plus_limit is null or plus_limit>=0)
);
create table if not exists public.app_usage_counters(
 user_id uuid not null references auth.users(id) on delete cascade,feature_code text not null references public.tool_access_rules(feature_code) on delete cascade,
 period_start timestamptz not null,period_end timestamptz,usage_count integer not null default 0 check(usage_count>=0),updated_at timestamptz not null default now(),
 primary key(user_id,feature_code,period_start)
);
create index if not exists app_usage_counters_user_idx on public.app_usage_counters(user_id,updated_at desc);
create table if not exists public.app_usage_events(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,feature_code text not null,
 subscription_plan text not null check(subscription_plan in('free','plus')),allowed boolean not null,usage_count integer,created_at timestamptz not null default now()
);
create index if not exists app_usage_events_user_created_idx on public.app_usage_events(user_id,created_at desc);

create table if not exists public.subscription_orders(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 plan_code text not null references public.subscription_plans(plan_code),duration_months smallint not null check(duration_months in(1,3,6,12)),
 amount bigint not null check(amount>0),currency text not null default 'IRR',
 status text not null default 'pending' check(status in('pending','paid','failed','expired','refunded')),
 payment_provider text,provider_order_id text,idempotency_key text not null,verified_at timestamptz,
 metadata jsonb not null default '{}'::jsonb,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(user_id,idempotency_key)
);
create index if not exists subscription_orders_user_created_idx on public.subscription_orders(user_id,created_at desc);
create unique index if not exists subscription_orders_provider_order_uidx on public.subscription_orders(payment_provider,provider_order_id) where payment_provider is not null and provider_order_id is not null;
create table if not exists public.subscription_payment_events(
 id uuid primary key default gen_random_uuid(),payment_provider text not null,provider_event_id text not null,
 order_id uuid references public.subscription_orders(id) on delete set null,event_type text not null,payload jsonb not null default '{}'::jsonb,
 processed_at timestamptz,created_at timestamptz not null default now(),unique(payment_provider,provider_event_id)
);

alter table public.subscription_plans enable row level security;
alter table public.subscription_periods enable row level security;
alter table public.tool_access_rules enable row level security;
alter table public.app_usage_counters enable row level security;
alter table public.app_usage_events enable row level security;
alter table public.subscription_orders enable row level security;
alter table public.subscription_payment_events enable row level security;
revoke all on public.subscription_plans,public.subscription_periods,public.tool_access_rules from anon,authenticated;
grant select on public.subscription_plans,public.subscription_periods,public.tool_access_rules to anon,authenticated;
create policy "Public can read active subscription plans" on public.subscription_plans for select to anon,authenticated using(is_active);
create policy "Public can read enabled subscription periods" on public.subscription_periods for select to anon,authenticated using(exists(select 1 from public.subscription_plans p where p.plan_code=subscription_periods.plan_code and p.is_active));
revoke all on public.app_usage_counters,public.app_usage_events from anon;
grant select on public.app_usage_counters,public.app_usage_events to authenticated;
grant all on public.app_usage_counters,public.app_usage_events to service_role;
create policy "Users can read their own usage counters" on public.app_usage_counters for select to authenticated using((select auth.uid())=user_id);
create policy "Users can read their own usage events" on public.app_usage_events for select to authenticated using((select auth.uid())=user_id);
revoke all on public.subscription_orders from anon;
grant select on public.subscription_orders to authenticated;
grant all on public.subscription_orders to service_role;
create policy "Users can read their own subscription orders" on public.subscription_orders for select to authenticated using((select auth.uid())=user_id);
revoke all on public.subscription_payment_events from public,anon,authenticated;
grant all on public.subscription_payment_events to service_role;

create or replace function public.get_my_entitlements() returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();v_plan text:='free';v_entitlements jsonb:='{"ads_free":false,"tools":{}}'::jsonb;v_subscription jsonb:=null;
begin
 if v_user is null then return jsonb_build_object('authenticated',false,'plan_code','free','plan_title','رایگان','ads_free',false,'entitlements',v_entitlements,'subscription',null);end if;
 select s.plan_code,to_jsonb(s) into v_plan,v_subscription from public.app_subscriptions s where s.user_id=v_user and s.status in('active','trialing') and(s.current_period_end is null or s.current_period_end>now()) limit 1;
 if v_plan is null then v_plan:='free';v_subscription:=null;end if;
 select p.entitlements into v_entitlements from public.subscription_plans p where p.plan_code=v_plan and p.is_active;
 if v_entitlements is null then v_plan:='free';v_entitlements:='{"ads_free":false,"tools":{}}'::jsonb;end if;
 return jsonb_build_object('authenticated',true,'plan_code',v_plan,'plan_title',case when v_plan='plus' then 'توسن پلاس' else 'رایگان' end,
 'ads_free',coalesce((v_entitlements->>'ads_free')::boolean,false),'entitlements',v_entitlements,'subscription',v_subscription);
end;$$;

create or replace function public.consume_tool_usage(p_feature_code text) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();v_plan text:='free';v_rule public.tool_access_rules%rowtype;v_limit integer;v_access boolean;v_start timestamptz;v_end timestamptz;v_count integer;
begin
 if v_user is null then return jsonb_build_object('allowed',false,'reason','authentication_required');end if;
 if p_feature_code is null or length(p_feature_code)>120 then return jsonb_build_object('allowed',false,'reason','invalid_feature');end if;
 select s.plan_code into v_plan from public.app_subscriptions s where s.user_id=v_user and s.status in('active','trialing') and(s.current_period_end is null or s.current_period_end>now()) limit 1;
 if v_plan is null then v_plan:='free';end if;
 select * into v_rule from public.tool_access_rules where feature_code=p_feature_code;
 if not found then return jsonb_build_object('allowed',true,'tracked',false,'plan_code',v_plan);end if;
 if v_plan='plus' then v_access:=v_rule.plus_access;v_limit:=v_rule.plus_limit;else v_access:=v_rule.free_access;v_limit:=v_rule.free_limit;end if;
 if not v_access then
  insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed) values(v_user,p_feature_code,v_plan,false);
  return jsonb_build_object('allowed',false,'reason','plan_required','required_plan','plus','plan_code',v_plan);
 end if;
 if v_rule.reset_period='daily' then v_start:=date_trunc('day',now());v_end:=v_start+interval '1 day';
 elsif v_rule.reset_period='lifetime' then v_start:='epoch'::timestamptz;v_end:=null;
 else v_start:=date_trunc('month',now());v_end:=v_start+interval '1 month';end if;
 insert into public.app_usage_counters(user_id,feature_code,period_start,period_end,usage_count) values(v_user,p_feature_code,v_start,v_end,1)
 on conflict(user_id,feature_code,period_start) do update set usage_count=public.app_usage_counters.usage_count+1,updated_at=now()
 where v_limit is null or public.app_usage_counters.usage_count<v_limit returning usage_count into v_count;
 if v_count is null then
  select usage_count into v_count from public.app_usage_counters where user_id=v_user and feature_code=p_feature_code and period_start=v_start;
  insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed,usage_count) values(v_user,p_feature_code,v_plan,false,v_count);
  return jsonb_build_object('allowed',false,'reason','quota_exceeded','limit',v_limit,'used',v_count,'plan_code',v_plan);
 end if;
 insert into public.app_usage_events(user_id,feature_code,subscription_plan,allowed,usage_count) values(v_user,p_feature_code,v_plan,true,v_count);
 return jsonb_build_object('allowed',true,'tracked',true,'limit',v_limit,'used',v_count,'remaining',case when v_limit is null then null else greatest(v_limit-v_count,0) end,'plan_code',v_plan);
end;$$;
revoke all on function public.get_my_entitlements() from public,anon;
grant execute on function public.get_my_entitlements() to authenticated;
revoke all on function public.consume_tool_usage(text) from public,anon;
grant execute on function public.consume_tool_usage(text) to authenticated;
comment on table public.subscription_orders is 'Payment orders are created and verified only by trusted server-side payment adapters; never trust client payment callbacks.';
comment on table public.subscription_payment_events is 'Idempotent payment webhook event log; service role only.';
comment on function public.consume_tool_usage(text) is 'Atomic quota enforcement. Limits are read from tool_access_rules and cannot be supplied by the client.';
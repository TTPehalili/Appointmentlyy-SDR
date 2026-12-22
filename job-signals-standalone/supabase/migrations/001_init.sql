-- ============================================================================
-- Job Signals Standalone (VA & Freelancer Edition) — Collision-Free Schema
-- Safe to run inside Appointmentlyy SDR's Supabase project (all objects js_*)
-- Does NOT touch public.profiles or auth.users triggers.
-- ============================================================================

create extension if not exists pgcrypto;

create or replace function public.js_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. js_profiles
create table if not exists public.js_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  notify_email text not null,
  plan text not null default 'free' check (plan in ('free', 'starter_39', 'unlimited_50')),
  is_unlimited boolean not null default false,
  enrichment_credits integer not null default 0 check (enrichment_credits >= 0),
  daily_enrichment_cap integer not null default 150 check (daily_enrichment_cap >= 0),
  daily_search_cap integer not null default 5 check (daily_search_cap >= 0),
  max_watchers integer not null default 0 check (max_watchers >= 0),
  max_industries_per_watcher integer not null default 2 check (max_industries_per_watcher >= 0),
  playbook_unlocked boolean not null default false,
  playbook_tier text not null default 'none' check (playbook_tier in ('none', 'core', 'complete')),
  plan_expires_at timestamptz,
  last_active_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_js_profiles_updated_at on public.js_profiles;
create trigger trg_js_profiles_updated_at
  before update on public.js_profiles
  for each row execute function public.js_set_updated_at();

create or replace function public.js_guard_profile_protected_fields()
returns trigger language plpgsql as $$
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    if new.plan is distinct from old.plan
       or new.is_unlimited is distinct from old.is_unlimited
       or new.enrichment_credits is distinct from old.enrichment_credits
       or new.daily_enrichment_cap is distinct from old.daily_enrichment_cap
       or new.daily_search_cap is distinct from old.daily_search_cap
       or new.max_watchers is distinct from old.max_watchers
       or new.max_industries_per_watcher is distinct from old.max_industries_per_watcher
       or new.playbook_unlocked is distinct from old.playbook_unlocked
       or new.playbook_tier is distinct from old.playbook_tier
       or new.plan_expires_at is distinct from old.plan_expires_at then
      raise exception 'Protected billing/credit fields can only be updated by the server.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_js_profiles_guard on public.js_profiles;
create trigger trg_js_profiles_guard
  before update on public.js_profiles
  for each row execute function public.js_guard_profile_protected_fields();

-- 2. js_signal_watchers
create table if not exists public.js_signal_watchers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.js_profiles (user_id) on delete cascade,
  name text not null,
  mode text not null default 'role' check (mode in ('role', 'description')),
  role_query text not null default '',
  description_query text not null default '',
  industries text[] not null default '{}',
  countries text[] not null default '{"US"}',
  workplace_type text not null default 'any' check (workplace_type in ('any', 'remote', 'hybrid', 'onsite')),
  linkedin_only boolean not null default true,
  frequency text not null default 'every_48h' check (frequency in ('daily', 'every_48h', 'weekly')),
  query_hash text not null,
  is_active boolean not null default true,
  last_run_at timestamptz,
  last_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_js_watcher_has_query check (
    length(trim(role_query)) > 0 or length(trim(description_query)) > 0
  )
);

create index if not exists idx_js_watchers_user on public.js_signal_watchers (user_id, is_active);
create index if not exists idx_js_watchers_cron on public.js_signal_watchers (is_active, frequency, last_run_at);
create index if not exists idx_js_watchers_hash on public.js_signal_watchers (query_hash) where is_active = true;

drop trigger if exists trg_js_watchers_updated_at on public.js_signal_watchers;
create trigger trg_js_watchers_updated_at
  before update on public.js_signal_watchers
  for each row execute function public.js_set_updated_at();

-- 3. js_watcher_seen_postings
create table if not exists public.js_watcher_seen_postings (
  watcher_id uuid not null references public.js_signal_watchers (id) on delete cascade,
  posting_id text not null,
  company_name text not null,
  company_domain text not null default '',
  linkedin_industry text not null default '',
  job_title text not null,
  job_url text not null default '',
  matched_terms text[] not null default '{}',
  job_excerpt text not null default '',
  posted_at date,
  first_seen_at timestamptz not null default now(),
  notified_at timestamptz,
  primary key (watcher_id, posting_id)
);

create index if not exists idx_js_seen_unnotified
  on public.js_watcher_seen_postings (watcher_id, first_seen_at desc)
  where notified_at is null;

-- 4. js_company_industry_cache
create table if not exists public.js_company_industry_cache (
  company_domain text primary key,
  linkedin_industry text not null default '',
  raw_industry text not null default '',
  company_name text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists idx_js_industry_label on public.js_company_industry_cache (linkedin_industry);

-- 5. js_enriched_leads
create table if not exists public.js_enriched_leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.js_profiles (user_id) on delete cascade,
  watcher_id uuid references public.js_signal_watchers (id) on delete set null,
  company_name text not null,
  company_domain text not null default '',
  linkedin_industry text not null default '',
  job_title text not null default '',
  job_url text not null default '',
  matched_terms text[] not null default '{}',
  job_excerpt text not null default '',
  contact_name text not null default '',
  contact_title text not null default '',
  email text not null default '',
  phone text not null default '',
  linkedin_url text not null default '',
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index if not exists idx_js_leads_user_created on public.js_enriched_leads (user_id, created_at desc);
create index if not exists idx_js_leads_user_domain on public.js_enriched_leads (user_id, company_domain);

-- 6. js_credit_ledger
create table if not exists public.js_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.js_profiles (user_id) on delete cascade,
  delta integer not null,
  balance_after integer not null check (balance_after >= 0),
  reason text not null check (reason in ('plan_grant', 'topup', 'enrichment', 'unlimited_enrichment', 'refund', 'admin_adjustment')),
  meta_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_js_ledger_user on public.js_credit_ledger (user_id, created_at desc);

-- 7. js_payment_requests (Wise QR)
create table if not exists public.js_payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.js_profiles (user_id) on delete cascade,
  plan text not null check (plan in ('starter_39', 'unlimited_50')),
  amount_usd numeric(10, 2) not null check (amount_usd > 0),
  reference_code text not null unique,
  payer_name text not null,
  transfer_id text not null default '',
  receipt_path text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text not null default '',
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_js_payments_status on public.js_payment_requests (status, created_at desc);
create index if not exists idx_js_payments_user on public.js_payment_requests (user_id, created_at desc);

-- RLS Policies
alter table public.js_profiles enable row level security;
alter table public.js_signal_watchers enable row level security;
alter table public.js_watcher_seen_postings enable row level security;
alter table public.js_company_industry_cache enable row level security;
alter table public.js_enriched_leads enable row level security;
alter table public.js_credit_ledger enable row level security;
alter table public.js_payment_requests enable row level security;

create policy "js_profiles_select_own" on public.js_profiles for select using (auth.uid() = user_id);
create policy "js_profiles_update_own" on public.js_profiles for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "js_watchers_all_own" on public.js_signal_watchers for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "js_seen_select_own" on public.js_watcher_seen_postings for select using (
  exists (select 1 from public.js_signal_watchers w where w.id = watcher_id and w.user_id = auth.uid())
);
create policy "js_industry_cache_select_auth" on public.js_company_industry_cache for select to authenticated using (true);
create policy "js_leads_select_own" on public.js_enriched_leads for select using (auth.uid() = user_id);
create policy "js_leads_delete_own" on public.js_enriched_leads for delete using (auth.uid() = user_id);
create policy "js_ledger_select_own" on public.js_credit_ledger for select using (auth.uid() = user_id);
create policy "js_payments_select_own" on public.js_payment_requests for select using (auth.uid() = user_id);
create policy "js_payments_insert_own" on public.js_payment_requests for insert with check (auth.uid() = user_id and status = 'pending');

-- Atomic RPCs (service_role only)
create or replace function public.js_deduct_enrichment_credits(
  p_user_id uuid,
  p_amount integer,
  p_meta jsonb default '{}'::jsonb
)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_balance integer;
  v_unlimited boolean;
  v_new_balance integer;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'Deduction amount must be positive.';
  end if;

  select enrichment_credits, is_unlimited into v_balance, v_unlimited
    from public.js_profiles where user_id = p_user_id for update;

  if not found then raise exception 'User profile not found.'; end if;

  if v_unlimited then
    insert into public.js_credit_ledger (user_id, delta, balance_after, reason, meta_json)
    values (p_user_id, 0, v_balance, 'unlimited_enrichment', coalesce(p_meta, '{}'::jsonb));
    return v_balance;
  end if;

  if v_balance < p_amount then
    raise exception 'Insufficient enrichment credits (have %, need %).', v_balance, p_amount;
  end if;

  v_new_balance := v_balance - p_amount;
  update public.js_profiles set enrichment_credits = v_new_balance where user_id = p_user_id;

  insert into public.js_credit_ledger (user_id, delta, balance_after, reason, meta_json)
  values (p_user_id, -p_amount, v_new_balance, 'enrichment', coalesce(p_meta, '{}'::jsonb));

  return v_new_balance;
end;
$$;

create or replace function public.js_approve_payment_request(
  p_request_id uuid,
  p_admin_note text default ''
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_req public.js_payment_requests%rowtype;
  v_balance integer;
  v_new_balance integer;
  v_expires timestamptz;
begin
  select * into v_req from public.js_payment_requests where id = p_request_id for update;
  if not found then raise exception 'Payment request not found.'; end if;
  if v_req.status <> 'pending' then raise exception 'Payment request is already %.', v_req.status; end if;

  select enrichment_credits into v_balance from public.js_profiles where user_id = v_req.user_id for update;
  v_expires := now() + interval '30 days';

  if v_req.plan = 'unlimited_50' then
    v_new_balance := v_balance;
    update public.js_profiles
       set plan = 'unlimited_50', is_unlimited = true, daily_enrichment_cap = 150,
           daily_search_cap = 50, max_watchers = 8, max_industries_per_watcher = 5,
           playbook_unlocked = true, playbook_tier = 'complete', plan_expires_at = v_expires
     where user_id = v_req.user_id;

    insert into public.js_credit_ledger (user_id, delta, balance_after, reason, meta_json)
    values (v_req.user_id, 0, v_new_balance, 'plan_grant',
            jsonb_build_object('plan', 'unlimited_50', 'reference_code', v_req.reference_code));
  else
    v_new_balance := v_balance + 100;
    update public.js_profiles
       set plan = 'starter_39', is_unlimited = false, enrichment_credits = v_new_balance,
           daily_enrichment_cap = 100, daily_search_cap = 20, max_watchers = 2,
           max_industries_per_watcher = 2, playbook_unlocked = true, playbook_tier = 'core',
           plan_expires_at = v_expires
     where user_id = v_req.user_id;

    insert into public.js_credit_ledger (user_id, delta, balance_after, reason, meta_json)
    values (v_req.user_id, 100, v_new_balance, 'plan_grant',
            jsonb_build_object('plan', 'starter_39', 'reference_code', v_req.reference_code));
  end if;

  update public.js_payment_requests
     set status = 'approved', admin_note = coalesce(p_admin_note, ''), reviewed_at = now()
   where id = p_request_id;

  return jsonb_build_object('user_id', v_req.user_id, 'plan', v_req.plan, 'reference_code', v_req.reference_code, 'expires_at', v_expires);
end;
$$;

revoke all on function public.js_deduct_enrichment_credits(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.js_deduct_enrichment_credits(uuid, integer, jsonb) to service_role;
revoke all on function public.js_approve_payment_request(uuid, text) from public, anon, authenticated;
grant execute on function public.js_approve_payment_request(uuid, text) to service_role;

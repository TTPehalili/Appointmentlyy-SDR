-- Rep certificates: one row per certificate issued (Admin issuing to a member, or a rep passing the
-- certification gate). The public page /certificate/<id> shows one row, looked up by id, through the app
-- server (src/lib/server/certificateStore.ts). Additive and idempotent: safe to run more than once.
--
-- Why a new table: public.rep_certifications references public.profiles(id) and public.campaigns(id), but
-- the app identifies reps by public.tenant_members(id), so its upserts never stored a row.
--
-- Service role only: RLS on, no policies, nothing granted to anon or authenticated.

create table if not exists public.rep_certificates (
  certificate_id     text primary key
                     check (certificate_id ~ '^CERT-([0-9]{4}-[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}|BORIS-[0-9]{4}-[A-HJ-NP-Z2-9]{6})$'),
  tenant_code        text not null references public.tenants(code) on update cascade,
  rep_member_id      uuid references public.tenant_members(id) on delete set null,
  rep_name           text not null check (char_length(rep_name) between 1 and 120),
  campaign_name      text not null check (char_length(campaign_name) between 1 and 120),
  track_name         text not null default '' check (char_length(track_name) <= 200),
  score              numeric(4,1) not null check (score >= 0 and score <= 100),
  verification_hash  text not null check (verification_hash ~ '^[0-9A-F]{16}$'),
  issued_by_email    text not null default '',
  issued_by_name     text not null default '',
  source             text not null default 'issued' check (source in ('issued', 'attempt')),
  issued_at          timestamptz not null default now()
);

create index if not exists rep_certificates_tenant_idx on public.rep_certificates (tenant_code, issued_at desc);

alter table public.rep_certificates enable row level security;
revoke all on table public.rep_certificates from anon, authenticated;

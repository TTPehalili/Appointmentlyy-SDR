-- Owner Calendar: personal Google Calendar + Meet booking pages, recurring client invites & reminders.
-- Read/written only by the server with the service-role key (RLS on, no public policies).
create table if not exists public.owner_calendar_state (
  id          text primary key default 'default' check (id = 'default'),
  value       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

alter table public.owner_calendar_state enable row level security;
revoke all on public.owner_calendar_state from anon, authenticated;

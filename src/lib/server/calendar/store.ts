/**
 * Server-only storage for Owner Calendar state.
 * Uses Supabase `public.owner_calendar_state` when available, and gracefully falls back to a local JSON file
 * if Supabase is not configured or the migration table has not been applied yet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { defaultCalendarState, type CalendarState } from '@/lib/calendar/types';
import { demoRefusesSupabase } from '@/lib/server/demoGuard';

export type CalendarBackend = 'supabase' | 'file';

const TABLE = 'owner_calendar_state';
const ROW_ID = 'default';

let cachedClient: SupabaseClient | null | undefined;
let supabaseTableAvailable: boolean | null = null;

function getSupabase(): SupabaseClient | null {
  if (demoRefusesSupabase()) return null;
  if (cachedClient !== undefined) return cachedClient;
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) {
    cachedClient = null;
    return null;
  }
  cachedClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cachedClient;
}

function filePath(): string {
  const dir = (process.env.TENANCY_DATA_DIR || path.join(process.cwd(), '.data')).trim();
  return path.join(dir, 'owner_calendar.json');
}

function normalizeState(raw: Partial<CalendarState> | null | undefined): CalendarState {
  const base = defaultCalendarState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    hostName: typeof raw.hostName === 'string' && raw.hostName.trim() ? raw.hostName : base.hostName,
    hostEmail: typeof raw.hostEmail === 'string' && raw.hostEmail.trim() ? raw.hostEmail : base.hostEmail,
    hostTimezone: typeof raw.hostTimezone === 'string' && raw.hostTimezone.trim() ? raw.hostTimezone : base.hostTimezone,
    blackoutDates: Array.isArray(raw.blackoutDates) ? raw.blackoutDates.filter((d): d is string => typeof d === 'string') : base.blackoutDates,
    availability: raw.availability && typeof raw.availability === 'object' ? { ...base.availability, ...raw.availability } : base.availability,
    google: raw.google && typeof raw.google === 'object' && raw.google.refreshToken ? raw.google : null,
    eventTypes: Array.isArray(raw.eventTypes) && raw.eventTypes.length > 0 ? raw.eventTypes : base.eventTypes,
    bookings: Array.isArray(raw.bookings) ? raw.bookings : [],
  };
}

function readFileState(): CalendarState {
  try {
    const text = fs.readFileSync(filePath(), 'utf8');
    return normalizeState(JSON.parse(text) as Partial<CalendarState>);
  } catch {
    return defaultCalendarState();
  }
}

function writeFileState(state: CalendarState): void {
  const target = filePath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(state, null, 2), 'utf8');
}

export async function loadCalendarState(): Promise<{ state: CalendarState; backend: CalendarBackend; needsMigration: boolean }> {
  const sb = getSupabase();
  if (sb && supabaseTableAvailable !== false) {
    const { data, error } = await sb.from(TABLE).select('value').eq('id', ROW_ID).maybeSingle();
    if (!error) {
      supabaseTableAvailable = true;
      return { state: normalizeState((data?.value ?? null) as Partial<CalendarState> | null), backend: 'supabase', needsMigration: false };
    }
    const msg = error.message || '';
    if (/does not exist|relation|schema cache|42P01|PGRST205/i.test(msg)) {
      supabaseTableAvailable = false;
      return { state: readFileState(), backend: 'file', needsMigration: true };
    }
    console.error('[calendar/store] supabase read error:', msg);
  }
  return { state: readFileState(), backend: 'file', needsMigration: Boolean(sb && supabaseTableAvailable === false) };
}

export async function saveCalendarState(state: CalendarState): Promise<{ backend: CalendarBackend; needsMigration: boolean }> {
  const clean = normalizeState(state);
  const sb = getSupabase();
  if (sb && supabaseTableAvailable !== false) {
    const { error } = await sb.from(TABLE).upsert(
      { id: ROW_ID, value: clean, updated_at: new Date().toISOString() },
      { onConflict: 'id' },
    );
    if (!error) {
      supabaseTableAvailable = true;
      return { backend: 'supabase', needsMigration: false };
    }
    const msg = error.message || '';
    if (/does not exist|relation|schema cache|42P01|PGRST205/i.test(msg)) {
      supabaseTableAvailable = false;
      writeFileState(clean);
      return { backend: 'file', needsMigration: true };
    }
    console.error('[calendar/store] supabase write error:', msg);
  }
  writeFileState(clean);
  return { backend: 'file', needsMigration: Boolean(sb && supabaseTableAvailable === false) };
}

/** Serialized read-modify-write helper for single-process safety. */
const g = globalThis as typeof globalThis & { __calLock?: Promise<unknown> };

export function mutateCalendarState<T>(fn: (state: CalendarState) => Promise<{ state: CalendarState; result: T }> | { state: CalendarState; result: T }): Promise<T> {
  const prev = g.__calLock ?? Promise.resolve();
  const next = prev.then(async () => {
    const { state } = await loadCalendarState();
    const { state: updated, result } = await fn(state);
    await saveCalendarState(updated);
    return result;
  });
  g.__calLock = next.catch(() => undefined);
  return next;
}

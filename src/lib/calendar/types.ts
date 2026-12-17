/** Shared types and defaults for the built-in Appointmentlyy Calendar, Booking Pages & Recurring Invites. */

export type WeekdayKey = '0' | '1' | '2' | '3' | '4' | '5' | '6'; // 0 = Sun ... 6 = Sat

export interface DayAvailability {
  enabled: boolean;
  /** 24h local time in hostTimezone, e.g. "09:00" */
  start: string;
  /** 24h local time in hostTimezone, e.g. "22:00" */
  end: string;
}

export type WeeklyAvailability = Record<WeekdayKey, DayAvailability>;

export interface GoogleConnection {
  email: string;
  calendarId: string;
  accessToken: string;
  refreshToken: string;
  expiryMs: number;
  connectedAt: string;
}

export interface EventType {
  id: string;
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
  bufferBefore: number;
  bufferAfter: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  active: boolean;
  remindersEnabled: boolean;
  /** Optional SDR portfolio observer: displayed on the booking page & auto-invited (personal Gmail) to observe while host facilitates. */
  observerName?: string;
  observerRole?: string;
  observerEmail?: string;
}

export type RecurrenceFrequency = 'none' | 'weekly' | 'biweekly' | 'monthly';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  /** Optional total occurrences (e.g. 12 for a 90-day weekly pilot). */
  count?: number;
  /** Optional inclusive end date (YYYY-MM-DD). */
  until?: string;
}

export interface CalendarAttendee {
  name: string;
  email: string;
}

export interface ReminderReceipt {
  h24?: string;
  h1?: string;
}

export interface CalendarBooking {
  id: string;
  kind: 'booking' | 'direct';
  eventTypeId?: string;
  slug?: string;
  title: string;
  description: string;
  startIso: string;
  endIso: string;
  durationMinutes: number;
  guestTimezone: string;
  attendees: CalendarAttendee[];
  recurrence: RecurrenceRule;
  googleEventId?: string;
  meetUrl?: string;
  status: 'confirmed' | 'cancelled';
  cancelToken: string;
  icsUid: string;
  sequence: number;
  remindersEnabled: boolean;
  /** Keyed by occurrence startIso -> { h24, h1 } timestamps when sent. */
  remindersSent: Record<string, ReminderReceipt>;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarState {
  hostName: string;
  hostEmail: string;
  hostTimezone: string;
  /** YYYY-MM-DD dates in hostTimezone that are completely blocked (holidays, travel). */
  blackoutDates: string[];
  availability: WeeklyAvailability;
  google: GoogleConnection | null;
  eventTypes: EventType[];
  bookings: CalendarBooking[];
}

export interface PublicCalendarConnection {
  connected: boolean;
  email: string | null;
  calendarId: string | null;
  connectedAt: string | null;
}

export const DEFAULT_AVAILABILITY: WeeklyAvailability = {
  '0': { enabled: false, start: '09:00', end: '18:00' },
  '1': { enabled: true, start: '09:00', end: '23:00' },
  '2': { enabled: true, start: '09:00', end: '23:00' },
  '3': { enabled: true, start: '09:00', end: '23:00' },
  '4': { enabled: true, start: '09:00', end: '23:00' },
  '5': { enabled: true, start: '09:00', end: '23:00' },
  '6': { enabled: false, start: '09:00', end: '18:00' },
};

export const DEFAULT_EVENT_TYPES: EventType[] = [
  {
    id: 'evt-kickoff',
    slug: 'kickoff',
    title: 'Project Kickoff Call',
    description: '30-minute onboarding and kickoff walkthrough to align on your white-label build, integrations, and Week 1 milestones.',
    durationMinutes: 30,
    bufferBefore: 10,
    bufferAfter: 10,
    minNoticeHours: 4,
    maxDaysAhead: 45,
    active: true,
    remindersEnabled: true,
  },
  {
    id: 'evt-discovery',
    slug: '30min',
    title: 'Appointmentlyy Discovery & Demo',
    description: '30-minute walkthrough of Appointmentlyy’s BYOK outbound engine, live buying signals, and white-label SDR architecture.',
    durationMinutes: 30,
    bufferBefore: 10,
    bufferAfter: 10,
    minNoticeHours: 4,
    maxDaysAhead: 30,
    active: true,
    remindersEnabled: true,
  },
];

export function defaultCalendarState(): CalendarState {
  return {
    hostName: 'Emil L. Halili',
    hostEmail: 'emil@appointmentlyy.com',
    hostTimezone: 'Asia/Manila',
    blackoutDates: [
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ],
    availability: { ...DEFAULT_AVAILABILITY },
    google: null,
    eventTypes: DEFAULT_EVENT_TYPES.map((e) => ({ ...e })),
    bookings: [],
  };
}

export function publicGoogleOf(g: GoogleConnection | null): PublicCalendarConnection {
  if (!g) return { connected: false, email: null, calendarId: null, connectedAt: null };
  return { connected: true, email: g.email, calendarId: g.calendarId, connectedAt: g.connectedAt };
}

export function slugifyEvent(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

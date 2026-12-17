'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import { Calendar, CheckCircle2, Clock, Globe, Video } from 'lucide-react';

interface PublicBookingData {
  success: boolean;
  error?: string;
  hostName: string;
  hostTimezone: string;
  googleConnected: boolean;
  eventType: {
    id: string;
    slug: string;
    title: string;
    description: string;
    durationMinutes: number;
    observerName?: string | null;
    observerRole?: string | null;
  };
  slots: string[];
}

interface ConfirmedBooking {
  id: string;
  title: string;
  startIso: string;
  endIso: string;
  durationMinutes: number;
  guestTimezone: string;
  meetUrl: string | null;
  manageUrl: string;
}

const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Asia/Manila',
  'Asia/Singapore',
  'Australia/Sydney',
  'UTC',
];

function formatDayKey(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

function formatDayLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

function formatTime(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
}

function formatFull(iso: string, tz: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(new Date(iso));
}

function PublicBookingContent() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug ?? '');
  const [data, setData] = React.useState<PublicBookingData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [tz, setTz] = React.useState('America/New_York');
  const [selectedDay, setSelectedDay] = React.useState<string>('');
  const [selectedSlot, setSelectedSlot] = React.useState<string>('');
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [guestCc, setGuestCc] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState<ConfirmedBooking | null>(null);

  React.useEffect(() => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setTz(detected);
    } catch {
      // keep default
    }
  }, []);

  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(`/api/calendar/public/${encodeURIComponent(slug)}?days=28`)
      .then((r) => r.json())
      .then((j: PublicBookingData) => {
        if (!alive) return;
        if (!j.success) {
          setError(j.error || 'Booking page not found.');
        } else {
          setData(j);
        }
      })
      .catch(() => {
        if (alive) setError('Could not load booking availability.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [slug]);

  const slotsByDay = React.useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of data?.slots ?? []) {
      const key = formatDayKey(s, tz);
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [data, tz]);

  const days = React.useMemo(() => Array.from(slotsByDay.keys()).sort(), [slotsByDay]);

  React.useEffect(() => {
    if (days.length > 0 && (!selectedDay || !slotsByDay.has(selectedDay))) {
      setSelectedDay(days[0]);
      setSelectedSlot('');
    }
  }, [days, selectedDay, slotsByDay]);

  const tzOptions = React.useMemo(() => (TIMEZONES.includes(tz) ? TIMEZONES : [tz, ...TIMEZONES]), [tz]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot || !name.trim() || !email.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const guestEmails = guestCc
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch(`/api/calendar/public/${encodeURIComponent(slug)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startIso: selectedSlot,
          name: name.trim(),
          email: email.trim(),
          guestEmails,
          timezone: tz,
          notes: notes.trim(),
        }),
      });
      const j = (await res.json()) as { success?: boolean; error?: string; booking?: ConfirmedBooking };
      if (!res.ok || !j.success || !j.booking) {
        setError(j.error || 'Could not complete booking.');
      } else {
        setConfirmed(j.booking);
      }
    } catch {
      setError('Network error while booking. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f7f8] text-[#111827]">
      <header className="bg-[#111114] px-6 py-4 text-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <span className="text-base font-bold tracking-tight">Appointmentlyy</span>
          <span className="text-xs font-medium uppercase tracking-widest text-rose-400">Schedule a meeting</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8">
        {loading && (
          <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
            Loading live availability...
          </div>
        )}

        {!loading && error && !data && (
          <div className="rounded-xl border border-red-200 bg-white p-8 text-center">
            <p className="text-base font-semibold text-gray-900">{error}</p>
          </div>
        )}

        {!loading && confirmed && (
          <div className="mx-auto max-w-lg rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
            <div className="mb-4 flex items-center gap-2 text-emerald-600">
              <CheckCircle2 className="size-6" />
              <span className="text-sm font-semibold uppercase tracking-wider">Confirmed</span>
            </div>
            <h1 className="text-2xl font-bold text-gray-900">{confirmed.title}</h1>
            <p className="mt-2 text-sm text-gray-600">
              A calendar invite (.ics) has been sent to <strong>{email}</strong> from <strong>emil@appointmentlyy.com</strong>.
            </p>
            <div className="mt-5 space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm">
              <div className="flex items-center gap-2">
                <Calendar className="size-4 text-gray-500" />
                <span>{formatFull(confirmed.startIso, tz)}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-gray-500" />
                <span>{confirmed.durationMinutes} minutes</span>
              </div>
              {confirmed.meetUrl && (
                <div className="pt-2">
                  <a
                    href={confirmed.meetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
                  >
                    <Video className="size-4" /> Join Google Meet
                  </a>
                </div>
              )}
            </div>
            <p className="mt-5 text-xs text-gray-500">
              Need to change time?{' '}
              <a href={confirmed.manageUrl} className="font-medium text-gray-900 underline">
                Reschedule or cancel
              </a>
            </p>
          </div>
        )}

        {!loading && data && !confirmed && (
          <div className="grid gap-6 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm md:grid-cols-12">
            {/* Left column: Event details */}
            <div className="space-y-4 border-b border-gray-100 pb-6 md:col-span-4 md:border-b-0 md:border-r md:pb-0 md:pr-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-rose-600">
                {data.eventType.observerName
                  ? `${data.eventType.observerName}${data.eventType.observerRole ? ` · ${data.eventType.observerRole}` : ''}`
                  : data.hostName}
              </p>
              <h1 className="text-2xl font-bold leading-tight text-gray-900">{data.eventType.title}</h1>
              {data.eventType.observerName && (
                <p className="text-xs text-gray-500">Facilitated by {data.hostName} (Appointmentlyy)</p>
              )}
              <div className="space-y-2 text-sm text-gray-600">
                <div className="flex items-center gap-2">
                  <Clock className="size-4 text-gray-400" /> {data.eventType.durationMinutes} min
                </div>
                <div className="flex items-center gap-2">
                  <Video className="size-4 text-gray-400" /> Google Meet (link emailed instantly)
                </div>
              </div>
              {data.eventType.description && (
                <p className="text-sm leading-relaxed text-gray-600">{data.eventType.description}</p>
              )}

              <div className="pt-2">
                <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-gray-500">
                  <Globe className="size-3.5" /> Your timezone
                </label>
                <select
                  value={tz}
                  onChange={(e) => setTz(e.target.value)}
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-800"
                >
                  {tzOptions.map((z) => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Right column: Date & time or booking form */}
            <div className="md:col-span-8">
              {error && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {error}
                </div>
              )}

              {!selectedSlot ? (
                <div className="space-y-5">
                  <div>
                    <h2 className="mb-2.5 text-sm font-semibold text-gray-900">1. Select a date</h2>
                    {days.length === 0 ? (
                      <p className="text-sm text-gray-500">No open slots in the next 4 weeks. Please email emil@appointmentlyy.com.</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {days.slice(0, 14).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setSelectedDay(d)}
                            className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                              selectedDay === d
                                ? 'border-rose-600 bg-rose-600 text-white'
                                : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'
                            }`}
                          >
                            {formatDayLabel(d)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {selectedDay && (
                    <div>
                      <h2 className="mb-2.5 text-sm font-semibold text-gray-900">
                        2. Select a time ({formatDayLabel(selectedDay)})
                      </h2>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {(slotsByDay.get(selectedDay) ?? []).map((slot) => (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setSelectedSlot(slot)}
                            className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-900 transition hover:border-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          >
                            {formatTime(slot, tz)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleBook} className="space-y-4">
                  <div className="flex items-center justify-between rounded-lg bg-gray-50 px-3.5 py-2.5 text-sm">
                    <span className="font-medium text-gray-900">{formatFull(selectedSlot, tz)}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedSlot('')}
                      className="text-xs font-medium text-rose-600 hover:underline"
                    >
                      Change time
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">Your name *</label>
                      <input
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Jordan Berger"
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700">Email address *</label>
                      <input
                        required
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="jordan@company.com"
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700">
                      Add guests (optional, comma-separated)
                    </label>
                    <input
                      value={guestCc}
                      onChange={(e) => setGuestCc(e.target.value)}
                      placeholder="colleague@company.com"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-gray-700">Notes / agenda (optional)</label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Anything you'd like to cover on the call..."
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
                  >
                    {submitting ? 'Confirming booking...' : 'Confirm Booking'}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function PublicBookingPage() {
  return (
    <React.Suspense fallback={null}>
      <PublicBookingContent />
    </React.Suspense>
  );
}

'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import { Calendar, CheckCircle2, Clock, Video, XCircle } from 'lucide-react';

interface ManagePayload {
  success: boolean;
  error?: string;
  hostName: string;
  hostEmail: string;
  booking: {
    id: string;
    title: string;
    description: string;
    startIso: string;
    endIso: string;
    durationMinutes: number;
    guestTimezone: string;
    meetUrl: string | null;
    status: 'confirmed' | 'cancelled';
  };
  slots: string[];
}

function fmt(iso: string, tz: string): string {
  try {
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
  } catch {
    return iso;
  }
}

function ManageBookingContent() {
  const params = useParams<{ token: string }>();
  const token = String(params?.token ?? '');
  const [data, setData] = React.useState<ManagePayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [rescheduling, setRescheduling] = React.useState(false);
  const [doneMsg, setDoneMsg] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    fetch(`/api/calendar/manage/${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((j: ManagePayload) => {
        if (!j.success) setError(j.error || 'Booking not found.');
        else setData(j);
      })
      .catch(() => setError('Could not load booking.'));
  }, [token]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCancel = async () => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/calendar/manage/${encodeURIComponent(token)}`, { method: 'DELETE' });
    setBusy(false);
    if (!res.ok) return setError('Could not cancel booking.');
    setDoneMsg('Your meeting has been cancelled and an updated calendar invite has been emailed.');
    load();
  };

  const handleReschedule = async (startIso: string) => {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/calendar/manage/${encodeURIComponent(token)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ startIso }),
    });
    setBusy(false);
    if (!res.ok) return setError('Could not reschedule. Please pick another slot.');
    setRescheduling(false);
    setDoneMsg('Your meeting has been rescheduled! An updated calendar invite (.ics) is on its way.');
    load();
  };

  const tz = data?.booking.guestTimezone || 'America/New_York';

  return (
    <div className="min-h-screen bg-[#f7f7f8] text-[#111827]">
      <header className="bg-[#111114] px-6 py-4 text-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between">
          <span className="text-base font-bold tracking-tight">Appointmentlyy</span>
          <span className="text-xs font-medium uppercase tracking-widest text-rose-400">Manage booking</span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-white p-6 text-sm text-red-700">{error}</div>
        )}
        {doneMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <CheckCircle2 className="size-4 shrink-0" /> {doneMsg}
          </div>
        )}

        {data && (
          <div className="space-y-5 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-rose-600">{data.hostName}</p>
              <h1 className="mt-1 text-2xl font-bold text-gray-900">{data.booking.title}</h1>
            </div>

            <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm">
              <div className="flex items-center gap-2">
                <Calendar className="size-4 text-gray-500" />
                <span>{fmt(data.booking.startIso, tz)}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="size-4 text-gray-500" />
                <span>{data.booking.durationMinutes} minutes</span>
              </div>
              {data.booking.status === 'cancelled' && (
                <div className="flex items-center gap-2 pt-1 font-medium text-red-600">
                  <XCircle className="size-4" /> This meeting is cancelled
                </div>
              )}
            </div>

            {data.booking.status === 'confirmed' && (
              <>
                <div className="flex flex-wrap gap-3">
                  {data.booking.meetUrl && (
                    <a
                      href={data.booking.meetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
                    >
                      <Video className="size-4" /> Join Google Meet
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setRescheduling((v) => !v)}
                    disabled={busy}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-50"
                  >
                    {rescheduling ? 'Close times' : 'Reschedule'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancel}
                    disabled={busy}
                    className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    Cancel meeting
                  </button>
                </div>

                {rescheduling && (
                  <div className="space-y-2 border-t border-gray-100 pt-4">
                    <p className="text-sm font-semibold text-gray-900">Pick a new time ({tz}):</p>
                    <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                      {data.slots.slice(0, 30).map((s) => (
                        <button
                          key={s}
                          type="button"
                          disabled={busy}
                          onClick={() => handleReschedule(s)}
                          className="rounded-lg border border-gray-200 px-3 py-2 text-left text-xs font-medium text-gray-900 hover:border-rose-500 hover:bg-rose-50"
                        >
                          {fmt(s, tz)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default function ManageBookingPage() {
  return (
    <React.Suspense fallback={null}>
      <ManageBookingContent />
    </React.Suspense>
  );
}

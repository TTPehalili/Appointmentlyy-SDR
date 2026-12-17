'use client';

/** Platform Console › Calendar & Booking: Google Meet OAuth, self-serve booking pages, recurring client invites & reminders. */
import * as React from 'react';
import {
  Bell,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  Repeat,
  Send,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Field,
  InlineError,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Textarea,
  useToast,
} from '@/components/ui';
import { apiJson } from '@/lib/authClient';
import { OwnerGate, copyText } from '@/components/agreements/ownerShared';
import {
  slugifyEvent,
  type CalendarBooking,
  type EventType,
  type PublicCalendarConnection,
  type RecurrenceFrequency,
  type WeekdayKey,
  type WeeklyAvailability,
} from '@/lib/calendar/types';

interface CalendarPayload {
  hostName: string;
  hostEmail: string;
  hostTimezone: string;
  blackoutDates: string[];
  availability: WeeklyAvailability;
  google: PublicCalendarConnection;
  googleConfigured: boolean;
  eventTypes: EventType[];
  bookings: CalendarBooking[];
  backend: 'supabase' | 'file';
  needsMigration: boolean;
}

const WEEKDAYS: { key: WeekdayKey; label: string }[] = [
  { key: '1', label: 'Monday' },
  { key: '2', label: 'Tuesday' },
  { key: '3', label: 'Wednesday' },
  { key: '4', label: 'Thursday' },
  { key: '5', label: 'Friday' },
  { key: '6', label: 'Saturday' },
  { key: '0', label: 'Sunday' },
];

const COMMON_TIMEZONES = [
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

function fmtLocal(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      month: 'short',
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

function recBadge(b: CalendarBooking): string {
  const f = b.recurrence?.frequency ?? 'none';
  if (f === 'none') return 'One-time';
  const base = f === 'weekly' ? 'Weekly' : f === 'biweekly' ? 'Bi-weekly' : 'Monthly';
  if (b.recurrence.count) return `${base} × ${b.recurrence.count}`;
  if (b.recurrence.until) return `${base} until ${b.recurrence.until}`;
  return `${base} (ongoing)`;
}

function parseAttendees(raw: string): { name: string; email: string }[] {
  return raw
    .split(/[\n,;]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = part.match(/^(.*)<([^>]+)>$/);
      if (m) {
        const email = m[2].trim().toLowerCase();
        const name = m[1].trim().replace(/^["']|["']$/g, '') || email.split('@')[0];
        return { name, email };
      }
      const email = part.toLowerCase();
      return { name: email.split('@')[0], email };
    })
    .filter((a) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email));
}

export function CalendarConsole() {
  return (
    <OwnerGate>
      <Console />
    </OwnerGate>
  );
}

type Tab = 'upcoming' | 'invite' | 'pages' | 'availability';

function Console() {
  const toast = useToast();
  const [data, setData] = React.useState<CalendarPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>('upcoming');
  const [busy, setBusy] = React.useState(false);

  // Editable state copies
  const [hostName, setHostName] = React.useState('');
  const [hostEmail, setHostEmail] = React.useState('');
  const [hostTimezone, setHostTimezone] = React.useState('Asia/Manila');
  const [availability, setAvailability] = React.useState<WeeklyAvailability | null>(null);
  const [blackoutDates, setBlackoutDates] = React.useState<string[]>([]);
  const [newBlackout, setNewBlackout] = React.useState('');
  const [eventTypes, setEventTypes] = React.useState<EventType[]>([]);

  // Direct / Recurring Invite form state
  const [invTitle, setInvTitle] = React.useState('');
  const [invDate, setInvDate] = React.useState('');
  const [invTime, setInvTime] = React.useState('21:00');
  const [invDuration, setInvDuration] = React.useState('30');
  const [invGuestTz, setInvGuestTz] = React.useState('America/New_York');
  const [invAttendees, setInvAttendees] = React.useState('');
  const [invFreq, setInvFreq] = React.useState<RecurrenceFrequency>('none');
  const [invCount, setInvCount] = React.useState('12');
  const [invUntil, setInvUntil] = React.useState('');
  const [invDesc, setInvDesc] = React.useState('');
  const [invReminders, setInvReminders] = React.useState(true);
  const [sendingInvite, setSendingInvite] = React.useState(false);

  const load = React.useCallback(async () => {
    const r = await apiJson<CalendarPayload>('/api/calendar');
    if (!r.success) {
      setError(r.error || 'Could not load calendar.');
      return;
    }
    setError(null);
    setData(r);
    setHostName(r.hostName);
    setHostEmail(r.hostEmail);
    setHostTimezone(r.hostTimezone);
    setAvailability(r.availability);
    setBlackoutDates(r.blackoutDates);
    setEventTypes(r.eventTypes);
  }, []);

  React.useEffect(() => {
    setInvDate((prev) => prev || new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
    void load();
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const g = sp.get('google');
      if (g === 'connected') {
        toast({ message: 'Google Calendar & Meet connected!' });
        window.history.replaceState(null, '', '/platform/calendar');
      } else if (g === 'error') {
        setError(sp.get('reason') || 'Google Calendar connection failed.');
        window.history.replaceState(null, '', '/platform/calendar');
      }
    }
  }, [load, toast]);

  const connectGoogle = async () => {
    setBusy(true);
    const r = await apiJson<{ url: string }>('/api/calendar/google/connect', { method: 'POST' });
    setBusy(false);
    if (!r.success || !r.url) {
      toast({ message: r.error || 'Could not start Google connection.' });
      return;
    }
    window.location.href = r.url;
  };

  const disconnectGoogle = async () => {
    setBusy(true);
    const r = await apiJson('/api/calendar/google/connect', { method: 'DELETE' });
    setBusy(false);
    toast({ message: r.success ? 'Google Calendar disconnected.' : r.error || 'Disconnect failed.' });
    void load();
  };

  const saveSettings = async (patch: Record<string, unknown>, successMsg: string) => {
    setBusy(true);
    const r = await apiJson('/api/calendar', { method: 'PATCH', body: patch });
    setBusy(false);
    if (!r.success) {
      toast({ message: r.error || 'Could not save changes.' });
      return;
    }
    toast({ message: successMsg });
    void load();
  };

  const runReminders = async () => {
    setBusy(true);
    const r = await apiJson<{ checkedOccurrences: number; sent24h: number; sent1h: number }>('/api/calendar/reminders/dispatch', { method: 'POST' });
    setBusy(false);
    if (!r.success) {
      toast({ message: r.error || 'Reminder check failed.' });
      return;
    }
    toast({ message: `Checked ${r.checkedOccurrences} upcoming slots · Sent ${r.sent24h} (24h) & ${r.sent1h} (1h) reminders.` });
    void load();
  };

  const cancelBooking = async (b: CalendarBooking) => {
    setBusy(true);
    const r = await apiJson(`/api/calendar/bookings/${b.id}`, { method: 'DELETE' });
    setBusy(false);
    toast({ message: r.success ? `Cancelled "${b.title}" and emailed cancellation .ics.` : r.error || 'Cancel failed.' });
    void load();
  };

  const sendDirectInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const attendees = parseAttendees(invAttendees);
    if (!invTitle.trim()) return toast({ message: 'Enter a meeting title.' });
    if (!attendees.length) return toast({ message: 'Add at least one valid attendee email.' });

    // Construct ISO from local browser input in hostTimezone (simple wall-clock parse via Date)
    const startLocal = new Date(`${invDate}T${invTime}:00`);
    if (Number.isNaN(startLocal.getTime())) return toast({ message: 'Enter a valid date and time.' });

    setSendingInvite(true);
    const r = await apiJson<{ booking: CalendarBooking; email: { ok: boolean; error?: string }; googleWarning: string | null }>(
      '/api/calendar/invites',
      {
        method: 'POST',
        body: {
          title: invTitle.trim(),
          description: invDesc.trim(),
          startIso: startLocal.toISOString(),
          durationMinutes: Number(invDuration) || 30,
          guestTimezone: invGuestTz,
          attendees,
          recurrence: {
            frequency: invFreq,
            ...(invFreq !== 'none' && invCount ? { count: Number(invCount) } : {}),
            ...(invFreq !== 'none' && !invCount && invUntil ? { until: invUntil } : {}),
          },
          remindersEnabled: invReminders,
        },
      },
    );
    setSendingInvite(false);
    if (!r.success) {
      toast({ message: r.error || 'Could not send invite.' });
      return;
    }
    const extra = r.googleWarning ? ` (${r.googleWarning})` : '';
    toast({ message: `Invite sent from ${hostEmail} to ${attendees.length} attendee(s)!${extra}` });
    setInvTitle('');
    setInvDesc('');
    setInvAttendees('');
    setTab('upcoming');
    void load();
  };

  const addSdrPortfolioPage = () => {
    const idx = eventTypes.length + 1;
    setEventTypes([
      ...eventTypes,
      {
        id: `evt-sdr-${Date.now()}`,
        slug: `sdr-${idx}`,
        title: `Meet & Interview — SDR ${idx}`,
        description: '30-minute live candidate walkthrough & Q&A facilitated by Appointmentlyy Founder Emil Halili.',
        durationMinutes: 30,
        bufferBefore: 10,
        bufferAfter: 10,
        minNoticeHours: 4,
        maxDaysAhead: 45,
        active: true,
        remindersEnabled: true,
        observerName: `SDR ${idx}`,
        observerRole: 'Dedicated Senior SDR',
        observerEmail: '',
      },
    ]);
  };

  const addEventType = () => {
    const idx = eventTypes.length + 1;
    setEventTypes([
      ...eventTypes,
      {
        id: `evt-${Date.now()}`,
        slug: `meeting-${idx}`,
        title: `New Meeting ${idx}`,
        description: '',
        durationMinutes: 30,
        bufferBefore: 10,
        bufferAfter: 10,
        minNoticeHours: 4,
        maxDaysAhead: 45,
        active: true,
        remindersEnabled: true,
      },
    ]);
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.appointmentlyy.com';

  if (!data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Calendar & Booking" description="Personal Google Meet booking pages, recurring client invites, and automated reminders." />
        {error ? <InlineError message={error} /> : <Skeleton className="h-64 w-full" />}
      </div>
    );
  }

  const confirmedBookings = data.bookings.filter((b) => b.status === 'confirmed');
  const cancelledBookings = data.bookings.filter((b) => b.status === 'cancelled');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar & Booking"
        description="Host Google Meet on your personal Google Pro account while sending branded .ics invites & reminders from emil@appointmentlyy.com."
        secondaryActions={
          <Button variant="secondary" onClick={runReminders} disabled={busy}>
            <Bell className="size-4" /> Run reminders
          </Button>
        }
        primaryAction={
          <Button onClick={() => setTab('invite')}>
            <Send className="size-4" /> New client invite
          </Button>
        }
      />

      {error && <InlineError message={error} />}

      {data.needsMigration && (
        <Card className="border-amber-300 bg-amber-50/70 p-4 text-small text-amber-950">
          <strong>One-time Supabase step:</strong> Run <code className="font-mono">supabase/migrations/20261218000000_owner_calendar.sql</code> in your Supabase SQL Editor so calendar connections and bookings persist across Railway redeployments (currently using temporary local file fallback).
        </Card>
      )}

      {/* Google Calendar + Meet Connection Bar */}
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-action-brand/10 text-action-brand">
            <Video className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-body-strong text-fg">Google Calendar & Meet</p>
              {data.google.connected ? (
                <Badge tone="success">Connected</Badge>
              ) : (
                <Badge tone="neutral">Not connected</Badge>
              )}
            </div>
            <p className="text-small text-fg-secondary">
              {data.google.connected
                ? `Synced with ${data.google.email} — live FreeBusy checks active & Google Meet links auto-generated (sendUpdates=none).`
                : data.googleConfigured
                  ? 'Connect your personal Google Pro account to check real-time availability and auto-generate recordable Google Meet links.'
                  : 'Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Railway Variables to enable one-click connect.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {data.google.connected ? (
            <Button variant="secondary" onClick={disconnectGoogle} disabled={busy}>
              Disconnect
            </Button>
          ) : (
            <Button onClick={connectGoogle} disabled={busy || !data.googleConfigured}>
              <Calendar className="size-4" /> Connect Google Calendar
            </Button>
          )}
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {(
          [
            { id: 'upcoming', label: `Meetings (${confirmedBookings.length})` },
            { id: 'invite', label: 'Send Client Invite' },
            { id: 'pages', label: `Booking Pages (${eventTypes.length})` },
            { id: 'availability', label: 'Availability & Blackouts' },
          ] as { id: Tab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3.5 py-1.5 text-small font-medium transition ${
              tab === t.id
                ? 'bg-action-brand text-action-brand-fg'
                : 'bg-surface-muted text-fg-secondary hover:text-fg'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: UPCOMING & PAST MEETINGS */}
      {tab === 'upcoming' && (
        <div className="space-y-4">
          {confirmedBookings.length === 0 ? (
            <Card className="p-8 text-center">
              <p className="text-body-strong text-fg">No meetings scheduled yet</p>
              <p className="mt-1 text-small text-fg-secondary">
                Share one of your <button type="button" className="underline" onClick={() => setTab('pages')}>booking page links</button> or send a direct / recurring invite to a client.
              </p>
              <div className="mt-4">
                <Button onClick={() => setTab('invite')}>
                  <Send className="size-4" /> Send Client Invite
                </Button>
              </div>
            </Card>
          ) : (
            <div className="space-y-3">
              {confirmedBookings.map((b) => (
                <Card key={b.id} className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-body-strong text-fg">{b.title}</p>
                      <Badge tone={b.recurrence.frequency !== 'none' ? 'brand' : 'neutral'}>
                        {b.recurrence.frequency !== 'none' && <Repeat className="mr-1 inline size-3" />}
                        {recBadge(b)}
                      </Badge>
                      {b.remindersEnabled && <Badge tone="success">24h & 1h reminders</Badge>}
                    </div>
                    <p className="text-small text-fg-secondary">
                      <Clock className="mr-1 inline size-3.5" />
                      {fmtLocal(b.startIso, hostTimezone)} ({b.durationMinutes} min)
                    </p>
                    <p className="text-small text-fg-tertiary">
                      Attendees: {b.attendees.map((a) => `${a.name} <${a.email}>`).join(', ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {b.meetUrl && (
                      <a
                        href={b.meetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-action-brand px-3 text-small font-medium text-action-brand-fg hover:bg-action-brand-hover"
                      >
                        <Video className="size-3.5" /> Join Meet
                      </a>
                    )}
                    <Button
                      variant="secondary"
                      onClick={async () => {
                        const url = `${origin}/book/manage/${b.cancelToken}`;
                        toast({ message: (await copyText(url)) ? 'Manage/reschedule link copied!' : url });
                      }}
                    >
                      <Copy className="size-3.5" /> Manage link
                    </Button>
                    <Button variant="secondary" onClick={() => cancelBooking(b)} disabled={busy}>
                      <X className="size-3.5" /> Cancel
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {cancelledBookings.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-small font-medium text-fg-tertiary">Cancelled ({cancelledBookings.length})</p>
              {cancelledBookings.slice(0, 5).map((b) => (
                <Card key={b.id} className="flex items-center justify-between p-3 opacity-60">
                  <div>
                    <p className="text-small font-medium line-through">{b.title}</p>
                    <p className="text-caption text-fg-tertiary">{fmtLocal(b.startIso, hostTimezone)}</p>
                  </div>
                  <Badge tone="neutral">Cancelled</Badge>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SEND DIRECT / RECURRING CLIENT INVITE */}
      {tab === 'invite' && (
        <Card className="p-5">
          <form onSubmit={sendDirectInvite} className="space-y-4">
            <div>
              <h2 className="text-h3 text-fg">Send Direct or Recurring Client Invite</h2>
              <p className="text-small text-fg-secondary">
                Creates a Google Meet event on your personal Google Pro calendar and sends a branded .ics calendar invite from <strong>{hostEmail}</strong>.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Meeting title *">
                <Input
                  placeholder="e.g. CRE Daily — Weekly Business Review (WBR)"
                  value={invTitle}
                  onChange={(e) => setInvTitle(e.target.value)}
                />
              </Field>
              <Field label="Duration (minutes)">
                <Select value={invDuration} onChange={(e) => setInvDuration(e.target.value)}>
                  <option value="15">15 minutes</option>
                  <option value="30">30 minutes</option>
                  <option value="45">45 minutes</option>
                  <option value="60">60 minutes</option>
                  <option value="90">90 minutes</option>
                </Select>
              </Field>
              <Field label="Start date (your local time) *">
                <Input type="date" value={invDate} onChange={(e) => setInvDate(e.target.value)} />
              </Field>
              <Field label="Start time (your local time) *">
                <Input type="time" value={invTime} onChange={(e) => setInvTime(e.target.value)} />
              </Field>
              <Field label="Client display timezone" hint="Used to format the time in the client's email & reminders.">
                <Select value={invGuestTz} onChange={(e) => setInvGuestTz(e.target.value)}>
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Repeats (Recurrence)">
                <Select value={invFreq} onChange={(e) => setInvFreq(e.target.value as RecurrenceFrequency)}>
                  <option value="none">Does not repeat (one-time)</option>
                  <option value="weekly">Weekly (every week)</option>
                  <option value="biweekly">Bi-weekly (every 2 weeks)</option>
                  <option value="monthly">Monthly</option>
                </Select>
              </Field>
            </div>

            {invFreq !== 'none' && (
              <div className="grid gap-4 rounded-lg border border-border bg-surface-muted/40 p-3 md:grid-cols-2">
                <Field label="Number of sessions" hint="e.g. 12 for a 90-day weekly pilot. Leave blank for ongoing or use End date.">
                  <Input
                    type="number"
                    min={1}
                    max={104}
                    placeholder="12"
                    value={invCount}
                    onChange={(e) => {
                      setInvCount(e.target.value);
                      if (e.target.value) setInvUntil('');
                    }}
                  />
                </Field>
                <Field label="Or end date (optional)">
                  <Input
                    type="date"
                    value={invUntil}
                    onChange={(e) => {
                      setInvUntil(e.target.value);
                      if (e.target.value) setInvCount('');
                    }}
                  />
                </Field>
              </div>
            )}

            <Field
              label="Client attendees *"
              hint="Comma or newline separated — supports plain emails or Name <email>, e.g. Jordan Berger <jordan@credaily.com>, Nina Dale <nina@credaily.com>"
            >
              <Textarea
                rows={2}
                placeholder="Jordan Berger <jordan@credaily.com>, Nina Dale <nina@credaily.com>"
                value={invAttendees}
                onChange={(e) => setInvAttendees(e.target.value)}
              />
            </Field>

            <Field label="Agenda / description (optional)">
              <Textarea
                rows={3}
                placeholder="Review weekly KPIs, call recordings, inbox reply rates, and booked SQMs."
                value={invDesc}
                onChange={(e) => setInvDesc(e.target.value)}
              />
            </Field>

            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-small font-medium text-fg">Automated 24h & 1h email reminders</p>
                <p className="text-caption text-fg-secondary">Sends reminders from {hostEmail} before every occurrence.</p>
              </div>
              <Switch checked={invReminders} onCheckedChange={setInvReminders} label="Automated 24h & 1h email reminders" />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="submit" disabled={sendingInvite}>
                <Send className="size-4" /> {sendingInvite ? 'Sending invite...' : 'Create Meet & Send Invite'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* TAB 3: PUBLIC BOOKING PAGES */}
      {tab === 'pages' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-small text-fg-secondary">
              Create unlimited self-serve booking pages — plug <code className="font-mono">/book/kickoff</code> into Agreements → Settings as your Kickoff booking link.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={addSdrPortfolioPage}>
                <Plus className="size-4" /> Add SDR portfolio page
              </Button>
              <Button variant="secondary" onClick={addEventType}>
                <Plus className="size-4" /> Add event type
              </Button>
            </div>
          </div>

          {eventTypes.map((et, idx) => {
            const url = `${origin}/book/${et.slug}`;
            const update = (patch: Partial<EventType>) => {
              setEventTypes((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
            };
            return (
              <Card key={et.id} className="space-y-4 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link2 className="size-4 text-action-brand" />
                    <span className="font-mono text-small text-fg">{url}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      onClick={async () => {
                        toast({ message: (await copyText(url)) ? 'Booking link copied!' : url });
                      }}
                    >
                      <Copy className="size-3.5" /> Copy link
                    </Button>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-small text-fg-secondary hover:text-fg"
                    >
                      <ExternalLink className="size-3.5" /> Open
                    </a>
                    {eventTypes.length > 1 && (
                      <Button
                        variant="secondary"
                        onClick={() => setEventTypes((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  <Field label="Title">
                    <Input value={et.title} onChange={(e) => update({ title: e.target.value })} />
                  </Field>
                  <Field label="URL slug">
                    <Input value={et.slug} onChange={(e) => update({ slug: slugifyEvent(e.target.value) })} />
                  </Field>
                  <Field label="Duration (min)">
                    <Select value={String(et.durationMinutes)} onChange={(e) => update({ durationMinutes: Number(e.target.value) })}>
                      <option value="15">15 min</option>
                      <option value="30">30 min</option>
                      <option value="45">45 min</option>
                      <option value="60">60 min</option>
                    </Select>
                  </Field>
                  <Field label="Buffer before (min)">
                    <Input type="number" min={0} max={60} value={String(et.bufferBefore)} onChange={(e) => update({ bufferBefore: Number(e.target.value) || 0 })} />
                  </Field>
                  <Field label="Buffer after (min)">
                    <Input type="number" min={0} max={60} value={String(et.bufferAfter)} onChange={(e) => update({ bufferAfter: Number(e.target.value) || 0 })} />
                  </Field>
                  <Field label="Min notice (hours)">
                    <Input type="number" min={0} max={168} value={String(et.minNoticeHours)} onChange={(e) => update({ minNoticeHours: Number(e.target.value) || 0 })} />
                  </Field>
                </div>

                <Field label="Description">
                  <Textarea rows={2} value={et.description} onChange={(e) => update({ description: e.target.value })} />
                </Field>

                <div className="grid gap-3 rounded-lg border border-border bg-surface-muted/40 p-3 md:grid-cols-3">
                  <Field label="SDR Observer Name (optional)" hint="Shown on portfolio booking page.">
                    <Input
                      placeholder="e.g. Maria Santos"
                      value={et.observerName || ''}
                      onChange={(e) => update({ observerName: e.target.value })}
                    />
                  </Field>
                  <Field label="SDR Role / Title (optional)">
                    <Input
                      placeholder="e.g. Dedicated Senior SDR"
                      value={et.observerRole || ''}
                      onChange={(e) => update({ observerRole: e.target.value })}
                    />
                  </Field>
                  <Field label="SDR Personal Gmail (auto-invited)" hint="Gets the .ics invite & 24h/1h reminders automatically.">
                    <Input
                      type="email"
                      placeholder="sdr.name@gmail.com"
                      value={et.observerEmail || ''}
                      onChange={(e) => update({ observerEmail: e.target.value })}
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap items-center gap-6">
                  <div className="flex items-center gap-2 text-small">
                    <Switch checked={et.active} onCheckedChange={(v: boolean) => update({ active: v })} label="Active" />
                    <span>Active</span>
                  </div>
                  <div className="flex items-center gap-2 text-small">
                    <Switch checked={et.remindersEnabled} onCheckedChange={(v: boolean) => update({ remindersEnabled: v })} label="24h & 1h reminders" />
                    <span>24h & 1h reminders</span>
                  </div>
                </div>
              </Card>
            );
          })}

          <div className="flex justify-end">
            <Button onClick={() => saveSettings({ eventTypes }, 'Booking pages saved!')} disabled={busy}>
              <Check className="size-4" /> Save booking pages
            </Button>
          </div>
        </div>
      )}

      {/* TAB 4: AVAILABILITY & BLACKOUTS */}
      {tab === 'availability' && availability && (
        <div className="space-y-4">
          <Card className="space-y-4 p-4">
            <h3 className="text-body-strong text-fg">Host Identity & Timezone</h3>
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Host name">
                <Input value={hostName} onChange={(e) => setHostName(e.target.value)} />
              </Field>
              <Field label="Invite sender email">
                <Input value={hostEmail} onChange={(e) => setHostEmail(e.target.value)} />
              </Field>
              <Field label="Host timezone">
                <Select value={hostTimezone} onChange={(e) => setHostTimezone(e.target.value)}>
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </Select>
              </Field>
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <h3 className="text-body-strong text-fg">Weekly Working Hours ({hostTimezone})</h3>
            {WEEKDAYS.map((d) => {
              const rule = availability[d.key];
              return (
                <div key={d.key} className="flex flex-wrap items-center gap-3 border-b border-border/60 pb-2 last:border-0">
                  <div className="flex w-32 items-center gap-2">
                    <Switch
                      checked={rule.enabled}
                      onCheckedChange={(enabled: boolean) => setAvailability({ ...availability, [d.key]: { ...rule, enabled } })}
                      label={d.label}
                    />
                    <span className="text-small font-medium">{d.label}</span>
                  </div>
                  {rule.enabled ? (
                    <div className="flex items-center gap-2">
                      <Input
                        type="time"
                        className="w-32"
                        value={rule.start}
                        onChange={(e) => setAvailability({ ...availability, [d.key]: { ...rule, start: e.target.value } })}
                      />
                      <span className="text-small text-fg-tertiary">to</span>
                      <Input
                        type="time"
                        className="w-32"
                        value={rule.end}
                        onChange={(e) => setAvailability({ ...availability, [d.key]: { ...rule, end: e.target.value } })}
                      />
                    </div>
                  ) : (
                    <span className="text-small text-fg-tertiary">Unavailable</span>
                  )}
                </div>
              );
            })}
          </Card>

          <Card className="space-y-3 p-4">
            <h3 className="text-body-strong text-fg">Holiday / Blackout Dates</h3>
            <p className="text-small text-fg-secondary">Blocked dates never appear on your public booking pages.</p>
            <div className="flex items-center gap-2">
              <Input type="date" className="w-44" value={newBlackout} onChange={(e) => setNewBlackout(e.target.value)} />
              <Button
                variant="secondary"
                onClick={() => {
                  if (!newBlackout || blackoutDates.includes(newBlackout)) return;
                  setBlackoutDates([...blackoutDates, newBlackout].sort());
                  setNewBlackout('');
                }}
              >
                <Plus className="size-4" /> Block date
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {blackoutDates.map((d) => (
                <span key={d} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted px-3 py-1 font-mono text-caption">
                  {d}
                  <button
                    type="button"
                    onClick={() => setBlackoutDates((prev) => prev.filter((x) => x !== d))}
                    className="text-fg-tertiary hover:text-fg"
                    aria-label={`Remove ${d}`}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          </Card>

          <div className="flex justify-end">
            <Button
              onClick={() =>
                saveSettings(
                  { hostName, hostEmail, hostTimezone, availability, blackoutDates },
                  'Availability & blackout dates saved!',
                )
              }
              disabled={busy}
            >
              <RefreshCw className="size-4" /> Save availability
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

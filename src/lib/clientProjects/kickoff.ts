/**
 * The kickoff email (pure: browser and server safe). When the owner confirms that Payment 1 was received, that written
 * confirmation sets the project Start Date (proposal-growth-v3). The email is built ONLY from the project, its cards and
 * the contract fields: plain, short, from the owner, no marketing claims.
 */
import { addBusinessDays, fmtDateLong } from '@/lib/clientProjects/types';
import { fmtMoney } from '@/lib/clientProjects/contract';

/** UAT readiness and go-live, in Business Days from the Start Date (the contract's 10 and the 3-week build). */
export const KICKOFF_UAT_BD = 10;
export const KICKOFF_GO_LIVE_BD = 15;
/** "What we need from you this week": client items due within this many Business Days of the Start Date. */
export const KICKOFF_NEEDS_BD = 5;
export const KICKOFF_NEEDS_MAX = 6;

export interface KickoffTimeline {
  start: string;
  sprintFrom: string;
  sprintTo: string;
  uatReady: string;
  /** True when the UAT date is the contract's 10 Business Days (not a date the owner set on the card). */
  uatComputed: boolean;
  week3From: string;
  goLive: string;
}

/** The timeline from the Start Date; the gate cards' dates win when present (the owner may have moved them). */
export function kickoffTimeline(start: string, gates: { readiness?: string | null; goLive?: string | null } = {}): KickoffTimeline {
  const computedUat = addBusinessDays(start, KICKOFF_UAT_BD);
  const uatReady = gates.readiness || computedUat;
  const week3From = addBusinessDays(uatReady, 1);
  let goLive = gates.goLive || addBusinessDays(start, KICKOFF_GO_LIVE_BD);
  if (goLive < week3From) goLive = addBusinessDays(week3From, KICKOFF_GO_LIVE_BD - KICKOFF_UAT_BD - 1);
  return { start, sprintFrom: addBusinessDays(start, 0), sprintTo: uatReady, uatReady, uatComputed: uatReady === computedUat, week3From, goLive };
}

export interface KickoffEmailInput {
  clientName: string;
  /** One entry per person addressed (To first, then Cc): their first name, or null when we do not know it. */
  names: (string | null)[];
  payment: { amount: number | null; currency: string; date: string };
  timeline: KickoffTimeline;
  needs: { title: string; due: string | null }[];
  boardUrl: string | null;
  nextPayments: { n: number; amount: number | null; pct: string | null; date: string }[];
  currency: string;
  ownerName: string;
  /** The kickoff pack PDF attached to the email (file name), if any. */
  pack?: string | null;
}

export interface KickoffEmail {
  subject: string;
  lines: string[];
  cta: { label: string; url: string } | null;
  /** The plain-text body exactly as sent (and shown in the owner's preview). */
  text: string;
}

const joinNames = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** A list item in a mail body ("• text"): grouped into a list in the HTML part. */
export const isBullet = (l: string) => l.startsWith('• ');

/**
 * The plain-text part of a paragraph-style mail: paragraphs separated by a blank line, list items on their own lines
 * directly under the line that introduces them (one ending in ":"), the call-to-action link last. A line may hold a
 * line break of its own (the sign-off). Client Projects' sendMail uses the same function, so the owner's preview and
 * the email are identical.
 */
export function mailText(lines: string[], cta?: { url: string } | null): string {
  let out = '';
  lines.forEach((l, i) => {
    if (i === 0) out = l;
    else out += (isBullet(l) && (isBullet(lines[i - 1]) || lines[i - 1].endsWith(':')) ? '\n' : '\n\n') + l;
  });
  return `${out}\n${cta ? `\n${cta.url}\n` : ''}`;
}

/** The greeting: everyone by first name when every name is known; "Hi all," for several people otherwise. */
export function greeting(names: (string | null)[]): string {
  const known = names.map((n) => (n ?? '').trim());
  const uniq = [...new Set(known.filter(Boolean))];
  if (known.length && known.every(Boolean)) return `Hi ${joinNames(uniq)},`;
  return known.length > 1 ? 'Hi all,' : 'Hello,';
}

export function buildKickoffEmail(i: KickoffEmailInput): KickoffEmail {
  const d = fmtDateLong;
  const t = i.timeline;
  const amount = i.payment.amount !== null && i.payment.amount > 0 ? fmtMoney(i.payment.amount, i.payment.currency) : null;
  const lines: string[] = [];
  lines.push(greeting(i.names));
  lines.push(`Thank you. We confirm that we received your 1st payment${amount ? ` of ${amount}` : ''} on ${d(i.payment.date)}. This written confirmation sets the project Start Date: ${d(t.start)}.`);
  lines.push('Your timeline, in Business Days from the Start Date (Monday to Friday, excluding Philippine holidays):');
  lines.push(`• Weeks 1 and 2, development sprint: ${d(t.sprintFrom)} to ${d(t.sprintTo)}.`);
  lines.push(`• Ready for UAT by ${d(t.uatReady)}${t.uatComputed ? ` (${KICKOFF_UAT_BD} Business Days from the Start Date)` : ''}.`);
  lines.push(`• Week 3, from ${d(t.week3From)}: 2 days of onsite training at your office, UAT, and go-live by ${d(t.goLive)}.`);
  lines.push('If something we need from you arrives late, these dates move by the same number of days.');
  if (i.needs.length) {
    lines.push('What we need from you this week:');
    // Never a date in the past: an overdue open item is wanted as soon as possible.
    for (const n of i.needs) lines.push(`• ${n.title}${n.due ? (n.due < t.start ? ' (as soon as possible)' : ` (due ${d(n.due)})`) : ''}`);
  }
  if (i.pack) lines.push(`Your kickoff pack is attached (${i.pack}).`);
  if (i.boardUrl) lines.push(`Everything is on your onboarding board, where you can complete each item: ${i.boardUrl}`);
  const next = i.nextPayments.filter((p) => p.date);
  if (next.length) {
    lines.push('Next payments, on the fixed dates in the agreement:');
    for (const p of next) lines.push(`• Payment ${p.n}${p.pct ? ` (${p.pct}${p.n === 3 ? ', full payment' : ''})` : ''}: ${p.amount !== null ? fmtMoney(p.amount, i.currency) : 'see the agreement'}, due ${d(p.date)}`);
  }
  lines.push('Reply to this email if you have any questions.');
  lines.push(`Best regards,\n${i.ownerName || 'The Appointmentlyy team'}`);
  const cta = i.boardUrl ? { label: 'Open your onboarding board', url: i.boardUrl } : null;
  return { subject: `${i.clientName}: payment received, your build starts today`, lines, cta, text: mailText(lines, cta) };
}

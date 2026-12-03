/**
 * Demo writers (server-only): every "AI" answer in the demo is a pre-written item from src/demo/content, picked by
 * src/demo/match.ts for what the user selected and filled with the prospect's name and company. Nothing here calls
 * a model; each route records its chokepoint before answering.
 */
import { demoColdEmails, demoDialerScript, demoInboxReplies, demoLinkedIn, demoRebuttals } from '@/demo/content';
import { fillPlaceholders, stripAudioTags, type ColdEmailItem, type CopilotRebuttal, type TextItem } from '@/demo/contentSchema';
import { bestMatch, inboxIntentOf, industryOf, matchRebuttal, norm, personaOf, toneOf, INDUSTRY } from '@/demo/match';

export interface Fill {
  firstName?: string;
  company?: string;
  industry?: string;
  senderName?: string;
  senderCompany?: string;
}

const firstOf = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';

/**
 * Who the pre-written content (src/demo/content) is written as: the sample workspace's head of growth. A draft always
 * comes from the signed-in person and their workspace (the email's From line), never from her.
 */
export const CONTENT_SAMPLE_SENDER = 'Andrea';
export const CONTENT_SAMPLE_COMPANY = 'Northwind BPO';
const SAMPLE_SENDER_RE = new RegExp(`\\b${CONTENT_SAMPLE_SENDER}\\b`, 'g');
// A sign-off name ("Cheers,\nMia"), with or without a company line after it.
const SIGN_OFF_RE = /(\n(?:Best|Thanks|Thanks again|Cheers|Regards|Kind regards|All the best),\n)[A-Z][a-zA-Z'-]+(?=(?:\n[^\n]*)?\s*$)/;

export function fillAll(text: string, f: Fill): string {
  const sender = firstOf(f.senderName);
  const senderCompany = (f.senderCompany || '').trim();
  let out = fillPlaceholders(text, { firstName: f.firstName, company: f.company, industry: f.industry, senderName: sender, senderCompany });
  // Pre-written greetings carry a sample name ("Hi Mia,"): greet the actual prospect instead.
  if (f.firstName) out = out.replace(/^(Hi|Hello|Hey|Dear) [A-Z][a-zA-Z'-]+,/, `$1 ${f.firstName},`);
  // ...and come from the signed-in person: the sample sender in the body ("I'm Andrea from ...") and the signature
  // ("Andrea\nNorthwind BPO", "Cheers,\nAndrea").
  if (sender) out = out.replace(SAMPLE_SENDER_RE, sender).replace(SIGN_OFF_RE, `$1${sender}`);
  // The sample company is the sender's own workspace.
  if (senderCompany && senderCompany !== CONTENT_SAMPLE_COMPANY) out = out.split(CONTENT_SAMPLE_COMPANY).join(senderCompany);
  return out;
}

/** An industry named anywhere in the free text (idea, company, campaign), as the content spells it. */
export function industryIn(...texts: (string | undefined)[]): string | undefined {
  const t = ` ${norm(texts.filter(Boolean).join(' '))} `;
  for (const [key, words] of Object.entries(INDUSTRY)) if (words.some((w) => t.includes(` ${norm(w)} `))) return key;
  return undefined;
}

export function toneIn(...texts: (string | undefined)[]): string | undefined {
  const t = toneOf(texts.filter(Boolean).join(' '));
  return ['direct', 'friendly', 'consultative'].includes(t) ? t : undefined;
}

export interface ColdEmailWanted {
  industry?: string;
  title?: string;
  tone?: string;
  step?: number;
  /** Refinement: prefer a different item than the one on screen. */
  excludeSubject?: string;
}

export function pickColdEmail(w: ColdEmailWanted, fill: Fill): { item: ColdEmailItem; subject: string; body: string; exact: boolean } {
  const items = demoColdEmails();
  const pool = w.excludeSubject ? items.filter((i) => norm(i.subject) !== norm(w.excludeSubject)) : items;
  const wanted = { industry: w.industry ? industryOf(w.industry) : undefined, persona: w.title ? personaOf(w.title) : undefined, tone: w.tone, step: w.step ?? 1 };
  const m = bestMatch(pool.length ? pool : items, wanted, { step: 3, industry: 3, tone: 2, persona: 1.5 });
  return { item: m.item, subject: fillAll(m.item.subject, fill), body: fillAll(m.item.body, fill), exact: m.exact };
}

/** Steps 1..n of the best-matching sequence (same industry and tone), for template sequences. */
export function pickColdEmailSequence(w: ColdEmailWanted, fill: Fill, max = 3) {
  const out: { step: number; subject: string; body: string; id: string }[] = [];
  for (let step = 1; step <= max; step++) {
    const p = pickColdEmail({ ...w, step }, fill);
    if (out.some((o) => o.id === p.item.id)) break;
    out.push({ step, subject: p.subject, body: p.body, id: p.item.id });
  }
  return out;
}

export type LinkedInKind = 'posts' | 'connectionNotes' | 'dms' | 'commentReplies';

export function pickLinkedIn(kind: LinkedInKind, wanted: Record<string, string | undefined>, fill: Fill, exclude: string[] = []): { item: TextItem; text: string } {
  const content = demoLinkedIn();
  const list = content[kind].length ? content[kind] : content.posts;
  const pool = list.filter((i) => !exclude.includes(i.id));
  const m = bestMatch(pool.length ? pool : list, wanted);
  return { item: m.item, text: fillAll(m.item.text, fill) };
}

/** Several distinct items of one kind, best match first. */
export function pickLinkedInMany(kind: LinkedInKind, wanted: Record<string, string | undefined>, fill: Fill, n: number) {
  const out: { item: TextItem; text: string }[] = [];
  for (let i = 0; i < n; i++) {
    const p = pickLinkedIn(kind, wanted, fill, out.map((o) => o.item.id));
    if (out.some((o) => o.item.id === p.item.id)) break;
    out.push(p);
  }
  return out;
}

/** A post's text as hook / body / CTA (first line, middle, last question). */
export function splitPost(text: string): { hook: string; body: string; cta: string } {
  const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) return { hook: text.trim(), body: '', cta: '' };
  const last = parts[parts.length - 1];
  const hasCta = /\?\s*$/.test(last);
  return { hook: parts[0], body: parts.slice(1, hasCta ? -1 : undefined).join('\n\n'), cta: hasCta ? last : '' };
}

export function pickInboxReply(threadText: string, fill: Fill) {
  const intent = inboxIntentOf(threadText);
  const m = bestMatch(demoInboxReplies(), { intent });
  return { intent, item: m.item, reply: fillAll(m.item.reply, fill) };
}

export function pickRebuttal(text: string): { rebuttal: CopilotRebuttal; matched: boolean } {
  const list = demoRebuttals();
  const r = matchRebuttal(text, list);
  return { rebuttal: r ?? list[0], matched: Boolean(r) };
}

/** The rep's opening line from the Dialer script (Phone touches in the outbound writer). */
export function phoneOpener(fill: Fill): string {
  const s = demoDialerScript();
  const rep = s.turns.find((t) => t.speaker === 'rep');
  return fillAll(stripAudioTags(rep?.text ?? 'Hi {{firstName}}, thanks for picking up.'), fill);
}

export const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** A rebuttal paragraph as Acknowledge / Respond / Move (first sentence, middle, last question). */
export function armSplit(text: string): { acknowledge: string; respond: string; move: string } {
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g)?.map((s) => s.trim()) ?? [text.trim()];
  if (sentences.length === 1) return { acknowledge: '', respond: sentences[0], move: '' };
  if (sentences.length === 2) return { acknowledge: sentences[0], respond: '', move: sentences[1] };
  return { acknowledge: sentences[0], respond: sentences.slice(1, -1).join(' '), move: sentences[sentences.length - 1] };
}

/**
 * Server only. Client details never reach the AI provider from Client Projects (the planner, the status-note rewrite and
 * Ask Copilot): every client-identifying value is swapped for a placeholder before the call and put back in the reply
 * (lib/agreements/redact: any case, punctuation variants, longest first, exact restore).
 *
 * Redacted values, per project:
 *  - the project's client name and client contact email;
 *  - client-side people (names and emails);
 *  - every envelope for this client (linked on a card, attached as a document, or matching the client by any of its
 *    client names): all its client names, SEC number, street, city, sales lead and "prepared for", and the signer's and
 *    copy recipients' names and emails;
 *  - in document text, any email address or phone number found by pattern.
 * Our own details (Appointmentlyy, the owner and sender in Agreements settings, our side's people) are left alone.
 */
import { getAgreementStore } from '@/lib/server/agreementStore';
import { clientNamesOf, loadSettings } from '@/lib/server/agreements/core';
import { getClientProjectStore } from '@/lib/server/clientProjectStore';
import { mapFromValues, redact, redactPatterns, restore, type RedactionMap } from '@/lib/agreements/redact';
import type { Envelope } from '@/lib/agreements/envelope';
import type { Project } from '@/lib/clientProjects/types';

const FIELD_NAMES: Record<string, string> = {
  clientSecNo: 'CLIENT_REG_NO',
  clientStreet: 'CLIENT_ADDRESS',
  clientCity: 'CLIENT_CITY',
  salesLead: 'CLIENT_CONTACT',
  preparedFor: 'CLIENT_PREPARED_FOR',
};

/** Our own side: never redacted. */
const OUR_WORDS = /appointmentlyy/i;

export interface ProjectRedaction {
  map: RedactionMap;
  /** Text with every known client value and every client email / phone number replaced. */
  redactText: (s: string) => string;
  /** Known client values only (no pattern pass): for short project facts. */
  redactKnown: (s: string) => string;
  restore: (s: string) => { text: string; unknown: string[] };
}

/** The envelopes that belong to these projects: linked on a card, attached as a planner document, or for the same client. */
async function envelopesFor(projects: Project[]): Promise<Envelope[]> {
  let all: Envelope[] = [];
  try {
    all = await getAgreementStore().listEnvelopes();
  } catch (err) {
    console.error('[client-projects redact envelopes]', err instanceof Error ? err.message : err);
    return [];
  }
  // Loaded here, not at the top: intake -> service -> ai -> this module would be an import cycle.
  const { envelopeIsFor } = await import('@/lib/server/clientProjects/intake');
  const s = getClientProjectStore();
  const ids = new Set<string>();
  for (const p of projects) {
    const [reqs, files] = await Promise.all([s.listRequests(p.id).catch(() => []), s.listFiles(p.id, 'doc').catch(() => [])]);
    for (const r of reqs) if (r.config.envelopeId) ids.add(r.config.envelopeId);
    for (const f of files) if (f.source.startsWith('agreement:')) ids.add(f.source.slice('agreement:'.length));
  }
  return all.filter((e) => ids.has(e.id) || projects.some((p) => envelopeIsFor(e, p.clientName)));
}

export async function projectRedaction(projects: Project[]): Promise<ProjectRedaction> {
  const { settings } = await loadSettings().catch(() => ({ settings: null }));
  const ours = new Set(
    [settings?.ownerEmail, settings?.senderEmail, settings?.replyTo, settings?.ownerName, settings?.senderName, ...projects.flatMap((p) => p.people.filter((x) => x.side === 'us').flatMap((x) => [x.name, x.email]))]
      .filter((x): x is string => Boolean(x && x.trim()))
      .map((x) => x.trim().toLowerCase()),
  );
  const ourDomains = new Set([...ours].filter((x) => x.includes('@')).map((x) => x.split('@')[1]));
  const isOurs = (v: string) => {
    const low = v.trim().toLowerCase();
    return !low || OUR_WORDS.test(low) || ours.has(low) || (low.includes('@') && ourDomains.has(low.split('@')[1]));
  };
  const list: { name: string; value: string }[] = [];
  const push = (name: string, value: string | null | undefined) => {
    if (value && !isOurs(value)) list.push({ name, value });
  };
  for (const p of projects) {
    push('CLIENT_NAME', p.clientName);
    push('CLIENT_EMAIL', p.clientContactEmail);
    for (const x of p.people.filter((y) => y.side === 'client')) {
      push('CLIENT_PERSON', x.name);
      push('CLIENT_EMAIL', x.email);
    }
  }
  for (const e of await envelopesFor(projects)) {
    for (const n of clientNamesOf(e)) push('CLIENT_NAME', n);
    for (const [k, name] of Object.entries(FIELD_NAMES)) push(name, typeof e.fieldValues?.[k] === 'string' ? e.fieldValues[k] : '');
    push('CLIENT_SIGNER', e.recipient?.name);
    push('CLIENT_EMAIL', e.recipient?.email);
    for (const c of e.cc ?? []) {
      if (c.removedAt) continue;
      push('CLIENT_CONTACT', c.name);
      push('CLIENT_EMAIL', c.email);
    }
  }
  const map = mapFromValues(list);
  return {
    map,
    redactKnown: (s) => redact(s, map),
    redactText: (s) => redactPatterns(redact(s, map), map, isOurs),
    restore: (s) => restore(s, map),
  };
}

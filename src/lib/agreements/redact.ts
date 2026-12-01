/**
 * "Revise with AI": client details are removed before anything reaches the AI provider, and put back in its reply.
 *
 * - redact(): every client-identifying value (from the template's own client fields, and the envelope's recipient and
 *   copy recipients) is replaced in the text with a stable placeholder such as [CLIENT_NAME] or [CLIENT_REG_NO]. Longest
 *   values first, exact text only, white space tolerated as in the wording-replacement matcher (textEdits editPattern).
 * - restore(): placeholders in the reply go back to the real values BEFORE any screening, so the usual checks (exact
 *   once, Check flags, links / emails / bank details) run on real text. A placeholder that is not in the map is an
 *   error for that change (it is listed under "Not used").
 * - Our own company details (Appointmentlyy, the provider's signer, address and TIN) are not client data and stay.
 * - The owner's typed instruction is NOT redacted: it is the owner's own words, sent as written.
 */
import type { TemplateField } from '@/lib/agreements/templates/types';
import { normText } from '@/lib/agreements/revision';

/** Client-side field keys of the revisable templates (proposal-growth v1 / v2 / v3, service-agreement v1) -> placeholder. */
export const CLIENT_FIELD_PLACEHOLDERS: Record<string, string> = {
  clientLegal: 'CLIENT_LEGAL_NAME',
  clientShort: 'CLIENT_NAME',
  clientSecNo: 'CLIENT_REG_NO',
  clientStreet: 'CLIENT_ADDRESS',
  clientCity: 'CLIENT_CITY',
  salesLead: 'CLIENT_CONTACT',
  preparedFor: 'CLIENT_PREPARED_FOR',
};

/** Client fields the AI may change only when the owner's instruction mentions them. */
export const REDACTED_FIELD_KEYS = Object.keys(CLIENT_FIELD_PLACEHOLDERS);

export interface RedactionEntry {
  placeholder: string; // "[CLIENT_NAME]"
  value: string; // the real value, normalised
}

export interface RedactionMap {
  entries: RedactionEntry[];
}

const PLACEHOLDER_RE = /\[CLIENT_[A-Z0-9_]+\]/g;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The value as a pattern: its characters in order, optional zero-width breaks between them, any white space between words. */
function flexPattern(value: string): RegExp {
  const words = normText(value).split(' ').filter(Boolean);
  const Z = '[\\u200B\\u00AD]?';
  return new RegExp(words.map((w) => [...w].map(esc).join(Z)).join('[\\s\\u00A0\\u200B]+'), 'g');
}

/**
 * The redaction map for one envelope: its client field values, the signer's name and email, and each copy recipient's
 * name and email. Values shorter than 3 characters are skipped (too likely to match ordinary text); the same value
 * appearing twice gets one placeholder.
 */
export function buildRedactionMap(input: {
  fields: TemplateField[];
  values: Record<string, string>;
  recipient?: { name?: string; email?: string } | null;
  cc?: { name?: string; email?: string; removedAt?: string | null }[];
}): RedactionMap {
  const seen = new Map<string, string>();
  const used = new Set<string>();
  const add = (base: string, raw: string | undefined) => {
    const value = normText(String(raw ?? '').replace(/[⟦⟧]|\*\*/g, ''));
    if (value.length < 3 || seen.has(value)) return;
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
    used.add(name);
    seen.set(value, `[${name}]`);
  };
  for (const f of input.fields) {
    const ph = CLIENT_FIELD_PLACEHOLDERS[f.key];
    if (ph) add(ph, input.values[f.key] ?? f.default ?? '');
  }
  add('CLIENT_SIGNER', input.recipient?.name);
  add('CLIENT_EMAIL', input.recipient?.email);
  for (const c of (input.cc ?? []).filter((x) => !x.removedAt)) {
    add('CLIENT_CONTACT', c.name);
    add('CLIENT_EMAIL', c.email);
  }
  // Longest first, so a short name inside a longer one ("STACKph" in "STACKph leadership") never splits it.
  const entries = [...seen.entries()].map(([value, placeholder]) => ({ value, placeholder })).sort((a, b) => b.value.length - a.value.length);
  return { entries };
}

/** Text with every client value replaced by its placeholder. */
export function redact(text: string, map: RedactionMap): string {
  let out = text;
  for (const e of map.entries) out = out.replace(flexPattern(e.value), () => e.placeholder);
  return out;
}

/** Placeholders back to real values. `unknown` lists any [CLIENT_…] placeholder that is not in the map. */
export function restore(text: string, map: RedactionMap): { text: string; unknown: string[] } {
  const byPh = new Map(map.entries.map((e) => [e.placeholder, e.value]));
  const unknown: string[] = [];
  const out = text.replace(PLACEHOLDER_RE, (ph) => {
    const v = byPh.get(ph);
    if (v === undefined) {
      unknown.push(ph);
      return ph;
    }
    return v;
  });
  return { text: out, unknown };
}

/** Field values as sent to the AI: each value redacted. */
export function redactValues(values: Record<string, string>, map: RedactionMap): Record<string, string> {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, redact(String(v ?? ''), map)]));
}

/**
 * The owner's instruction mentions this client field: its label (or the label without "Client"), or the new value
 * itself, appears in the instruction. Otherwise the AI may not change it.
 */
export function instructionMentions(instruction: string, f: Pick<TemplateField, 'label'>, newValue: string): boolean {
  const ins = normText(instruction).toLowerCase();
  const label = normText(f.label.replace(/\(.*?\)/g, '')).toLowerCase();
  const short = label.replace(/^client\s+/, '');
  const nv = normText(newValue).toLowerCase();
  return (!!label && ins.includes(label)) || (short.length >= 4 && ins.includes(short)) || (nv.length >= 3 && ins.includes(nv));
}

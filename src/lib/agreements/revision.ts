/**
 * "Revise with AI" (owner only): the parts shared by the server and the owner console. Browser + server safe.
 *
 * A revision is a NEW draft made from an existing proposal / contract envelope: the same template and recipients,
 * with changed field values and sentence-level wording replacements ({ old exact text -> new text }). The wording
 * replacements are stored in the draft's own field values under REVISION_KEY (JSON), so they are frozen with the
 * document when it is sent (the PDF is rendered from the field values at send, hashed and stored; the signed and
 * final PDFs are built from that stored file). The original envelope is never changed.
 *
 * Nothing here trusts its input: parseRevision rebuilds a stored revision field by field, fieldValueProblem checks
 * a value against its field's type, and checkReasons flags new figures the owner did not give (the "Check" tick).
 */
import type { EnvelopeStatus, TemplateMeta, BillingInfo } from '@/lib/agreements/envelope';
import type { TemplateField } from '@/lib/agreements/templates/types';

/** Field-values key that holds the revision (JSON). Never a template field; never shown as one. */
export const REVISION_KEY = '__revision';

export const REVISE_LIMITS = {
  /** The owner's plain-words instruction. */
  instructionMax: 2000,
  /** Field changes + wording changes in one revision. */
  maxChanges: 40,
  /** One wording change: the old text (a sentence or part of one) and its replacement. */
  oldMin: 4,
  oldMax: 800,
  newMax: 1500,
  /** A changed field value (textarea fields included). */
  valueMax: 4000,
  /** The document text given to the AI. */
  docChars: 150_000,
} as const;

/** Templates whose text the shared PDF primitives draw (custom proposals have their own editor). */
export const REVISABLE_TEMPLATE_IDS: readonly string[] = ['proposal-growth-v1', 'proposal-growth-v2', 'proposal-growth-v3', 'service-agreement-v1'];

/** Client contracts: UAT terms are mandatory in every one. */
export const CONTRACT_TEMPLATE_IDS: readonly string[] = REVISABLE_TEMPLATE_IDS;

export const REVISABLE_STATUSES: readonly EnvelopeStatus[] = ['draft', 'sent', 'opened', 'declined', 'expired'];

/** Revise with AI applies: a proposal or contract (not a billing statement), not completed or revoked. */
export function canRevise(e: { templateId: string; status: EnvelopeStatus; templateMeta: TemplateMeta | null; billing: BillingInfo | null }): boolean {
  if (!REVISABLE_TEMPLATE_IDS.includes(e.templateId)) return false;
  if (e.billing || e.templateMeta?.action === 'view') return false;
  return REVISABLE_STATUSES.includes(e.status);
}

export interface TextEdit {
  old: string;
  new: string;
}

export interface Revision {
  v: 1;
  /** The envelope this draft was revised from. */
  from: string;
  /** Wording replacements, applied at render time by the shared PDF text primitives. */
  edits: TextEdit[];
  /** Fields the revision changed: key -> the value in the envelope it came from (for the "old value left" check). */
  changed: Record<string, string>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Rebuild a stored revision (unknown keys dropped, types and caps checked); null when unusable. */
export function parseRevision(raw: unknown): Revision | null {
  let v: unknown = raw;
  if (typeof raw === 'string') {
    if (!raw || raw.length > 200_000) return null;
    try {
      v = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isObj(v) || v.v !== 1 || typeof v.from !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(v.from)) return null;
  if (!Array.isArray(v.edits) || v.edits.length > REVISE_LIMITS.maxChanges) return null;
  const edits: TextEdit[] = [];
  for (const e of v.edits) {
    if (!isObj(e) || typeof e.old !== 'string' || typeof e.new !== 'string') return null;
    if (e.old.length < REVISE_LIMITS.oldMin || e.old.length > REVISE_LIMITS.oldMax || e.new.length > REVISE_LIMITS.newMax) return null;
    edits.push({ old: e.old, new: e.new });
  }
  const changed: Record<string, string> = {};
  if (isObj(v.changed)) {
    for (const [k, x] of Object.entries(v.changed).slice(0, 100)) {
      if (/^[A-Za-z0-9_]{1,60}$/.test(k) && typeof x === 'string' && x.length <= 20_000) changed[k] = x;
    }
  }
  return { v: 1, from: v.from, edits, changed };
}

export const serializeRevision = (r: Revision): string => JSON.stringify({ v: 1, from: r.from, edits: r.edits.map((e) => ({ old: e.old, new: e.new })), changed: r.changed });

/** The revision stored in an envelope's field values, or null. */
export function revisionOf(values: Record<string, string> | null | undefined): Revision | null {
  const raw = values?.[REVISION_KEY];
  return typeof raw === 'string' ? parseRevision(raw) : null;
}

export function withoutRevision(values: Record<string, string>): Record<string, string> {
  if (!(REVISION_KEY in values)) return values;
  const { [REVISION_KEY]: _r, ...rest } = values;
  void _r;
  return rest;
}

export function withRevision(values: Record<string, string>, r: Revision | null): Record<string, string> {
  const base = withoutRevision(values);
  return r ? { ...base, [REVISION_KEY]: serializeRevision(r) } : base;
}

// ------------------------------------------------------------------ text

/** Text as compared: zero-width and soft hyphens dropped, every run of white space (no-break too) one space. */
export const normText = (s: string): string => s.replace(/[​­﻿]/g, '').replace(/[\s ]+/g, ' ').trim();

/** Non-overlapping occurrences of `needle` in `hay` (both already normalised). */
export function countIn(hay: string, needle: string): number {
  if (!needle) return 0;
  let n = 0;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) n++;
  return n;
}

// ------------------------------------------------------------------ field values

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(s: string): boolean {
  const m = ISO_DATE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Why `value` is not a valid value for this field (its declared type), or null when it is. */
export function fieldValueProblem(f: TemplateField, value: string): string | null {
  if (value.length > REVISE_LIMITS.valueMax) return 'The value is too long.';
  if (/[⟦⟧]|\*\*/.test(value)) return 'The value has formatting marks.';
  const v = value.trim();
  if (!v) return f.required ? 'This field cannot be empty.' : null;
  switch (f.type) {
    case 'date':
      return isIsoDate(v) ? null : 'Not a valid date (YYYY-MM-DD).';
    case 'money':
    case 'number':
      return /^\d{1,12}(\.\d{1,2})?$/.test(v.replace(/,/g, '')) ? null : 'Not a plain number.';
    case 'select':
      return f.options?.length && !f.options.includes(v) ? `Must be one of: ${f.options.join(', ')}.` : null;
    case 'email':
      return EMAIL.test(v) ? null : 'Not an email address.';
    case 'text':
      return /[\r\n]/.test(value) ? 'Must be one line.' : v.length > 500 ? 'The value is too long.' : null;
    case 'textarea':
      return null;
    default:
      return 'Unknown field type.';
  }
}

/** A field value as the owner reads it in the review ("2 December 2026", "$4,000"). */
export function displayValue(f: Pick<TemplateField, 'type'>, value: string): string {
  const v = (value ?? '').trim();
  if (!v) return '(empty)';
  if (f.type === 'date' && isIsoDate(v)) return longDate(v);
  if (f.type === 'money' && /^\d+(\.\d+)?$/.test(v.replace(/,/g, ''))) return `$${groupAmount(Number(v.replace(/,/g, '')))}`;
  return v;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function longDate(iso: string): string {
  const m = ISO_DATE.exec(iso);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : iso;
}

export function groupAmount(n: number): string {
  const r = Math.round(n * 100) / 100;
  const [i, d] = (Number.isInteger(r) ? String(r) : r.toFixed(2)).split('.');
  return `${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d ? `.${d}` : ''}`;
}

// ------------------------------------------------------------------ the "Check" flag

const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'fifteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'ninety', 'hundred', 'thousand', 'million', 'half', 'double', 'twice', 'triple'];
const CLAIM_WORDS = ['guarantee', 'guaranteed', 'best', 'leading', 'industry-leading', 'proven', 'world-class', 'unmatched', 'unrivalled', 'unrivaled', 'cutting-edge', 'revolutionary', 'exclusive', '#1', 'number one', 'fastest', 'cheapest', 'largest', 'only platform'];

/** Numbers in a text as plain values ("$1,500.00" -> "1500", "20%" -> "20", "05" -> "5"). */
function numbersIn(s: string): Set<string> {
  const out = new Set<string>();
  for (const m of s.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const raw = m[0].replace(/,(?=\d{3}\b)/g, '').replace(/,$/, '');
    const n = Number(raw.replace(/,/g, ''));
    if (Number.isFinite(n)) out.add(String(n));
  }
  return out;
}

const wordsIn = (s: string, list: string[]) => list.filter((w) => new RegExp(`(^|[^a-z0-9#])${w.replace(/[.*+?^${}()|[\]\\#]/g, '\\$&')}($|[^a-z0-9])`, 'i').test(s));

/**
 * Why a new wording needs the owner's explicit tick ("Check"): numbers, amounts, percentages, dates (month names),
 * number words or claim words in `newText` that are in none of the sources (the owner's instruction, the new field
 * values, the old text). Empty when there is nothing to check.
 */
export function checkReasons(newText: string, sources: string[]): string[] {
  const src = sources.join('\n');
  const srcNumbers = numbersIn(src);
  // A date field value (YYYY-MM-DD) also gives its month name and day as the document prints them.
  for (const m of src.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) {
    srcNumbers.add(String(Number(m[1])));
    srcNumbers.add(String(Number(m[2])));
    srcNumbers.add(String(Number(m[3])));
  }
  const srcMonths = new Set([...wordsIn(src, MONTHS).map((x) => x.toLowerCase()), ...[...src.matchAll(/\d{4}-(\d{2})-\d{2}/g)].map((m) => (MONTHS[Number(m[1]) - 1] ?? '').toLowerCase())]);
  const reasons: string[] = [];
  const newNumbers = [...numbersIn(newText)].filter((n) => !srcNumbers.has(n));
  if (newNumbers.length) reasons.push(`New ${newNumbers.length === 1 ? 'figure' : 'figures'}: ${newNumbers.join(', ')}`);
  const months = wordsIn(newText, MONTHS).filter((m) => !srcMonths.has(m.toLowerCase()));
  if (months.length) reasons.push(`New date: ${months.join(', ')}`);
  const nw = wordsIn(newText, NUMBER_WORDS).filter((w) => !wordsIn(src, [w]).length);
  if (nw.length) reasons.push(`New number words: ${nw.join(', ')}`);
  const claims = wordsIn(newText, CLAIM_WORDS).filter((w) => !wordsIn(src, [w]).length);
  if (claims.length) reasons.push(`New claim words: ${claims.join(', ')}`);
  return reasons;
}

/** Wording that is never allowed in a revision: "proprietary", new statistics or data-volume claims. */
export function claimProblem(newText: string, oldText: string, instruction: string): string | null {
  const before = `${oldText}\n${instruction}`;
  if (/proprietary/i.test(newText) && !/proprietary/i.test(before)) return 'It adds the word “proprietary”.';
  const stat = /\b\d[\d,.]*\s*(%|x|×|times)\s+(more|higher|faster|better|increase|growth|uplift|lift|boost|fewer|less)\b/i.exec(newText);
  if (stat && !before.includes(stat[0])) return 'It adds a statistic.';
  const volume = /\b\d[\d,.]*\s*(m|million|k|thousand|bn|billion)?\+?\s+(contacts|leads|companies|records|prospects|users|customers|clients)\b/i.exec(newText);
  if (volume && /\d{3,}|million|thousand|billion|\+|\bm\b|\bk\b/i.test(volume[0]) && !before.includes(volume[0])) return 'It adds a data-volume claim.';
  return null;
}

// ------------------------------------------------------------------ review payloads (route <-> console)

export interface FieldChangeView {
  key: string;
  label: string;
  type: TemplateField['type'];
  old: string;
  new: string;
  oldText: string;
  newText: string;
  why: string;
}

export interface WordingChangeView {
  id: string;
  old: string;
  new: string;
  why: string;
  /** Reasons to tick "Check" (empty: none). */
  check: string[];
}

export interface RejectedChange {
  kind: 'field' | 'wording';
  what: string;
  reason: string;
}

export interface RevisionProposal {
  summary: string;
  fieldChanges: FieldChangeView[];
  wordingChanges: WordingChangeView[];
  rejected: RejectedChange[];
  notDone: string[];
}

/** What the owner accepted, sent back to preview or create (the server checks all of it again). */
export interface AcceptedRevision {
  instruction: string;
  fields: { key: string; new: string }[];
  wording: { old: string; new: string; checked?: boolean }[];
}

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

/** The field values carry a revision key (readable or not). */
export const hasRevisionKey = (values: Record<string, string> | null | undefined): boolean => !!values && Object.prototype.hasOwnProperty.call(values, REVISION_KEY);

/** Keep `from`'s stored revision exactly as stored (even unreadable: it must then fail loudly, never vanish). */
export function carryRevision(values: Record<string, string>, from: Record<string, string> | null | undefined): Record<string, string> {
  const base = withoutRevision(values);
  return from && hasRevisionKey(from) ? { ...base, [REVISION_KEY]: String(from[REVISION_KEY]) } : base;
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

/**
 * New text as stored: bidi overrides / isolates (U+202A-202E, U+2066-2069) and control characters (C0 except the new
 * line, and DEL) removed, so nothing invisible can reorder or hide what the signer reads.
 */
export const cleanNewText = (s: string): string => s.replace(/[\u202A-\u202E\u2066-\u2069]/g, '').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '');

const squash = (s: string) => s.toLowerCase().replace(/[\s\u00A0]+/g, '');
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const TAG_RE = /<\/?[A-Za-z!][^>]*>|<\/?[A-Za-z][A-Za-z0-9-]*\b/g;
const BANK_WORD_RE = /\b(?:iban|swift|bic|routing(?: number)?|sort code|account (?:no|number|name|#)|acct|bank account|bank details|beneficiary|gcash|paypal|wise\.com)\b/gi;
const DIGIT_RUN_RE = /\d(?:[ -]?\d){7,}/g;

/**
 * A web address, email address, HTML / markup, or bank / account-looking details in `newText` that is not already in
 * one of the sources (the old text, the owner's instruction). The AI may never add these. Null when there is none.
 */
export function addedUnsafeContent(newText: string, sources: string[]): string | null {
  const src = squash(sources.join('\n'));
  const fresh = (re: RegExp) => [...newText.matchAll(re)].map((m) => m[0]).filter((t) => !src.includes(squash(t)));
  if (fresh(URL_RE).length) return 'It adds a web address.';
  if (fresh(EMAIL_RE).length) return 'It adds an email address.';
  if (fresh(TAG_RE).length) return 'It adds HTML or other markup.';
  if (fresh(BANK_WORD_RE).length || fresh(DIGIT_RUN_RE).length) return 'It adds bank or account details.';
  return null;
}

/**
 * Why `value` is not a valid value for this field (its declared type), or null when it is. Text fields may not add a
 * web address, email address, markup or bank details that are not in `sources` (the old value, the instruction).
 */
export function fieldValueProblem(f: TemplateField, value: string, sources: string[] = []): string | null {
  if (value.length > REVISE_LIMITS.valueMax) return 'The value is too long.';
  if (/[⟦⟧]|\*\*/.test(value)) return 'The value has formatting marks.';
  if ((f.type === 'text' || f.type === 'textarea') && value.trim()) {
    const unsafe = addedUnsafeContent(value, sources);
    if (unsafe) return unsafe;
  }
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
export function checkReasons(newTextRaw: string, sources: string[]): string[] {
  const newText = cleanNewText(newTextRaw);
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

// ------------------------------------------------------------------ the AI reply: strict rebuild

export interface ParsedReply {
  summary: string;
  fields: { key: string; new: string; why: string }[];
  wording: { old: string; new: string; why: string }[];
  notDone: string[];
}

const str = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.slice(0, max) : null);

/**
 * Rebuild the model's reply: only `summary`, `field_changes`, `wording_changes` and `not_done` are read, each item
 * field by field (unknown keys dropped, wrong types rejected). More than REVISE_LIMITS.maxChanges changes, or a shape
 * that is not the schema, is an error (the caller asks once more, then gives up with a clear message).
 */
export function validateRevisionReply(raw: unknown): { ok: true; value: ParsedReply } | { ok: false; error: string } {
  if (!isObj(raw) || raw.__invalid) return { ok: false, error: 'the reply is not a JSON object' };
  const fc = raw.field_changes ?? [];
  const wc = raw.wording_changes ?? [];
  if (!Array.isArray(fc)) return { ok: false, error: '"field_changes" must be an array' };
  if (!Array.isArray(wc)) return { ok: false, error: '"wording_changes" must be an array' };
  if (fc.length + wc.length > REVISE_LIMITS.maxChanges) return { ok: false, error: `more than ${REVISE_LIMITS.maxChanges} changes` };
  const fields: ParsedReply['fields'] = [];
  for (const [i, x] of fc.entries()) {
    if (!isObj(x)) return { ok: false, error: `field_changes[${i}] is not an object` };
    const key = str(x.key, 80);
    const nv = typeof x.new_value === 'number' && Number.isFinite(x.new_value) ? String(x.new_value) : str(x.new_value, REVISE_LIMITS.valueMax + 1);
    if (key === null || nv === null) return { ok: false, error: `field_changes[${i}] needs "key" and "new_value" as text` };
    fields.push({ key: key.trim(), new: nv, why: (str(x.why, 300) ?? '').trim() });
  }
  const wording: ParsedReply['wording'] = [];
  for (const [i, x] of wc.entries()) {
    if (!isObj(x)) return { ok: false, error: `wording_changes[${i}] is not an object` };
    const o = str(x.old_text, REVISE_LIMITS.oldMax + 1);
    const n = str(x.new_text, REVISE_LIMITS.newMax + 1);
    if (o === null || n === null) return { ok: false, error: `wording_changes[${i}] needs "old_text" and "new_text" as text` };
    wording.push({ old: o, new: n, why: (str(x.why, 300) ?? '').trim() });
  }
  const notDone = (Array.isArray(raw.not_done) ? raw.not_done : []).map((s) => str(s, 300)?.trim() ?? '').filter(Boolean).slice(0, 10);
  return { ok: true, value: { summary: (str(raw.summary, 400) ?? '').trim(), fields, wording, notDone } };
}

/**
 * Screen proposed (or accepted) changes against the template and the CURRENT document, before any render:
 * - a field change must name one of the template's own fields, be valid for its type and differ from the current value;
 * - a wording change: old text 4-800 characters, found EXACTLY ONCE in the current document text, not overlapping
 *   another change, new text different, no formatting marks, no "proprietary" / statistics / data-volume claims,
 *   and it may not remove UAT terms from a contract.
 * Returns the usable changes and, for each one dropped, why.
 */
export function screenChanges(input: {
  templateId: string;
  fields: TemplateField[];
  current: Record<string, string>;
  docText: string;
  instruction: string;
  fieldChanges: { key: string; new: string; why?: string }[];
  wording: { old: string; new: string; why?: string }[];
}): { fields: FieldChangeView[]; wording: WordingChangeView[]; rejected: RejectedChange[] } {
  const rejected: RejectedChange[] = [];
  const out: FieldChangeView[] = [];
  const seen = new Set<string>();
  for (const c of input.fieldChanges) {
    const f = input.fields.find((x) => x.key === c.key);
    if (!f) {
      rejected.push({ kind: 'field', what: c.key.slice(0, 80) || '(no name)', reason: 'Not a field of this template.' });
      continue;
    }
    if (seen.has(f.key)) continue;
    const raw = cleanNewText(c.new.replace(/\r\n?/g, '\n'));
    const nv = f.type === 'money' || f.type === 'number' ? raw.trim().replace(/,/g, '') : raw.trim();
    const problem = fieldValueProblem(f, nv, [input.current[f.key] ?? f.default ?? '', input.instruction]);
    if (problem) {
      rejected.push({ kind: 'field', what: f.label, reason: problem });
      continue;
    }
    const old = input.current[f.key] ?? f.default ?? '';
    if (nv === old.trim()) continue;
    seen.add(f.key);
    out.push({ key: f.key, label: f.label, type: f.type, old, new: nv, oldText: displayValue(f, old), newText: displayValue(f, nv), why: c.why ?? '' });
  }

  const doc = normText(input.docText);
  const wording: WordingChangeView[] = [];
  const contract = CONTRACT_TEMPLATE_IDS.includes(input.templateId);
  const newValues = out.map((c) => c.new);
  for (const w of input.wording) {
    const old = normText(w.old);
    const nw = cleanNewText(w.new.replace(/\r\n?/g, '\n')).replace(/[ \t ]+/g, ' ').trim();
    const what = old.length > 90 ? `${old.slice(0, 87)}…` : old || '(empty)';
    const reject = (reason: string) => rejected.push({ kind: 'wording', what, reason });
    if (old.length < REVISE_LIMITS.oldMin) { reject('The old text is too short to find safely.'); continue; }
    if (old.length > REVISE_LIMITS.oldMax) { reject('The old text is too long: change one sentence at a time.'); continue; }
    if (nw.length > REVISE_LIMITS.newMax) { reject('The new text is too long.'); continue; }
    if (/[⟦⟧]|\*\*/.test(nw)) { reject('The new text has formatting marks.'); continue; }
    if (normText(nw) === old) continue;
    const n = countIn(doc, old);
    if (n === 0) { reject('This text is not in the document word for word.'); continue; }
    if (n > 1) { reject(`This text appears ${n} times in the document. Pick a longer, unique passage.`); continue; }
    const clash = wording.find((x) => x.old.includes(old) || old.includes(x.old) || overlaps(doc, x.old, old));
    if (clash) { reject('It overlaps another change.'); continue; }
    if (wording.some((x) => normText(x.new).includes(old))) { reject('It changes text another change adds.'); continue; }
    const claim = claimProblem(nw, old, input.instruction);
    if (claim) { reject(`${claim} The AI may not add claims.`); continue; }
    const unsafe = addedUnsafeContent(nw, [old, input.instruction]);
    if (unsafe) { reject(`${unsafe} The AI may not add links, contact or payment details.`); continue; }
    if (contract && uatMentions(nw) < uatMentions(old)) { reject('It removes UAT terms, which every client contract must keep.'); continue; }
    wording.push({ id: `w${wording.length + 1}`, old, new: nw, why: w.why ?? '', check: checkReasons(nw, [input.instruction, old, ...newValues]) });
  }
  return { fields: out, wording, rejected };
}

/** Two unique passages of the document overlap (one starts inside the other). */
function overlaps(doc: string, a: string, b: string): boolean {
  const ia = doc.indexOf(a);
  const ib = doc.indexOf(b);
  if (ia < 0 || ib < 0) return false;
  return ia < ib + b.length && ib < ia + a.length;
}

const uatMentions = (s: string) => (s.match(/\bUAT\b|user acceptance|acceptance test/gi) ?? []).length;

// ------------------------------------------------------------------ blocking checks for revised drafts (before send)

/** Numbered build payments (`payment1Amount`, `payment1Date`, ...): they add up to `buildFee`, and the dates are in order. */
export function paymentScheduleProblem(fields: TemplateField[], values: Record<string, string>): string | null {
  const nums = fields.map((f) => /^payment(\d+)Amount$/.exec(f.key)?.[1]).filter((x): x is string => !!x).map(Number).sort((a, b) => a - b);
  if (!nums.length || !fields.some((f) => f.key === 'buildFee')) return null;
  const money = (k: string) => {
    const v = (values[k] ?? fields.find((f) => f.key === k)?.default ?? '').replace(/[^0-9.]/g, '');
    return v && /^\d*\.?\d*$/.test(v) ? Number(v) : null;
  };
  const build = money('buildFee');
  const amounts = nums.map((n) => money(`payment${n}Amount`));
  if (build === null || amounts.some((a) => a === null)) return 'Fill in the build fee and every payment amount.';
  const sum = (amounts as number[]).reduce((s, a) => s + a, 0);
  if (Math.round(sum * 100) !== Math.round(build * 100)) return `The payments add up to $${groupAmount(sum)}, but the build fee is $${groupAmount(build)}. They must match.`;
  const dates = nums.filter((n) => fields.some((f) => f.key === `payment${n}Date`)).map((n) => (values[`payment${n}Date`] ?? fields.find((f) => f.key === `payment${n}Date`)?.default ?? '').trim());
  if (dates.some((d) => !isIsoDate(d))) return 'Every payment needs a valid due date.';
  for (let i = 1; i < dates.length; i++) if (!(dates[i - 1] < dates[i])) return 'The payment dates must be in order (1st before 2nd, 2nd before 3rd).';
  return null;
}

/** The ways a field value is printed in a document ("2 December 2026", "$2,000", "USD 2,000", ...). */
export function printedForms(f: Pick<TemplateField, 'type'>, value: string): string[] {
  const v = (value ?? '').trim();
  if (!v) return [];
  if (f.type === 'date') return isIsoDate(v) ? [longDate(v), v] : [];
  if (f.type === 'money') {
    const n = Number(v.replace(/,/g, ''));
    if (!Number.isFinite(n) || n <= 0) return [];
    const a = groupAmount(n);
    return [`$${a}`, `USD ${a}`, `PHP ${a}`, `₱${a}`, ...(n >= 1000 ? [a] : [])];
  }
  return [];
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bounded = (text: string, form: string) => new RegExp(`(?<![\\d.,])${escRe(form)}(?![\\d]|[.,]\\d)`).test(text);

/**
 * A date or amount the revision changed in a field that is still printed somewhere (hard-coded wording that did not
 * follow the field). A form that is also the current value of any field is not counted (it is still right there).
 */
export function leftoverValueProblems(fields: TemplateField[], values: Record<string, string>, changed: Record<string, string>, docText: string): string[] {
  const text = normText(docText);
  const legit = new Set<string>();
  for (const f of fields) for (const form of printedForms(f, values[f.key] ?? f.default ?? '')) legit.add(form);
  const out: string[] = [];
  for (const [key, oldValue] of Object.entries(changed)) {
    const f = fields.find((x) => x.key === key);
    if (!f) continue;
    const now = values[key] ?? f.default ?? '';
    if (now.trim() === oldValue.trim()) continue;
    const left = printedForms(f, oldValue).filter((form) => !legit.has(form) && bounded(text, form));
    if (left.length) out.push(`“${f.label}” changed from ${left[0]}, but ${left[0]} still appears in the document. Change that wording too.`);
  }
  return out;
}

/** Client contracts keep their UAT terms: the document still has its User Acceptance Testing annex and certificate. */
export function uatProblem(templateId: string, docText: string): string | null {
  if (!CONTRACT_TEMPLATE_IDS.includes(templateId)) return null;
  const t = normText(docText);
  return /User Acceptance Testing/.test(t) && /UAT Sign-off Certificate/.test(t) ? null : 'The UAT terms are missing. Every client contract must keep them.';
}

/**
 * Demo matching: which pre-written item answers what the user asked for. Pure functions (no I/O), shared by the
 * demo route handlers and the unit tests.
 * - Writers (cold email, LinkedIn, inbox reply, outbound writer): the best-matching item for the user's
 *   selections, else the closest one (never nothing).
 * - Copilot: objection keywords.
 * - Lead Finder: example prompts map to their saved searches; any other input gets a keyword match on industry,
 *   country and title, relaxed step by step so a search never comes back empty.
 */
import type {
  CopilotRebuttal,
  InboxIntent,
  LeadFinderContent,
  LfCompany,
  LfContact,
  LfFilters,
  LfSearch,
  MatchValue,
  MatchedItem,
} from './contentSchema';

export const norm = (v: unknown): string =>
  String(v ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const tokens = (v: unknown): string[] => norm(v).split(' ').filter((t) => t.length > 1 && !STOP.has(t));
const STOP = new Set(['the', 'and', 'for', 'with', 'who', 'are', 'in', 'of', 'at', 'to', 'a', 'an', 'on', 'that', 'our', 'their', 'is', 'be', 'by', 'or']);

/** Synonym groups: any word on the left side counts as the canonical value. */
const TONE: Record<string, string[]> = {
  direct: ['direct', 'crisp', 'concise', 'short', 'blunt', 'punchy', 'straight'],
  friendly: ['friendly', 'warm', 'casual', 'conversational', 'light', 'playful'],
  consultative: ['consultative', 'advisory', 'thoughtful', 'professional', 'formal', 'insight', 'expert'],
};
const PERSONA: Record<string, string[]> = {
  owner: ['owner', 'founder', 'ceo', 'president', 'managing director', 'md', 'principal', 'partner', 'proprietor'],
  ops: ['ops', 'operations', 'coo', 'operating', 'delivery', 'service', 'admin', 'practice manager'],
  cfo: ['cfo', 'finance', 'financial', 'controller', 'accounts', 'treasurer'],
  'sales-leader': ['sales', 'revenue', 'business development', 'bd', 'growth', 'commercial', 'cro', 'marketing'],
};
export const INDUSTRY: Record<string, string[]> = {
  construction: ['construction', 'builder', 'builders', 'building', 'civil', 'contractor', 'contractors', 'fit out', 'trades'],
  recruitment: ['recruitment', 'recruiting', 'recruiter', 'staffing', 'talent', 'hiring agency', 'headhunter'],
  'e commerce': ['e commerce', 'ecommerce', 'online store', 'online retail', 'dtc', 'd2c', 'shopify', 'retail', 'online brand'],
  logistics: ['logistics', 'freight', 'shipping', 'transport', 'trucking', '3pl', 'warehousing', 'supply chain', 'courier'],
  'professional services': ['professional services', 'accounting', 'accountants', 'legal', 'law firm', 'consulting', 'advisory', 'bookkeeping'],
  'healthcare admin': ['healthcare admin', 'healthcare', 'medical', 'clinic', 'clinics', 'dental', 'health', 'revenue cycle', 'billing'],
  'real estate': ['real estate', 'property', 'realty', 'realtor', 'brokerage', 'leasing'],
  saas: ['saas', 'software', 'tech', 'technology', 'startup', 'platform', 'app'],
};
export const COUNTRY: Record<string, string[]> = {
  AU: ['au', 'australia', 'australian', 'aussie', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide', 'anz'],
  UK: ['uk', 'united kingdom', 'britain', 'british', 'england', 'english', 'london', 'manchester', 'scotland', 'gb'],
  US: ['us', 'usa', 'united states', 'america', 'american', 'texas', 'california', 'new york', 'florida', 'states'],
};
export const SENIORITY: Record<string, string[]> = {
  'c-level': ['c level', 'c suite', 'founder', 'founders', 'owner', 'owners', 'ceo', 'coo', 'cfo', 'cto', 'president', 'managing director', 'managing partner', 'chief', 'executive', 'executives'],
  vp: ['vp', 'vice president', 'vps'],
  director: ['director', 'directors', 'head', 'heads', 'leader', 'leaders', 'leadership'],
  manager: ['manager', 'managers', 'lead', 'supervisor'],
};

const has = (haystack: string, phrase: string) => ` ${haystack} `.includes(` ${norm(phrase)} `);

/** The canonical key of a synonym group that `value` falls in, or the normalized value itself. */
export function canonical(groups: Record<string, string[]>, value: unknown): string {
  const n = norm(value);
  if (!n) return '';
  if (groups[n]) return n;
  for (const [key, words] of Object.entries(groups)) if (norm(key) === n || words.some((w) => has(n, w))) return key;
  return n;
}

export const toneOf = (v: unknown) => canonical(TONE, v);
export const personaOf = (title: unknown) => canonical(PERSONA, title);
export const industryOf = (v: unknown) => canonical(INDUSTRY, v);

function valueScore(want: MatchValue, got: MatchValue | undefined, key: string): number {
  if (got === undefined || got === '') return 0;
  if (typeof want === 'number' || typeof got === 'number') {
    const a = Number(want);
    const b = Number(got);
    if (Number.isFinite(a) && Number.isFinite(b)) return a === b ? 1 : Math.max(0, 1 - Math.abs(a - b) / 3) * 0.5;
  }
  const groups = key === 'tone' ? TONE : key === 'persona' ? PERSONA : key === 'industry' ? INDUSTRY : null;
  const w = groups ? canonical(groups, want) : norm(want);
  const options = String(got).split('|').map((g) => (groups ? canonical(groups, g) : norm(g)));
  if (options.includes(w)) return 1;
  // Partial credit: shared words ("cold calling" vs "calling").
  const wt = new Set(tokens(w));
  let best = 0;
  for (const o of options) {
    const ot = tokens(o);
    if (!ot.length || !wt.size) continue;
    const shared = ot.filter((t) => wt.has(t)).length;
    best = Math.max(best, (shared / Math.max(ot.length, wt.size)) * 0.6);
  }
  return best;
}

export interface MatchResult<T> {
  item: T;
  score: number;
  /** Every wanted key matched exactly. */
  exact: boolean;
}

/**
 * The item whose `match` best fits `wanted` (weighted per key). Ties keep file order; with nothing wanted, or
 * nothing matching at all, the first item is the closest. `items` must not be empty.
 */
export function bestMatch<T extends MatchedItem>(
  items: T[],
  wanted: Record<string, MatchValue | undefined | null>,
  weights: Record<string, number> = {},
): MatchResult<T> {
  if (!items.length) throw new Error('bestMatch: no items');
  const keys = Object.entries(wanted).filter(([, v]) => v !== undefined && v !== null && v !== '') as [string, MatchValue][];
  let best: MatchResult<T> = { item: items[0], score: -1, exact: false };
  for (const item of items) {
    let score = 0;
    let exact = keys.length > 0;
    for (const [k, v] of keys) {
      const s = valueScore(v, item.match[k], k);
      if (s < 1) exact = false;
      score += s * (weights[k] ?? 1);
    }
    if (score > best.score) best = { item, score, exact };
  }
  return best;
}

// ------------------------------------------------------------------ inbox

/** Read the intent of a prospect's email (for the inbox reply writer). */
export function inboxIntentOf(text: string): InboxIntent {
  const t = norm(text);
  if (/\b(unsubscribe|remove me|opt out|stop emailing|do not contact|dont contact|take me off|stop contacting)\b/.test(t)) return 'opt_out';
  if (/\b(not the right person|wrong person|speak to|talk to|reach out to|try|contact) [a-z]+\b.*\b(she|he|they|runs|handles|manages|in charge)\b/.test(t) || /\b(not the right person|wrong person|refer|referral)\b/.test(t)) return 'referral';
  if (/\b(not now|next quarter|next year|new year|maybe later|not a priority|circle back|reach out in|later this year|busy right now|timing)\b/.test(t)) return 'not_now';
  if (/\b(too expensive|tried|already have|not sure|concern|worried|quality|risk|cost|price|budget|but)\b/.test(t)) return 'objection';
  return 'interested';
}

// ------------------------------------------------------------------ copilot

/** The rebuttal whose keywords best match what the buyer said (longer phrases count more), or null. */
export function matchRebuttal(text: string, list: CopilotRebuttal[]): CopilotRebuttal | null {
  const t = norm(text);
  if (!t) return null;
  let best: { r: CopilotRebuttal; score: number } | null = null;
  for (const r of list) {
    let score = 0;
    for (const k of r.keywords) if (has(t, k)) score += 1 + norm(k).split(' ').length;
    if (has(t, r.objection)) score += 5;
    if (score > 0 && (!best || score > best.score)) best = { r, score };
  }
  return best?.r ?? null;
}

// ------------------------------------------------------------------ lead finder

export interface LfHit {
  contact: LfContact;
  company: LfCompany;
}

export interface LfResult {
  hits: LfHit[];
  filters: LfFilters;
  /** The example search this came from, when the prompt was one of them. */
  savedSearch: LfSearch | null;
  /** Filters dropped to avoid an empty result, in order. */
  relaxed: string[];
  /** Matching companies (free count). */
  companyCount: number;
}

/** An example prompt (or something very close to it) -> its saved search. */
export function matchSavedSearch(prompt: string, content: LeadFinderContent): LfSearch | null {
  const p = norm(prompt);
  if (!p) return null;
  const pt = new Set(tokens(p));
  let best: { s: LfSearch; score: number } | null = null;
  for (const s of content.searches) {
    const sp = norm(s.prompt);
    if (sp === p) return s;
    const st = tokens(sp);
    if (!st.length) continue;
    const shared = st.filter((t) => pt.has(t)).length;
    const jaccard = shared / new Set([...st, ...pt]).size;
    if (jaccard >= 0.7 && (!best || jaccard > best.score)) best = { s, score: jaccard };
  }
  return best?.s ?? null;
}

/** Keyword filters from free text: industry, country, seniority, title words and a head-count range. */
export function filtersFromPrompt(prompt: string, content: LeadFinderContent): LfFilters {
  const t = norm(prompt);
  const countries = Object.entries(COUNTRY).filter(([, words]) => words.some((w) => has(t, w))).map(([c]) => c);
  const known = [...new Set(content.companies.map((c) => c.industry))];
  const industries = known.filter((ind) => {
    const key = industryOf(ind);
    return has(t, ind) || (INDUSTRY[key] ?? []).some((w) => has(t, w));
  });
  const seniority = Object.entries(SENIORITY).filter(([, words]) => words.some((w) => has(t, w))).map(([s]) => s);
  const titleWords = ['operations', 'sales', 'finance', 'marketing', 'customer', 'delivery', 'revenue', 'hr', 'people', 'it'];
  const titles = titleWords.filter((w) => has(t, w));
  const f: LfFilters = {};
  if (countries.length) f.countries = countries;
  if (industries.length) f.industries = industries;
  if (seniority.length) f.seniority = seniority;
  if (titles.length) f.titles = titles;
  // Ranges are read from the raw text ("11-200 staff"): normalising turns the dash into a space.
  const range = prompt.match(/\b(\d{1,5})\s*(?:to|-|–|and)\s*(\d{1,5})\b/i);
  if (range) {
    f.employeesMin = Number(range[1]);
    f.employeesMax = Number(range[2]);
  } else if (/\b(small|smb|small business|startup|startups)\b/.test(t)) {
    f.employeesMin = 1;
    f.employeesMax = 50;
  } else if (/\b(mid market|midsize|mid size|scaling|growing)\b/.test(t)) {
    f.employeesMin = 11;
    f.employeesMax = 500;
  }
  return f;
}

function hitMatches(h: LfHit, f: LfFilters): boolean {
  if (f.countries?.length && !f.countries.some((c) => canonical(COUNTRY, c).toUpperCase() === canonical(COUNTRY, h.company.country).toUpperCase())) return false;
  if (f.industries?.length && !f.industries.some((i) => industryOf(i) === industryOf(h.company.industry))) return false;
  if (f.seniority?.length && !f.seniority.some((s) => canonical(SENIORITY, s) === canonical(SENIORITY, h.contact.seniority))) return false;
  if (f.titles?.length && !f.titles.some((w) => has(norm(h.contact.title), w))) return false;
  if (f.employeesMin !== undefined && h.company.employees < f.employeesMin) return false;
  if (f.employeesMax !== undefined && h.company.employees > f.employeesMax) return false;
  return true;
}

const RELAX_ORDER: (keyof LfFilters)[] = ['titles', 'seniority', 'employeesMin', 'employeesMax', 'industries', 'countries'];

/** Contacts for a set of filters; relaxed one filter at a time (titles first, country last) until something matches. */
export function searchLeadFinder(filters: LfFilters, content: LeadFinderContent, savedSearch: LfSearch | null = null): LfResult {
  const companies = new Map(content.companies.map((c) => [c.id, c]));
  const all: LfHit[] = content.contacts.flatMap((contact) => {
    const company = companies.get(contact.companyId);
    return company ? [{ contact, company }] : [];
  });
  if (savedSearch) {
    const ids = new Set(savedSearch.contactIds);
    const hits = all.filter((h) => ids.has(h.contact.id));
    return { hits, filters: savedSearch.filters, savedSearch, relaxed: [], companyCount: new Set(hits.map((h) => h.company.id)).size };
  }
  let f: LfFilters = { ...filters };
  const relaxed: string[] = [];
  let hits = all.filter((h) => hitMatches(h, f));
  for (const key of RELAX_ORDER) {
    if (hits.length) break;
    if (f[key] === undefined || (Array.isArray(f[key]) && !(f[key] as unknown[]).length)) continue;
    f = { ...f };
    delete f[key];
    relaxed.push(key);
    hits = all.filter((h) => hitMatches(h, f));
  }
  if (!hits.length) hits = all;
  return { hits, filters, savedSearch: null, relaxed, companyCount: new Set(hits.map((h) => h.company.id)).size };
}

/** Prompt -> result: an example search when it is one, else keyword filters. */
export function leadFinderForPrompt(prompt: string, content: LeadFinderContent): LfResult {
  const saved = matchSavedSearch(prompt, content);
  if (saved) return searchLeadFinder(saved.filters, content, saved);
  return searchLeadFinder(filtersFromPrompt(prompt, content), content);
}

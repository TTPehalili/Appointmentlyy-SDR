/**
 * GetLeads Job Post Signals & Decision-Maker Lookup (server-only).
 *
 * 3-step workflow:
 *  01. Search hiring signals via POST /api/v1/jobs/search (role or description keywords) or
 *      POST /api/v1/jobs/enrich (company domains / LinkedIn slugs). Covered by GetLeads' separate
 *      Jobs fair-use budget (0 contact credits).
 *  02. Group matching postings by company, extract contextual excerpts around matched keywords,
 *      and return full job descriptions + LinkedIn/source URLs for manual qualification.
 *  03. Pull decision-makers for qualified companies via POST /api/v1/contacts/lookup/decision-makers
 *      or POST /api/v1/contacts/search (1 credit per contact returned).
 */
import { createHash } from 'node:crypto';
import { isDemoMode } from '@/lib/demoDeployment';
import { demoChokepoint } from '@/lib/server/demoGuard';
import {
  GETLEADS_COLUMNS,
  getLeadsConfigFromEnv,
  parseGetLeadsContact,
  summariseProviderMessage,
  type GetLeadsConfig,
} from './getleads';
import { classifyProviderError, type ProviderErrorKind } from './provider';
import type { SanitizedIcpProspect } from '@/lib/leadData/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const REQUEST_TIMEOUT_MS = 35_000;
const LOG = '[JobSignals]';

export type JobSignalMode = 'role' | 'description' | 'enrich';

export interface JobSignalPosting {
  id: string;
  title: string;
  companyName: string;
  companyDomain: string;
  companyLinkedinSlug: string;
  companyLinkedinUrl: string;
  jobFunction: string;
  employmentType: string;
  workplaceType: string;
  location: string;
  countryIso: string;
  postedAt: string;
  salaryLabel: string;
  sources: string[];
  linkedinJobUrl: string;
  primaryUrl: string;
  description: string;
  matchedTerms: string[];
  excerpts: string[];
}

export interface JobSignalCompanyGroup {
  id: string;
  companyName: string;
  companyDomain: string;
  companyLinkedinSlug: string;
  companyLinkedinUrl: string;
  countries: string[];
  latestPostedAt: string;
  openRoleCount: number;
  matchedTerms: string[];
  postings: JobSignalPosting[];
}

export interface JobsFairUseSummary {
  dailyUsed: number;
  dailyCap: number;
  dailyRemaining: number;
  monthlyUsed: number;
  monthlyCap: number;
  monthlyRemaining: number;
}

export interface GetLeadsUsageSummary {
  plan: string;
  creditsRemaining: number | null;
  jobsFairUse?: JobsFairUseSummary;
}

export interface JobSignalsSearchParams {
  mode: JobSignalMode;
  /** Role trigger: e.g. "Business Development Manager" or comma-separated roles. */
  roleQuery?: string;
  /** Description trigger: comma-separated tool/keyword mentions (OR across terms), e.g. "apollo.io, zoominfo, lusha". */
  descriptionQuery?: string;
  /** Enrich mode: list of company domains or LinkedIn slugs. */
  companies?: string[];
  /** ISO-2 codes (e.g. ['US', 'AU', 'GB', 'CA']). Empty = global. */
  countries?: string[];
  /** Default true: restrict to LinkedIn job postings (`sources: ['linkedin']`). */
  linkedinOnly?: boolean;
  /** 'any' | 'remote' | 'hybrid' | 'onsite' */
  workplaceType?: 'any' | 'remote' | 'hybrid' | 'onsite';
  /** Number of days back (e.g. 7, 14, 30) or 0 for any time. */
  postedWithinDays?: number;
  /** Max postings to fetch per search query (default 50–100, max 100). */
  limit?: number;
  /** Offset into GetLeads job search results for loading more companies. */
  offset?: number;
}

export interface JobSignalsSearchResult {
  ok: true;
  companies: JobSignalCompanyGroup[];
  totalMatchingPostings: number;
  fetchedPostings: number;
  nextOffset: number;
  hasMore: boolean;
  jobsFairUse?: JobsFairUseSummary;
  warnings: string[];
}

export interface JobSignalsErrorResult {
  ok: false;
  status: number;
  kind: ProviderErrorKind;
  error: string;
}

export interface PullDecisionMakersCompanyInput {
  companyId: string;
  companyName: string;
  companyDomain?: string;
  companyLinkedinUrl?: string;
  jobTitle?: string;
  linkedinJobUrl?: string;
  matchedTerms?: string[];
}

export interface PullDecisionMakersParams {
  companies: PullDecisionMakersCompanyInput[];
  /** Optional custom titles (comma-separated). When empty, uses GetLeads decision-makers lookup (C-level/VP/Director). */
  targetTitles?: string;
  /** Max contacts per company (1..25, default 2). */
  limitPerCompany?: number;
  /** Optional total contact cap across the entire pull to protect credits (1..500). */
  maxTotalContacts?: number;
  /** Only used when targetTitles is provided (contacts/search). */
  requirePhone?: boolean;
}

export interface PulledDecisionMaker extends SanitizedIcpProspect {
  signalCompanyId: string;
  signalCompanyName: string;
  signalJobTitle: string;
  signalJobUrl: string;
  signalMatchedTerms: string[];
}

export interface PullDecisionMakersResult {
  ok: true;
  contacts: PulledDecisionMaker[];
  perCompanyCounts: Record<string, number>;
  warnings: string[];
}

type CallRes =
  | { ok: true; json: Json }
  | { ok: false; status: number; kind: ProviderErrorKind; message: string };

async function callGetLeadsApi(
  cfg: GetLeadsConfig,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<CallRes> {
  if (isDemoMode()) {
    demoChokepoint('getleadsJobs.callGetLeadsApi');
    return { ok: false, status: 503, kind: 'unavailable', message: 'Job signals are disabled in demo mode.' };
  }
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err: unknown) {
    console.warn(`${LOG} request failed:`, path, err instanceof Error ? err.message : err);
    return { ok: false, status: 503, kind: 'unavailable', message: 'Could not reach the lead data provider.' };
  }

  const text = await res.text().catch(() => '');
  let json: Json = {};
  try {
    const parsed = text ? JSON.parse(text) : {};
    json = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    json = {};
  }

  const rawMsg = typeof json.message === 'string' ? json.message : typeof json.error === 'string' ? json.error : '';
  const code = typeof json.code === 'string' ? json.code : '';
  if (!res.ok || json.ok === false) {
    const quota = code === 'credits_exhausted' || code === 'fair_use_limit';
    const kind: ProviderErrorKind = quota
      ? 'quota'
      : classifyProviderError(res.ok ? 400 : res.status, `${code} ${rawMsg}`);
    return {
      ok: false,
      status: res.ok ? 400 : res.status,
      kind,
      message: summariseProviderMessage(rawMsg) || 'The provider rejected the request.',
    };
  }

  return { ok: true, json };
}

function parseFairUse(raw: unknown): JobsFairUseSummary | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Json;
  if (!r.daily || !r.monthly) return undefined;
  return {
    dailyUsed: Number(r.daily.used ?? 0),
    dailyCap: Number(r.daily.cap ?? 0),
    dailyRemaining: Number(r.daily.remaining ?? 0),
    monthlyUsed: Number(r.monthly.used ?? 0),
    monthlyCap: Number(r.monthly.cap ?? 0),
    monthlyRemaining: Number(r.monthly.remaining ?? 0),
  };
}

/** Free usage/credits check via GET /api/v1/usage/fair-use. */
export async function fetchGetLeadsUsage(apiKey: string): Promise<GetLeadsUsageSummary | null> {
  const cfg = getLeadsConfigFromEnv(apiKey);
  const res = await callGetLeadsApi(cfg, 'GET', '/usage/fair-use');
  if (!res.ok) return null;
  const credits = typeof res.json.credits_remaining === 'number' ? res.json.credits_remaining : null;
  return {
    plan: typeof res.json.plan === 'string' ? res.json.plan : 'unknown',
    creditsRemaining: credits,
  };
}

function cleanDomain(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  return s
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/.*$/, '')
    .toLowerCase();
}

function formatSalary(row: Json): string {
  const min = typeof row.salary_min === 'number' && row.salary_min > 0 ? row.salary_min : null;
  const max = typeof row.salary_max === 'number' && row.salary_max > 0 ? row.salary_max : null;
  if (!min && !max) return '';
  const cur = typeof row.salary_currency === 'string' && row.salary_currency.trim() ? row.salary_currency.trim().toUpperCase() : 'USD';
  const intervalRaw = typeof row.salary_interval === 'string' ? row.salary_interval.trim().toLowerCase() : '';
  const suffix =
    intervalRaw === 'year' || intervalRaw === 'yearly' || intervalRaw === 'annual'
      ? '/yr'
      : intervalRaw === 'month' || intervalRaw === 'monthly'
        ? '/mo'
        : intervalRaw === 'hour' || intervalRaw === 'hourly'
          ? '/hr'
          : '';
  const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
  if (min && max && min !== max) return `${cur} ${fmt(min)} - ${fmt(max)}${suffix}`;
  return `${cur} ${fmt(min ?? max!)}${suffix}`;
}

function stripHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Extract concise context snippets around matched keywords in a job description. */
export function extractKeywordExcerpts(description: string, terms: string[], maxExcerpts = 3): string[] {
  const clean = description.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const normalizedTerms = Array.from(new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2)));
  const excerpts: string[] = [];

  for (const term of normalizedTerms) {
    if (excerpts.length >= maxExcerpts) break;
    const re = new RegExp(escapeRegExp(term), 'i');
    const match = re.exec(clean);
    if (!match) continue;
    const idx = match.index;
    const start = Math.max(0, idx - 110);
    const end = Math.min(clean.length, idx + match[0].length + 140);
    const prefix = start > 0 ? '…' : '';
    const suffix = end < clean.length ? '…' : '';
    const snippet = `${prefix}${clean.slice(start, end).trim()}${suffix}`;
    if (!excerpts.some((e) => e === snippet)) excerpts.push(snippet);
  }

  if (!excerpts.length) {
    excerpts.push(clean.length > 240 ? `${clean.slice(0, 237).trim()}…` : clean);
  }
  return excerpts;
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function normalizePosting(row: Json, matchedTerm?: string): JobSignalPosting {
  const title = typeof row.title === 'string' ? row.title.trim() : 'Untitled Role';
  const companyName = typeof row.company_name === 'string' ? row.company_name.trim() : 'Unknown Company';
  const companyDomain = cleanDomain(row.company_domain);
  const companyLinkedinSlug = typeof row.company_linkedin_slug === 'string' ? row.company_linkedin_slug.trim() : '';
  const companyLinkedinUrl = companyLinkedinSlug ? `https://www.linkedin.com/company/${companyLinkedinSlug}` : '';
  const linkedinJobUrl = typeof row.linkedin_job_url === 'string' ? row.linkedin_job_url.trim() : '';

  const jobUrlsObj = row.job_urls && typeof row.job_urls === 'object' ? (row.job_urls as Record<string, unknown>) : {};
  const applyUrlsObj = row.apply_urls && typeof row.apply_urls === 'object' ? (row.apply_urls as Record<string, unknown>) : {};
  const firstJobUrl = Object.values(jobUrlsObj).find((v): v is string => typeof v === 'string' && v.startsWith('http')) || '';
  const firstApplyUrl = Object.values(applyUrlsObj).find((v): v is string => typeof v === 'string' && v.startsWith('http')) || '';
  const primaryUrl = linkedinJobUrl || firstJobUrl || firstApplyUrl;

  const sources = Array.isArray(row.sources)
    ? row.sources.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];

  const description = typeof row.description === 'string' ? stripHtml(row.description) : '';
  const postedAt = typeof row.posted_at === 'string' ? row.posted_at.slice(0, 10) : '';
  const location =
    typeof row.location === 'string' && row.location.trim()
      ? row.location.trim()
      : [row.geo_locality, row.geo_admin_district, row.geo_country_iso].filter((x) => typeof x === 'string' && x.trim()).join(', ');

  const keySeed = primaryUrl || `${companyDomain || companyName}|${title}|${location}`.toLowerCase();
  const id = `job_${createHash('sha256').update(keySeed).digest('hex').slice(0, 12)}`;
  const matchedTerms = matchedTerm ? [matchedTerm] : [];

  return {
    id,
    title,
    companyName,
    companyDomain,
    companyLinkedinSlug,
    companyLinkedinUrl,
    jobFunction: typeof row.job_function === 'string' ? row.job_function.trim() : '',
    employmentType: typeof row.employment_type === 'string' ? row.employment_type.trim() : '',
    workplaceType: typeof row.workplace_type === 'string' ? row.workplace_type.trim() : '',
    location,
    countryIso: typeof row.geo_country_iso === 'string' ? row.geo_country_iso.trim().toUpperCase() : '',
    postedAt,
    salaryLabel: formatSalary(row),
    sources,
    linkedinJobUrl,
    primaryUrl,
    description,
    matchedTerms,
    excerpts: extractKeywordExcerpts(description, matchedTerms),
  };
}

function groupPostingsByCompany(postings: JobSignalPosting[]): JobSignalCompanyGroup[] {
  const map = new Map<string, JobSignalCompanyGroup>();

  for (const p of postings) {
    const companyKey = (p.companyDomain || p.companyLinkedinSlug || p.companyName).toLowerCase().trim();
    if (!companyKey) continue;

    let group = map.get(companyKey);
    if (!group) {
      const id = `co_${createHash('sha256').update(companyKey).digest('hex').slice(0, 10)}`;
      group = {
        id,
        companyName: p.companyName,
        companyDomain: p.companyDomain,
        companyLinkedinSlug: p.companyLinkedinSlug,
        companyLinkedinUrl: p.companyLinkedinUrl,
        countries: [],
        latestPostedAt: p.postedAt,
        openRoleCount: 0,
        matchedTerms: [],
        postings: [],
      };
      map.set(companyKey, group);
    }

    if (!group.companyDomain && p.companyDomain) group.companyDomain = p.companyDomain;
    if (!group.companyLinkedinSlug && p.companyLinkedinSlug) {
      group.companyLinkedinSlug = p.companyLinkedinSlug;
      group.companyLinkedinUrl = p.companyLinkedinUrl;
    }
    if (p.countryIso && !group.countries.includes(p.countryIso)) group.countries.push(p.countryIso);
    if (p.postedAt && (!group.latestPostedAt || p.postedAt > group.latestPostedAt)) {
      group.latestPostedAt = p.postedAt;
    }
    for (const t of p.matchedTerms) {
      if (!group.matchedTerms.includes(t)) group.matchedTerms.push(t);
    }

    // Dedupe postings within the same company by id, merging matched terms
    const existing = group.postings.find((x) => x.id === p.id);
    if (existing) {
      for (const t of p.matchedTerms) {
        if (!existing.matchedTerms.includes(t)) existing.matchedTerms.push(t);
      }
      existing.excerpts = extractKeywordExcerpts(existing.description, existing.matchedTerms);
    } else {
      group.postings.push(p);
      group.openRoleCount = group.postings.length;
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.openRoleCount !== a.openRoleCount) return b.openRoleCount - a.openRoleCount;
    return (b.latestPostedAt || '').localeCompare(a.latestPostedAt || '');
  });
}

function splitCommaTerms(input?: string): string[] {
  return (input || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function tokenizeWords(phrase: string): string[] {
  return phrase
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/**
 * Step 01 & 02: Search open job postings (or enrich a company list) and group by company.
 */
export async function searchJobSignals(
  apiKey: string,
  params: JobSignalsSearchParams,
): Promise<JobSignalsSearchResult | JobSignalsErrorResult> {
  const cfg = getLeadsConfigFromEnv(apiKey);
  const warnings: string[] = [];

  // ---- Mode 3: Enrich an existing company list with hiring activity ----
  if (params.mode === 'enrich') {
    const companies = (params.companies || []).map((c) => c.trim()).filter(Boolean).slice(0, 50);
    if (!companies.length) {
      return { ok: false, status: 400, kind: 'rejected', error: 'Enter at least one company domain or LinkedIn slug.' };
    }
    const body: Json = {
      companies,
      status: 'open',
      include_postings: true,
      roles_per_company: 10,
    };
    const roleTerms = splitCommaTerms(params.roleQuery);
    if (roleTerms.length) body.title_keywords = tokenizeWords(roleTerms[0]);
    const descTerms = splitCommaTerms(params.descriptionQuery);
    if (descTerms.length) body.description_keywords = descTerms;

    const res = await callGetLeadsApi(cfg, 'POST', '/jobs/enrich', body);
    if (!res.ok) return { ok: false, status: res.status, kind: res.kind, error: res.message };

    const rawCompanies: Json[] = Array.isArray(res.json.data) ? res.json.data : [];
    const allPostings: JobSignalPosting[] = [];
    for (const c of rawCompanies) {
      const postingsList: Json[] = Array.isArray(c.postings) ? c.postings : [];
      for (const p of postingsList) {
        allPostings.push(
          normalizePosting(
            {
              ...p,
              company_name: p.company_name || c.company_name || c.input,
              company_domain: p.company_domain || c.company_domain,
              company_linkedin_slug: p.company_linkedin_slug || c.company_linkedin_slug,
            },
            descTerms[0] || roleTerms[0],
          ),
        );
      }
    }
    const grouped = groupPostingsByCompany(allPostings);
    return {
      ok: true,
      companies: grouped,
      totalMatchingPostings: allPostings.length,
      fetchedPostings: allPostings.length,
      nextOffset: 0,
      hasMore: false,
      jobsFairUse: parseFairUse(res.json.jobs_fair_use),
      warnings,
    };
  }

  // ---- Mode 1 (Role signal) & Mode 2 (Description signal) ----
  const rolePhrases = splitCommaTerms(params.roleQuery);
  const descTerms = splitCommaTerms(params.descriptionQuery);

  if (params.mode === 'role' && !rolePhrases.length) {
    return { ok: false, status: 400, kind: 'rejected', error: 'Enter a role title to search (e.g. Business Development Manager or SDR).' };
  }
  if (params.mode === 'description' && !descTerms.length) {
    return { ok: false, status: 400, kind: 'rejected', error: 'Enter at least one tool or keyword to search in job descriptions (e.g. apollo.io, zoominfo, lusha).' };
  }

  const countries = (params.countries || []).map((c) => c.trim().toUpperCase()).filter(Boolean);
  const countryList = countries.length ? countries : ['']; // '' = global
  const linkedinOnly = params.linkedinOnly !== false;
  const postedSince = params.postedWithinDays && params.postedWithinDays > 0 ? daysAgoIso(params.postedWithinDays) : undefined;
  const workplace = params.workplaceType && params.workplaceType !== 'any' ? params.workplaceType : undefined;

  // Build individual query payloads (OR across comma-separated triggers & selected countries)
  const triggers: Array<{ label: string; extra: Json }> = [];
  if (params.mode === 'role') {
    for (const phrase of rolePhrases.slice(0, 4)) {
      const extra: Json = { title_keywords: tokenizeWords(phrase) };
      if (descTerms.length) extra.description_keywords = descTerms;
      triggers.push({ label: phrase, extra });
    }
  } else {
    for (const term of descTerms.slice(0, 5)) {
      const extra: Json = { description_keywords: [term] };
      if (rolePhrases.length) extra.title_keywords = tokenizeWords(rolePhrases[0]);
      triggers.push({ label: term, extra });
    }
  }

  const totalCalls = triggers.length * countryList.length;
  const offset = Math.max(0, Math.floor(Number(params.offset) || 0));
  // Fetch enough postings per query so multi-city postings from one employer don't crowd out other companies.
  const defaultPerCall = totalCalls <= 2 ? 100 : totalCalls <= 5 ? 60 : 40;
  const perCallLimit = Math.min(100, Math.max(25, Number(params.limit) || defaultPerCall));

  const tasks: Array<{ label: string; body: Json }> = [];
  for (const trig of triggers) {
    for (const country of countryList) {
      const body: Json = {
        ...trig.extra,
        status: 'open',
        limit: perCallLimit,
        offset,
        ...(country ? { country } : {}),
        ...(linkedinOnly ? { sources: ['linkedin'] } : {}),
        ...(workplace ? { workplace_type: workplace } : {}),
        ...(postedSince ? { posted_since: postedSince } : {}),
      };
      tasks.push({ label: trig.label, body });
    }
  }

  const results = await Promise.all(
    tasks.map(async (t) => ({
      label: t.label,
      res: await callGetLeadsApi(cfg, 'POST', '/jobs/search', t.body),
    })),
  );

  const allPostings: JobSignalPosting[] = [];
  let totalMatching = 0;
  let anyFullPage = false;
  let lastFairUse: JobsFairUseSummary | undefined;
  let firstErr: CallRes | null = null;

  for (const item of results) {
    if (!item.res.ok) {
      if (!firstErr) firstErr = item.res;
      warnings.push(`Query "${item.label}" returned an error: ${item.res.message}`);
      continue;
    }
    const json = item.res.json;
    if (typeof json.total_results === 'number') totalMatching += json.total_results;
    const fu = parseFairUse(json.jobs_fair_use);
    if (fu) lastFairUse = fu;
    const rows: Json[] = Array.isArray(json.data) ? json.data : [];
    if (rows.length >= perCallLimit) anyFullPage = true;
    for (const row of rows) {
      allPostings.push(normalizePosting(row, item.label));
    }
  }

  if (!allPostings.length && firstErr && !firstErr.ok) {
    return { ok: false, status: firstErr.status, kind: firstErr.kind, error: firstErr.message };
  }

  const companies = groupPostingsByCompany(allPostings);
  return {
    ok: true,
    companies,
    totalMatchingPostings: totalMatching,
    fetchedPostings: allPostings.length,
    nextOffset: offset + perCallLimit,
    hasMore: anyFullPage,
    jobsFairUse: lastFairUse,
    warnings,
  };
}

/**
 * Step 03: Pull decision-makers for qualified hiring companies.
 * Charges 1 GetLeads contact credit per contact returned.
 */
export async function pullDecisionMakersForCompanies(
  apiKey: string,
  params: PullDecisionMakersParams,
): Promise<PullDecisionMakersResult | JobSignalsErrorResult> {
  const cfg = getLeadsConfigFromEnv(apiKey);
  const companies = (params.companies || []).slice(0, 20);
  if (!companies.length) {
    return { ok: false, status: 400, kind: 'rejected', error: 'Select at least one company to pull decision-makers.' };
  }

  const limitPerCompany = Math.min(Math.max(Math.floor(Number(params.limitPerCompany) || 2), 1), 25);
  const maxTotal =
    typeof params.maxTotalContacts === 'number' && Number.isFinite(params.maxTotalContacts) && params.maxTotalContacts > 0
      ? Math.min(Math.floor(params.maxTotalContacts), 500)
      : null;
  const customTitles = splitCommaTerms(params.targetTitles);
  const contacts: PulledDecisionMaker[] = [];
  const perCompanyCounts: Record<string, number> = {};
  const warnings: string[] = [];
  const seenKeys = new Set<string>();

  for (const co of companies) {
    if (maxTotal !== null && contacts.length >= maxTotal) break;
    const remainingBudget = maxTotal !== null ? maxTotal - contacts.length : limitPerCompany;
    const reqLimit = Math.min(limitPerCompany, remainingBudget);
    if (reqLimit <= 0) break;

    const domain = cleanDomain(co.companyDomain);
    const linkedinUrl = (co.companyLinkedinUrl || '').trim();
    const companyName = (co.companyName || '').trim();

    let rows: Json[] = [];
    let callErr: string | null = null;

    if (customTitles.length > 0 && domain) {
      // Targeted title search via /contacts/search when we have the company domain
      const searchRes = await callGetLeadsApi(cfg, 'POST', '/contacts/search', {
        filters: {
          domains: [domain],
          job_titles: customTitles,
          email_status: ['VALID'],
          ...(params.requirePhone ? { require_phone: true } : {}),
        },
        columns: GETLEADS_COLUMNS,
        limit: reqLimit,
        offset: 0,
      });
      if (searchRes.ok) {
        rows = Array.isArray(searchRes.json.contacts)
          ? searchRes.json.contacts
          : Array.isArray(searchRes.json.data)
            ? searchRes.json.data
            : [];
      } else {
        if (searchRes.kind === 'quota') {
          return { ok: false, status: searchRes.status, kind: 'quota', error: searchRes.message };
        }
        callErr = searchRes.message;
      }
    }

    // Default (or fallback if custom title search returned 0): GetLeads decision-makers lookup
    if (!rows.length) {
      const runDmLookup = async (matchMode: 'exact' | 'contains') => {
        const payload: Json = {
          limit: reqLimit,
          require_email: true,
          email_status: ['VALID'],
        };
        if (domain) payload.domain = domain;
        else if (linkedinUrl) payload.linkedin_company_url = linkedinUrl;
        else if (companyName) {
          payload.company_name = companyName;
          payload.company_name_match = matchMode;
        } else {
          return { skipped: true as const };
        }
        const dmRes = await callGetLeadsApi(cfg, 'POST', '/contacts/lookup/decision-makers', payload);
        if (!dmRes.ok) return { skipped: false as const, err: dmRes };
        const list = Array.isArray(dmRes.json.contacts)
          ? dmRes.json.contacts
          : Array.isArray(dmRes.json.data)
            ? dmRes.json.data
            : Array.isArray(dmRes.json.decision_makers)
              ? dmRes.json.decision_makers
              : [];
        return { skipped: false as const, list };
      };

      const first = await runDmLookup('exact');
      if (first.skipped) {
        warnings.push(`Skipped "${companyName || co.companyId}" (no domain, LinkedIn URL, or company name).`);
        continue;
      }
      if ('err' in first && first.err) {
        if (first.err.kind === 'quota') {
          return { ok: false, status: first.err.status, kind: 'quota', error: first.err.message };
        }
        callErr = first.err.message;
      } else if ('list' in first && first.list && first.list.length > 0) {
        rows = first.list;
      } else if (!domain && !linkedinUrl && companyName.length >= 4) {
        // LinkedIn job posts sometimes omit company_domain and use a shortened/acronym company name.
        const second = await runDmLookup('contains');
        if (!second.skipped && 'list' in second && second.list && second.list.length > 0) {
          rows = second.list;
        }
      }
    }

    let addedForCo = 0;
    for (const row of rows) {
      if (maxTotal !== null && contacts.length >= maxTotal) break;
      if (!row || typeof row !== 'object') continue;
      const parsed = parseGetLeadsContact(row);
      const dedupeKey = (parsed.email || parsed.linkedinUrl || `${parsed.name}|${co.companyName}`).toLowerCase();
      if (!parsed.name || seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      contacts.push({
        ...parsed,
        company: parsed.company || co.companyName,
        companyDomain: parsed.companyDomain || domain,
        companyLinkedinUrl: parsed.companyLinkedinUrl || linkedinUrl || undefined,
        signalCompanyId: co.companyId,
        signalCompanyName: co.companyName,
        signalJobTitle: co.jobTitle || '',
        signalJobUrl: co.linkedinJobUrl || '',
        signalMatchedTerms: co.matchedTerms || [],
      });
      addedForCo += 1;
    }

    perCompanyCounts[co.companyId] = addedForCo;
    if (addedForCo === 0 && callErr) {
      warnings.push(`${co.companyName}: ${callErr}`);
    }
  }

  return { ok: true, contacts, perCompanyCounts, warnings };
}

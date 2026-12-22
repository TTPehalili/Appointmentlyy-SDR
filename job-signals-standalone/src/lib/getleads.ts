import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const REQUEST_TIMEOUT_MS = 35_000;

export type JobSignalMode = 'role' | 'description';

export interface JobSignalPosting {
  id: string;
  title: string;
  companyName: string;
  companyDomain: string;
  companyLinkedinSlug: string;
  companyLinkedinUrl: string;
  linkedinIndustry: string;
  workplaceType: string;
  location: string;
  countryIso: string;
  postedAt: string;
  salaryLabel: string;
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
  linkedinIndustry: string;
  countries: string[];
  latestPostedAt: string;
  openRoleCount: number;
  matchedTerms: string[];
  postings: JobSignalPosting[];
}

export interface PulledDecisionMaker {
  companyName: string;
  companyDomain: string;
  linkedinIndustry: string;
  jobTitle: string;
  jobUrl: string;
  matchedTerms: string[];
  jobExcerpt: string;
  contactName: string;
  contactTitle: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  dedupeKey: string;
}

function getBaseUrl(): string {
  return (process.env.GETLEADS_BASE_URL || 'https://app.getleads.io/api/v1').replace(/\/$/, '');
}

function getApiKey(): string {
  return (process.env.GETLEADS_API_KEY || '').trim();
}

async function callGetLeads(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ ok: true; json: Json } | { ok: false; status: number; error: string }> {
  const apiKey = getApiKey();
  if (!apiKey) return { ok: false, status: 503, error: 'GETLEADS_API_KEY is not configured.' };

  let res: Response;
  try {
    res = await fetch(`${getBaseUrl()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    return { ok: false, status: 503, error: err instanceof Error ? err.message : 'Network error' };
  }

  const text = await res.text().catch(() => '');
  let json: Json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }

  if (!res.ok || json.ok === false) {
    const msg = typeof json.message === 'string' ? json.message : typeof json.error === 'string' ? json.error : `Provider error (${res.status})`;
    return { ok: false, status: res.ok ? 400 : res.status, error: msg };
  }
  return { ok: true, json };
}

function cleanDomain(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  return s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '').toLowerCase();
}

function stripHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractExcerpts(description: string, terms: string[]): string[] {
  const clean = description.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const excerpts: string[] = [];
  for (const term of Array.from(new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2)))) {
    if (excerpts.length >= 2) break;
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const match = re.exec(clean);
    if (!match) continue;
    const start = Math.max(0, match.index - 90);
    const end = Math.min(clean.length, match.index + match[0].length + 130);
    excerpts.push(`${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`);
  }
  if (!excerpts.length) {
    excerpts.push(clean.length > 220 ? `${clean.slice(0, 217).trim()}…` : clean);
  }
  return excerpts;
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Resolve LinkedIn industry labels for a batch of domains using Supabase company_industry_cache
 * first, then fetching only uncached domains from GetLeads POST /companies/search.
 */
export async function resolveCompanyIndustries(
  admin: SupabaseClient,
  domains: string[],
): Promise<Map<string, string>> {
  const unique = Array.from(new Set(domains.map(cleanDomain).filter(Boolean)));
  const map = new Map<string, string>();
  if (!unique.length) return map;

  const { data: cached } = await admin
    .from('js_company_industry_cache')
    .select('company_domain, linkedin_industry')
    .in('company_domain', unique);

  for (const row of cached || []) {
    if (row.company_domain) map.set(row.company_domain, row.linkedin_industry || '');
  }

  const missing = unique.filter((d) => !map.has(d));
  if (!missing.length) return map;

  // Batch lookup uncached domains (50 at a time)
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    const res = await callGetLeads('POST', '/companies/search', {
      domains: chunk,
      limit: chunk.length,
      columns: ['domain', 'name', 'main_industry', 'company_industry'],
    });
    if (!res.ok) continue;

    const rows: Json[] = Array.isArray(res.json.data) ? res.json.data : [];
    const upserts: Array<{ company_domain: string; linkedin_industry: string; raw_industry: string; company_name: string }> = [];
    for (const r of rows) {
      const dom = cleanDomain(r.domain || r.website);
      if (!dom) continue;
      const main = typeof r.main_industry === 'string' ? r.main_industry.trim() : '';
      const raw = typeof r.company_industry === 'string' ? r.company_industry.trim() : '';
      const label = main || raw;
      map.set(dom, label);
      upserts.push({
        company_domain: dom,
        linkedin_industry: label,
        raw_industry: raw,
        company_name: typeof r.name === 'string' ? r.name.trim() : '',
      });
    }
    if (upserts.length) {
      await admin.from('js_company_industry_cache').upsert(upserts, { onConflict: 'company_domain' });
    }
  }

  return map;
}

export async function searchJobSignals(
  admin: SupabaseClient,
  params: {
    mode: JobSignalMode;
    roleQuery?: string;
    descriptionQuery?: string;
    industries?: string[];
    countries?: string[];
    workplaceType?: 'any' | 'remote' | 'hybrid' | 'onsite';
    linkedinOnly?: boolean;
    postedWithinDays?: number;
    limit?: number;
  },
): Promise<{ ok: true; companies: JobSignalCompanyGroup[]; totalMatching: number } | { ok: false; status: number; error: string }> {
  const rolePhrases = (params.roleQuery || '').split(',').map((s) => s.trim()).filter(Boolean);
  const descTerms = (params.descriptionQuery || '').split(',').map((s) => s.trim()).filter(Boolean);

  if (params.mode === 'role' && !rolePhrases.length) {
    return { ok: false, status: 400, error: 'Enter at least one job role (e.g., Executive Assistant, Bookkeeper).' };
  }
  if (params.mode === 'description' && !descTerms.length) {
    return { ok: false, status: 400, error: 'Enter at least one tool or keyword (e.g., GoHighLevel, Klaviyo, QuickBooks).' };
  }

  const countries = (params.countries || []).map((c) => c.trim().toUpperCase()).filter(Boolean);
  const countryList = countries.length ? countries.slice(0, 3) : [''];
  const postedSince = params.postedWithinDays && params.postedWithinDays > 0 ? daysAgoIso(params.postedWithinDays) : undefined;
  const workplace = params.workplaceType && params.workplaceType !== 'any' ? params.workplaceType : undefined;
  const limit = Math.min(100, Math.max(25, params.limit || 60));

  const triggers: Array<{ label: string; extra: Json }> = [];
  if (params.mode === 'role') {
    for (const phrase of rolePhrases.slice(0, 3)) {
      const extra: Json = { title_keywords: phrase.split(/\s+/).filter(Boolean) };
      if (descTerms.length) extra.description_keywords = descTerms;
      triggers.push({ label: phrase, extra });
    }
  } else {
    for (const term of descTerms.slice(0, 4)) {
      const extra: Json = { description_keywords: [term] };
      if (rolePhrases.length) extra.title_keywords = rolePhrases[0].split(/\s+/).filter(Boolean);
      triggers.push({ label: term, extra });
    }
  }

  const calls: Array<Promise<{ label: string; res: Awaited<ReturnType<typeof callGetLeads>> }>> = [];
  for (const t of triggers) {
    for (const country of countryList) {
      const body: Json = {
        ...t.extra,
        status: 'open',
        limit,
        ...(country ? { country } : {}),
        ...(params.linkedinOnly !== false ? { sources: ['linkedin'] } : {}),
        ...(workplace ? { workplace_type: workplace } : {}),
        ...(postedSince ? { posted_since: postedSince } : {}),
      };
      calls.push(callGetLeads('POST', '/jobs/search', body).then((res) => ({ label: t.label, res })));
    }
  }

  const results = await Promise.all(calls);
  const postings: JobSignalPosting[] = [];
  let totalMatching = 0;

  for (const item of results) {
    if (!item.res.ok) continue;
    if (typeof item.res.json.total_results === 'number') totalMatching += item.res.json.total_results;
    const rows: Json[] = Array.isArray(item.res.json.data) ? item.res.json.data : [];
    for (const row of rows) {
      const title = typeof row.title === 'string' ? row.title.trim() : 'Untitled Role';
      const companyName = typeof row.company_name === 'string' ? row.company_name.trim() : 'Unknown Company';
      const companyDomain = cleanDomain(row.company_domain);
      const companyLinkedinSlug = typeof row.company_linkedin_slug === 'string' ? row.company_linkedin_slug.trim() : '';
      const linkedinJobUrl = typeof row.linkedin_job_url === 'string' ? row.linkedin_job_url.trim() : '';
      const primaryUrl = linkedinJobUrl || '';
      const location =
        typeof row.location === 'string' && row.location.trim()
          ? row.location.trim()
          : [row.geo_locality, row.geo_country_iso].filter((x) => typeof x === 'string' && x.trim()).join(', ');
      const description = typeof row.description === 'string' ? stripHtml(row.description) : '';
      const keySeed = primaryUrl || `${companyDomain || companyName}|${title}|${location}`.toLowerCase();
      const id = `job_${createHash('sha256').update(keySeed).digest('hex').slice(0, 12)}`;
      const matchedTerms = [item.label];

      postings.push({
        id,
        title,
        companyName,
        companyDomain,
        companyLinkedinSlug,
        companyLinkedinUrl: companyLinkedinSlug ? `https://www.linkedin.com/company/${companyLinkedinSlug}` : '',
        linkedinIndustry: '',
        workplaceType: typeof row.workplace_type === 'string' ? row.workplace_type : '',
        location,
        countryIso: typeof row.geo_country_iso === 'string' ? row.geo_country_iso.toUpperCase() : '',
        postedAt: typeof row.posted_at === 'string' ? row.posted_at.slice(0, 10) : '',
        salaryLabel:
          typeof row.salary_min === 'number' && row.salary_min > 0
            ? `${(row.salary_currency || 'USD').toUpperCase()} ${Math.round(row.salary_min).toLocaleString('en-US')}${
                typeof row.salary_max === 'number' && row.salary_max > row.salary_min
                  ? `–${Math.round(row.salary_max).toLocaleString('en-US')}`
                  : ''
              }`
            : '',
        linkedinJobUrl,
        primaryUrl,
        description,
        matchedTerms,
        excerpts: extractExcerpts(description, matchedTerms),
      });
    }
  }

  // Resolve & attach LinkedIn industries from shared cache + GetLeads
  const industryMap = await resolveCompanyIndustries(
    admin,
    postings.map((p) => p.companyDomain).filter(Boolean),
  );
  for (const p of postings) {
    if (p.companyDomain && industryMap.has(p.companyDomain)) {
      p.linkedinIndustry = industryMap.get(p.companyDomain) || '';
    }
  }

  // Group by company
  const groupMap = new Map<string, JobSignalCompanyGroup>();
  for (const p of postings) {
    const key = (p.companyDomain || p.companyLinkedinSlug || p.companyName).toLowerCase().trim();
    if (!key) continue;
    let g = groupMap.get(key);
    if (!g) {
      g = {
        id: `co_${createHash('sha256').update(key).digest('hex').slice(0, 10)}`,
        companyName: p.companyName,
        companyDomain: p.companyDomain,
        companyLinkedinSlug: p.companyLinkedinSlug,
        companyLinkedinUrl: p.companyLinkedinUrl,
        linkedinIndustry: p.linkedinIndustry,
        countries: [],
        latestPostedAt: p.postedAt,
        openRoleCount: 0,
        matchedTerms: [],
        postings: [],
      };
      groupMap.set(key, g);
    }
    if (!g.linkedinIndustry && p.linkedinIndustry) g.linkedinIndustry = p.linkedinIndustry;
    if (p.countryIso && !g.countries.includes(p.countryIso)) g.countries.push(p.countryIso);
    if (p.postedAt > g.latestPostedAt) g.latestPostedAt = p.postedAt;
    for (const t of p.matchedTerms) {
      if (!g.matchedTerms.includes(t)) g.matchedTerms.push(t);
    }
    if (!g.postings.some((x) => x.id === p.id)) {
      g.postings.push(p);
      g.openRoleCount = g.postings.length;
    }
  }

  let companies = Array.from(groupMap.values()).sort((a, b) =>
    b.openRoleCount !== a.openRoleCount ? b.openRoleCount - a.openRoleCount : b.latestPostedAt.localeCompare(a.latestPostedAt),
  );

  // Filter by selected LinkedIn industries when provided
  const selectedIndustries = (params.industries || []).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (selectedIndustries.length) {
    companies = companies.filter((c) => selectedIndustries.includes(c.linkedinIndustry.toLowerCase()));
  }

  return { ok: true, companies, totalMatching };
}

export async function pullDecisionMakers(params: {
  companies: Array<{
    companyName: string;
    companyDomain: string;
    linkedinIndustry?: string;
    jobTitle?: string;
    jobUrl?: string;
    matchedTerms?: string[];
    jobExcerpt?: string;
  }>;
  limitPerCompany: number;
  maxTotalContacts: number;
}): Promise<{ ok: true; contacts: PulledDecisionMaker[] } | { ok: false; status: number; error: string }> {
  const pulled: PulledDecisionMaker[] = [];
  const cap = Math.max(1, params.maxTotalContacts);
  const perCo = Math.max(1, Math.min(5, params.limitPerCompany));

  for (const co of params.companies) {
    if (pulled.length >= cap) break;
    const domain = cleanDomain(co.companyDomain);
    if (!domain) continue;

    const res = await callGetLeads('POST', '/contacts/lookup/decision-makers', {
      company_domain: domain,
      limit: Math.min(perCo, cap - pulled.length),
    });
    if (!res.ok) continue;

    const rows: Json[] = Array.isArray(res.json.data) ? res.json.data : [];
    for (const r of rows) {
      if (pulled.length >= cap) break;
      const email = typeof r.email === 'string' ? r.email.trim() : typeof r.work_email === 'string' ? r.work_email.trim() : '';
      const linkedinUrl = typeof r.linkedin_url === 'string' ? r.linkedin_url.trim() : '';
      const contactName =
        typeof r.full_name === 'string' && r.full_name.trim()
          ? r.full_name.trim()
          : [r.first_name, r.last_name].filter((x) => typeof x === 'string' && x.trim()).join(' ').trim();
      if (!email && !linkedinUrl) continue;

      const dedupeKey = `${domain}|${(email || linkedinUrl || contactName).toLowerCase()}`;
      pulled.push({
        companyName: co.companyName,
        companyDomain: domain,
        linkedinIndustry: co.linkedinIndustry || (typeof r.main_industry === 'string' ? r.main_industry : ''),
        jobTitle: co.jobTitle || '',
        jobUrl: co.jobUrl || '',
        matchedTerms: co.matchedTerms || [],
        jobExcerpt: co.jobExcerpt || '',
        contactName,
        contactTitle: typeof r.title === 'string' ? r.title.trim() : typeof r.job_title === 'string' ? r.job_title.trim() : '',
        email,
        phone: typeof r.phone === 'string' ? r.phone.trim() : typeof r.mobile_phone === 'string' ? r.mobile_phone.trim() : '',
        linkedinUrl,
        dedupeKey,
      });
    }
  }

  return { ok: true, contacts: pulled };
}

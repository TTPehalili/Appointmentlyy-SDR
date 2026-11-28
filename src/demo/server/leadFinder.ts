/**
 * Demo Lead Finder (server-only): searches, free counts, pulls and "Build filters with AI" all answered from the
 * fictional dataset in src/demo/content/lead-finder.json. Example prompts map to their saved searches; anything else
 * is a keyword match on industry, country and title (src/demo/match.ts). No data provider is ever called.
 */
import { demoLeadFinder } from '@/demo/content';
import type { LfContact, LfCompany, LfFilters, LfSearch } from '@/demo/contentSchema';
import { COUNTRY, SENIORITY, canonical, filtersFromPrompt, matchSavedSearch, searchLeadFinder, type LfHit } from '@/demo/match';
import type { AiParsedFilters, IcpFilters, IcpPullProgressEvent, IcpSearchRequestPayload, SanitizedIcpProspect } from '@/lib/leadData/types';

const COUNTRY_NAME: Record<string, string> = { AU: 'Australia', UK: 'United Kingdom', US: 'United States' };
const UI_SENIORITY: Record<string, string[]> = { 'c-level': ['C-Suite', 'Owner'], vp: ['VP'], director: ['Director'], manager: ['Manager'] };
const BANDS: [number, number, string][] = [
  [1, 10, '1-10'],
  [11, 50, '11-50'],
  [51, 200, '51-200'],
  [201, 500, '201-500'],
  [501, 1000, '501-1,000'],
];

/** "11-200 employees" from a min/max, using the UI's band edges. */
export function headcountLabel(min?: number, max?: number): string {
  if (min === undefined && max === undefined) return '';
  const lo = BANDS.find(([a, b]) => (min ?? 1) >= a && (min ?? 1) <= b)?.[0] ?? (min ?? 1);
  if (max === undefined || max > 1000) return `${lo.toLocaleString('en-US')}+ employees`;
  const hi = BANDS.find(([a, b]) => max >= a && max <= b)?.[1] ?? max;
  return `${lo}-${hi.toLocaleString('en-US')} employees`;
}

const splitList = (v?: string) => (v || '').split(/[,;]+/).map((s) => s.trim()).filter(Boolean);

/** The UI's filter form -> dataset filters. */
export function fromIcpFilters(f: IcpFilters = {}): LfFilters {
  const out: LfFilters = {};
  const countries = splitList(f.country).map((c) => canonical(COUNTRY, c).toUpperCase()).filter((c) => COUNTRY[c]);
  if (countries.length) out.countries = [...new Set(countries)];
  const industries = splitList(f.industry);
  if (industries.length) out.industries = industries;
  const seniority = (f.seniority ?? []).map((s) => canonical(SENIORITY, s)).filter((s) => SENIORITY[s]);
  if (seniority.length) out.seniority = [...new Set(seniority)];
  const titles = splitList(f.titles).flatMap((t) => t.toLowerCase().split(/\s+/)).filter((w) => w.length > 3 && !['head', 'director', 'manager', 'chief', 'officer', 'vice', 'president'].includes(w));
  if (titles.length) out.titles = [...new Set(titles)];
  const hc = (f.headcountRange || '').replace(/,/g, '').match(/(\d+)\s*(?:-\s*(\d+)|\+)/);
  if (hc) {
    out.employeesMin = Number(hc[1]);
    if (hc[2]) out.employeesMax = Number(hc[2]);
  }
  return out;
}

/** Dataset filters -> the UI's "Build filters with AI" result. */
export function toAiParsed(f: LfFilters, prompt: string, saved: LfSearch | null): AiParsedFilters {
  const seniority = [...new Set((f.seniority ?? []).flatMap((s) => UI_SENIORITY[s] ?? []))];
  return {
    titles: '',
    excludeTitles: '',
    seniority,
    department: '',
    industry: (f.industries ?? []).join(', '),
    excludeIndustries: '',
    headcountRange: headcountLabel(f.employeesMin, f.employeesMax),
    country: (f.countries ?? []).map((c) => COUNTRY_NAME[c] ?? c).join(', '),
    state: '',
    city: '',
    technologies: '',
    revenue: [],
    fundingStages: [],
    newInRoleMonths: 0,
    personKeywords: '',
    companyKeywords: '',
    requireDirectDial: false,
    isHiring: false,
    requirePhone: false,
    requireVerifiedEmail: false,
    suggestedFolderName: (saved?.prompt ?? prompt).slice(0, 60),
    interpretation: saved ? `Demo sample: this matches the example search "${saved.prompt}".` : 'Demo sample: filters picked from the industry, country and role words in your request.',
    notes: [],
    committee: [],
    source: 'keyword',
  };
}

export function demoAiParse(prompt: string): AiParsedFilters {
  const content = demoLeadFinder();
  const saved = matchSavedSearch(prompt, content);
  return toAiParsed(saved ? saved.filters : filtersFromPrompt(prompt, content), prompt, saved);
}

function department(title: string): string {
  const t = title.toLowerCase();
  if (/sales|revenue/.test(t)) return 'Sales';
  if (/operation|delivery|service|practice/.test(t)) return 'Operations';
  if (/finance|cfo/.test(t)) return 'Finance';
  return 'C-Suite';
}

function bandOf(n: number): string {
  return `${BANDS.find(([a, b]) => n >= a && n <= b)?.[2] ?? '1,000+'} employees`;
}

/** One dataset person as a Lead Finder row. Free previews hide email and phone (as the real provider does). */
export function toProspect(contact: LfContact, company: LfCompany, revealed: boolean): SanitizedIcpProspect {
  return {
    id: `APLY-DEMO-${contact.id}`,
    name: contact.fullName,
    company: company.name,
    title: contact.title,
    seniority: (UI_SENIORITY[contact.seniority] ?? ['Manager'])[0],
    department: department(contact.title),
    email: revealed ? contact.email : '',
    emailVerified: revealed && contact.emailVerified,
    phone: revealed ? contact.directPhone : '',
    hasDirectPhone: Boolean(contact.directPhone),
    headcount: bandOf(company.employees),
    industry: company.industry,
    location: [company.city, COUNTRY_NAME[company.country] ?? company.country].filter(Boolean).join(', '),
    website: `https://${company.domain}`,
    companyDomain: company.domain,
    linkedinUrl: contact.linkedinUrl,
    technologies: [],
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The demo answer to POST /api/intelligence/icp, in the route's own result shape. */
export async function demoIcpRequest(
  body: IcpSearchRequestPayload,
  onProgress?: (event: IcpPullProgressEvent) => void,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const content = demoLeadFinder();
  const mode = body?.mode ?? 'size';
  const companies = new Map(content.companies.map((c) => [c.id, c]));
  if (mode === 'enrich_url') {
    const url = (body.linkedinUrlToEnrich || '').trim().toLowerCase().replace(/\/$/, '');
    const contact = content.contacts.find((c) => c.linkedinUrl.toLowerCase().replace(/\/$/, '') === url);
    const company = contact ? companies.get(contact.companyId) : undefined;
    if (!contact || !company) return { status: 400, body: { error: 'Demo: that profile is not in the sample data. Try a sample profile URL from a contact card (https://linkedin.example/in/...).' } };
    return { status: 200, body: { success: true, engine: 'Appointmentlyy Data Cloud (demo sample)', mode, prospect: toProspect(contact, company, true), demo: true } };
  }
  const result = searchLeadFinder(fromIcpFilters(body.filters), content);
  const isPull = mode === 'pull';
  const requested = Math.max(1, Math.floor(Number(body.pullCount)) || 25);
  const hits: LfHit[] = isPull ? result.hits.slice(0, requested) : result.hits.slice(0, 10);
  const prospects: SanitizedIcpProspect[] = [];
  if (isPull) {
    onProgress?.({ type: 'stage', stage: 'searching' });
    await sleep(300);
    onProgress?.({ type: 'found', count: hits.length, totalMatching: result.hits.length, planned: hits.length, complete: true, batch: 1 });
  }
  let withEmail = 0;
  let withPhone = 0;
  const gap = Math.min(250, Math.round(2400 / Math.max(1, hits.length)));
  for (const h of hits) {
    const p = toProspect(h.contact, h.company, isPull);
    prospects.push(p);
    if (isPull && onProgress) {
      if (p.email) withEmail++;
      if (p.phone) withPhone++;
      await sleep(gap);
      onProgress({ type: 'enriched', done: prospects.length, total: hits.length, withEmail, withPhone, lastLead: { company: p.company, title: p.title, hasEmail: Boolean(p.email), hasPhone: Boolean(p.phone) } });
    }
  }
  const tally = (key: (p: SanitizedIcpProspect) => string) => {
    const counts: Record<string, number> = {};
    for (const p of result.hits.map((h) => toProspect(h.contact, h.company, false))) counts[key(p)] = (counts[key(p)] ?? 0) + 1;
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([label, count]) => ({ label, count, pct: Math.round((count / Math.max(1, result.hits.length)) * 100) }));
  };
  return {
    status: 200,
    body: {
      success: true,
      engine: 'Appointmentlyy Data Cloud (demo sample)',
      mode,
      totalMatching: result.hits.length,
      returnedCount: prospects.length,
      nextCursor: null,
      prospects,
      breakdowns: { byIndustry: tally((p) => p.industry), byHeadcount: tally((p) => p.headcount) },
      demo: true,
      ...(result.relaxed.length ? { demoRelaxed: result.relaxed } : {}),
      ...(isPull ? { requestedCount: requested, batches: 1 } : {}),
    },
  };
}

/** A short scripted "Brainstorm with AI": industry, then region, then a proposal from the dataset. */
export function demoBrainstorm(goal: string, turns: { topic?: string; answer?: string }[], finish: boolean) {
  const content = demoLeadFinder();
  const industries = [...new Set(content.companies.map((c) => c.industry))];
  const answered = turns.filter((t) => t.answer);
  if (!finish && answered.length === 0) {
    return { type: 'question', topic: 'industry', text: 'Which niche or industry brings you the most business?', chips: [...industries.slice(0, 4), 'Other'], multiSelect: true, committeeOptions: [] };
  }
  if (!finish && answered.length === 1) {
    return { type: 'question', topic: 'region', text: 'Which countries do you sell into?', chips: ['Australia', 'United Kingdom', 'United States'], multiSelect: true, committeeOptions: [] };
  }
  const text = [goal, ...answered.map((t) => t.answer)].join(' ');
  const saved = matchSavedSearch(goal, content);
  const f = saved ? saved.filters : filtersFromPrompt(text, content);
  const filters = toAiParsed(f, goal, saved);
  const count = searchLeadFinder(f, content).hits.length;
  return {
    type: 'proposal',
    summary: `${filters.industry || 'Growing B2B businesses'}${filters.country ? ` in ${filters.country}` : ''}, owners and operations leaders. About ${count} people in the sample data match.`,
    why: 'Demo sample: owners and operations leaders feel the admin load most and decide quickly.',
    signals: 'Hiring for admin or support roles',
    talkTrack: 'Lead with the hours their senior people lose to admin each week.',
    committee: [],
    filters,
    unmapped: [],
  };
}

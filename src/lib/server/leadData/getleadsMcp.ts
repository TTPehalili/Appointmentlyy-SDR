/**
 * GetLeads MCP Server Client (server-only).
 *
 * Connects to https://app.getleads.io/api/mcp using JSON-RPC 2.0 over Streamable HTTP
 * (initialize -> Mcp-Session-Id -> tools/call) to execute GetLeads MCP tools directly:
 *  - Local Businesses (US Google Maps 20.5M): count_places, search_places, list_place_categories
 *  - Funding Signals: list_funding_signals, create_funding_signal, lookup_decision_makers
 *  - Social Engagement Scraping: scrape_post_engagers, create_profile_engagement_signal,
 *    create_keyword_engagement_signal, list_engagement_posts, list_signal_leads, get_engagement_usage
 */
import { isDemoMode } from '@/lib/demoDeployment';
import { demoChokepoint } from '@/lib/server/demoGuard';

export const GETLEADS_MCP_URL = 'https://app.getleads.io/api/mcp';
const MCP_TIMEOUT_MS = 55_000;
const LOG = '[GetLeadsMCP]';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

export interface McpToolCallResult<T = Json> {
  ok: true;
  data: T;
  rawText?: string;
}

export interface McpToolCallError {
  ok: false;
  status: number;
  error: string;
  code?: string;
}

export type McpResult<T = Json> = McpToolCallResult<T> | McpToolCallError;

function parseMcpResponseBody(raw: string): Json | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed) as Json;
    } catch {
      return null;
    }
  }
  // Streamable HTTP SSE format: pick the last JSON-RPC data line
  let last: Json | null = null;
  for (const line of trimmed.split(/\r?\n/)) {
    if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        last = JSON.parse(payload) as Json;
      } catch {
        // ignore non-JSON SSE chunks
      }
    }
  }
  return last;
}

async function mcpRpc(
  apiKey: string,
  method: string,
  params: Json,
  id: number,
  sessionId?: string | null,
): Promise<{ status: number; sessionId: string | null; json: Json | null; raw: string }> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (sessionId) {
    headers['Mcp-Session-Id'] = sessionId;
  }

  const res = await fetch(GETLEADS_MCP_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    cache: 'no-store',
    signal: AbortSignal.timeout(MCP_TIMEOUT_MS),
  });

  const raw = await res.text().catch(() => '');
  const sid = res.headers.get('Mcp-Session-Id') || sessionId || null;
  const json = parseMcpResponseBody(raw);
  return { status: res.status, sessionId: sid, json, raw };
}

/**
 * Execute a single GetLeads MCP tool call with a fresh MCP session.
 */
export async function callGetLeadsMcpTool<T = Json>(
  apiKey: string,
  toolName: string,
  args: Json = {},
): Promise<McpResult<T>> {
  if (isDemoMode()) {
    demoChokepoint(`getleadsMcp.${toolName}`);
    return { ok: false, status: 503, error: 'Live MCP tools are disabled in demo mode.' };
  }

  try {
    const init = await mcpRpc(
      apiKey,
      'initialize',
      {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'appointmentlyy-lead-finder', version: '1.0' },
      },
      1,
    );

    if (init.status < 200 || init.status >= 300) {
      const msg =
        (init.json?.error?.message as string) ||
        (init.json?.message as string) ||
        `GetLeads MCP initialize failed (HTTP ${init.status}).`;
      console.warn(`${LOG} initialize failed:`, init.status, msg.slice(0, 200));
      return { ok: false, status: init.status, error: msg };
    }

    // Strip undefined keys so GetLeads strict schema validation never rejects them
    const cleanArgs: Json = {};
    for (const [k, v] of Object.entries(args)) {
      if (v !== undefined && v !== null && v !== '') {
        cleanArgs[k] = v;
      }
    }

    const callRes = await mcpRpc(
      apiKey,
      'tools/call',
      { name: toolName, arguments: cleanArgs },
      2,
      init.sessionId,
    );

    if (callRes.status < 200 || callRes.status >= 300) {
      const msg =
        (callRes.json?.error?.message as string) ||
        (callRes.json?.message as string) ||
        `GetLeads MCP tool ${toolName} failed (HTTP ${callRes.status}).`;
      return { ok: false, status: callRes.status, error: msg };
    }

    if (callRes.json?.error) {
      const errObj = callRes.json.error as Json;
      return {
        ok: false,
        status: typeof errObj.code === 'number' && errObj.code >= 400 ? errObj.code : 400,
        error: String(errObj.message || `MCP error calling ${toolName}`),
      };
    }

    const result = callRes.json?.result as Json | undefined;
    const isError = Boolean(result?.isError);
    const contentArr = Array.isArray(result?.content) ? (result.content as Json[]) : [];
    const textParts = contentArr
      .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text as string);
    const combinedText = textParts.join('\n').trim();

    let parsed: Json = {};
    if (result?.structuredContent && typeof result.structuredContent === 'object') {
      parsed = result.structuredContent as Json;
    } else if (combinedText.startsWith('{') || combinedText.startsWith('[')) {
      try {
        const p = JSON.parse(combinedText);
        parsed = Array.isArray(p) ? { items: p } : (p as Json);
      } catch {
        parsed = { text: combinedText };
      }
    } else if (combinedText) {
      parsed = { text: combinedText };
    }

    if (isError || parsed.ok === false || parsed.error) {
      const errMsg =
        (typeof parsed.message === 'string' && parsed.message) ||
        (typeof parsed.error === 'string' && parsed.error) ||
        (typeof parsed.error?.message === 'string' && parsed.error.message) ||
        combinedText ||
        `Tool ${toolName} returned an error.`;
      const code = typeof parsed.code === 'string' ? parsed.code : undefined;
      const status =
        code === 'credits_exhausted' || code === 'trial_lead_limit'
          ? 402
          : code === 'fair_use_limit'
            ? 429
            : 400;
      return { ok: false, status, error: errMsg, code };
    }

    return { ok: true, data: parsed as T, rawText: combinedText };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unexpected MCP network error.';
    console.warn(`${LOG} ${toolName} threw:`, msg);
    return { ok: false, status: 503, error: msg };
  }
}

/* ============================================================================
 * 1. LOCAL BUSINESSES (US Google Maps — 20.5M listings)
 * ========================================================================== */

export interface LocalBusinessSearchParams {
  categories?: string[];
  categoryContains?: string[];
  states?: string[];
  cities?: string[];
  zips?: string[];
  businessName?: string;
  ratingMin?: number;
  reviewCountMin?: number;
  hasEmail?: boolean;
  hasPhone?: boolean;
  hasWebsite?: boolean;
  hasLinkedin?: boolean;
  limit?: number;
  offset?: number;
}

export interface LocalBusinessRecord {
  id: string;
  businessName: string;
  category: string;
  rating: number | null;
  reviewCount: number | null;
  streetAddress: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  website: string;
  primaryEmail: string;
  linkedin: string;
  facebook: string;
  instagram: string;
}

function buildPlacesArgs(p: LocalBusinessSearchParams, includePaging: boolean): Json {
  const args: Json = { context: 'Appointmentlyy Lead Finder — Local Businesses' };
  if (p.categories?.length) args.categories = p.categories;
  if (p.categoryContains?.length) args.category_contains = p.categoryContains;
  if (p.states?.length) args.states = p.states;
  if (p.cities?.length) args.cities = p.cities;
  if (p.zips?.length) args.zips = p.zips;
  if (p.businessName?.trim()) args.business_name = p.businessName.trim();
  if (typeof p.ratingMin === 'number' && p.ratingMin > 0) args.rating_min = p.ratingMin;
  if (typeof p.reviewCountMin === 'number' && p.reviewCountMin > 0) args.review_count_min = p.reviewCountMin;
  if (p.hasEmail) args.has_email = true;
  if (p.hasPhone) args.has_phone = true;
  if (p.hasWebsite) args.has_website = true;
  if (p.hasLinkedin) args.has_linkedin = true;
  if (includePaging) {
    args.limit = Math.max(1, Math.min(100, p.limit ?? 25));
    if (typeof p.offset === 'number' && p.offset > 0) args.offset = p.offset;
  }
  return args;
}

/**
 * Google-Maps-style synonym clusters: when a user types a plain-English search like
 * "staffing", "outsourcing", "hvac", or "dental", expand it to the actual Google Maps
 * category needles so they see the full US market instead of 1 narrow taxonomy label.
 */
const LOCAL_CATEGORY_SYNONYMS: Array<{ triggers: string[]; needles: string[] }> = [
  {
    triggers: ['staffing', 'recruiting', 'recruitment', 'recruiter', 'temp agency', 'employment'],
    needles: ['Staffing agency', 'Employment', 'Recruiter', 'Temp agency', 'Executive search'],
  },
  {
    triggers: ['call center', 'bpo', 'outsourcing', 'contact center', 'telemarketing'],
    needles: ['Call center', 'Telemarketing', 'BPO', 'Business to business service', 'Answering service'],
  },
  {
    triggers: ['hvac', 'air conditioning', 'heating', 'ac repair'],
    needles: ['HVAC', 'Air conditioning', 'Heating contractor'],
  },
  {
    triggers: ['roofing', 'roofer', 'roof'],
    needles: ['Roofing'],
  },
  {
    triggers: ['dental', 'dentist', 'orthodontist'],
    needles: ['Dentist', 'Dental', 'Orthodontist'],
  },
  {
    triggers: ['insurance'],
    needles: ['Insurance'],
  },
  {
    triggers: ['real estate', 'realtor', 'property management', 'brokerage'],
    needles: ['Real estate', 'Property management', 'Mortgage'],
  },
  {
    triggers: ['law', 'lawyer', 'attorney', 'legal'],
    needles: ['Law firm', 'Attorney', 'Lawyer', 'Legal services'],
  },
  {
    triggers: ['solar', 'renewable'],
    needles: ['Solar energy'],
  },
  {
    triggers: ['logistics', 'freight', 'trucking', 'shipping', 'warehouse'],
    needles: ['Logistics', 'Freight', 'Trucking', 'Warehouse'],
  },
];

/**
 * Expand user-entered plain-English terms into valid Google Maps `category_contains` needles,
 * validating unknown terms against `list_place_categories` so GetLeads never rejects with
 * "category_contains matched no categories". Unmatched terms fall back to `business_name`.
 */
async function resolveSmartPlaceParams(
  apiKey: string,
  p: LocalBusinessSearchParams,
): Promise<{ resolved: LocalBusinessSearchParams; matchedCategories: string[]; fallbackToName: boolean }> {
  const rawTerms = p.categoryContains?.map((s) => s.trim()).filter(Boolean) || [];
  if (!rawTerms.length) {
    return { resolved: p, matchedCategories: [], fallbackToName: false };
  }

  const expandedSet = new Set<string>();
  const customTerms: string[] = [];

  for (const term of rawTerms) {
    const low = term.toLowerCase();
    let matchedCluster = false;
    for (const cluster of LOCAL_CATEGORY_SYNONYMS) {
      if (cluster.triggers.some((t) => low.includes(t) || t.includes(low))) {
        cluster.needles.forEach((n) => expandedSet.add(n));
        matchedCluster = true;
      }
    }
    if (!matchedCluster) {
      customTerms.push(term);
    }
  }

  // Validate custom terms against Google Maps categories (free, 0 credits)
  const validNeedles: string[] = [];
  const unmatchedTerms: string[] = [];

  // Validate synonym needles in bulk? Most are known valid, but let's verify any custom term
  for (const term of customTerms) {
    const lookup = await listLocalPlaceCategories(apiKey, term);
    const cats =
      lookup.ok && Array.isArray(lookup.data?.categories) ? (lookup.data.categories as string[]) : [];
    if (cats.length > 0) {
      validNeedles.push(term);
    } else {
      unmatchedTerms.push(term);
    }
  }

  // Also verify each synonym needle exists in GetLeads' Google Maps taxonomy if needed
  const candidateNeedles = [...Array.from(expandedSet), ...validNeedles];
  const verifiedNeedles: string[] = [];
  if (candidateNeedles.length > 0) {
    const checks = await Promise.all(
      candidateNeedles.map(async (needle) => {
        const res = await listLocalPlaceCategories(apiKey, needle);
        const cats = res.ok && Array.isArray(res.data?.categories) ? (res.data.categories as string[]) : [];
        return cats.length > 0 ? needle : null;
      }),
    );
    for (const c of checks) {
      if (c) verifiedNeedles.push(c);
    }
  }

  if (verifiedNeedles.length > 0) {
    return {
      resolved: { ...p, categoryContains: verifiedNeedles },
      matchedCategories: verifiedNeedles,
      fallbackToName: false,
    };
  }

  // Nothing matched a Google Maps category: fall back cleanly to business_name search!
  return {
    resolved: {
      ...p,
      categoryContains: undefined,
      businessName: p.businessName?.trim() || unmatchedTerms.join(' ') || rawTerms.join(' '),
    },
    matchedCategories: [],
    fallbackToName: true,
  };
}

export async function countLocalBusinesses(apiKey: string, params: LocalBusinessSearchParams) {
  const { resolved, matchedCategories, fallbackToName } = await resolveSmartPlaceParams(apiKey, params);
  const res = await callGetLeadsMcpTool<{
    total_matching?: number;
    count?: number;
    exportable_rows?: number;
    matchedCategories?: string[];
    fallbackToName?: boolean;
  }>(apiKey, 'count_places', buildPlacesArgs(resolved, false));
  if (!res.ok) return res;
  return {
    ok: true as const,
    data: { ...res.data, matchedCategories, fallbackToName },
    rawText: res.rawText,
  };
}

export async function searchLocalBusinesses(
  apiKey: string,
  params: LocalBusinessSearchParams,
): Promise<
  McpResult<{
    places: LocalBusinessRecord[];
    totalMatching: number | null;
    matchedCategories: string[];
    fallbackToName: boolean;
    raw: Json;
  }>
> {
  const { resolved, matchedCategories, fallbackToName } = await resolveSmartPlaceParams(apiKey, params);
  const res = await callGetLeadsMcpTool<Json>(apiKey, 'search_places', buildPlacesArgs(resolved, true));
  if (!res.ok) return res;
  const rows: Json[] = Array.isArray(res.data.businesses)
    ? res.data.businesses
    : Array.isArray(res.data.places)
      ? res.data.places
      : Array.isArray(res.data.results)
        ? res.data.results
        : Array.isArray(res.data.items)
          ? res.data.items
          : Array.isArray(res.data.data)
            ? res.data.data
            : [];

  const places: LocalBusinessRecord[] = rows.map((r, i) => ({
    id: String(r.id || r.place_id || `place-${i}-${r.business_name || r.name || ''}`),
    businessName: String(r.business_name || r.name || 'Unnamed Business'),
    category: String(r.category || r.primary_category || ''),
    rating: typeof r.rating === 'number' ? r.rating : r.rating ? Number(r.rating) : null,
    reviewCount:
      typeof r.review_count === 'number'
        ? r.review_count
        : typeof r.reviews === 'number'
          ? r.reviews
          : null,
    streetAddress: String(r.street_address || r.address || ''),
    city: String(r.city || ''),
    state: String(r.state || ''),
    zip: String(r.zip || r.postal_code || ''),
    phone: String(r.phone || r.phone_number || ''),
    website: String(r.website || r.domain || ''),
    primaryEmail: String(r.primary_email || r.email || ''),
    linkedin: String(r.linkedin || r.linkedin_url || ''),
    facebook: String(r.facebook || ''),
    instagram: String(r.instagram || ''),
  }));

  const totalMatching =
    typeof res.data.total_available === 'number'
      ? res.data.total_available
      : typeof res.data.total_matching === 'number'
        ? res.data.total_matching
        : typeof res.data.total === 'number'
          ? res.data.total
          : null;

  return { ok: true, data: { places, totalMatching, matchedCategories, fallbackToName, raw: res.data } };
}

export async function listLocalPlaceCategories(apiKey: string, query?: string) {
  return callGetLeadsMcpTool<Json>(apiKey, 'list_place_categories', {
    context: 'Appointmentlyy Lead Finder — Place Categories',
    q: query?.trim() || undefined,
    page: 1,
  });
}

/* ============================================================================
 * 2. FUNDING SIGNALS
 * ========================================================================== */

export interface FundingSignalsListParams {
  region?: string;
  since?: string; // YYYY-MM-DD
  limit?: number;
  cursor?: string;
}

export interface FundingSignalRound {
  id: string;
  companyName: string;
  domain: string;
  companyLinkedinUrl: string;
  roundType: string;
  amountUsd: number | null;
  announcedAt: string;
  country: string;
  hqCity?: string;
  region: string;
  industry: string;
  employeeCountRange?: string;
  revenueRange?: string;
  contactCount?: number | null;
  investors: string[];
  summary: string;
  sourceUrl: string;
}

export interface IcpFundedCompaniesParams {
  industries?: string[];
  headquartersCountries?: string[];
  roundTypes?: string[];
  announcedFrom?: string; // YYYY-MM-DD
  announcedTo?: string; // YYYY-MM-DD
  amountMinUsd?: number;
  amountMaxUsd?: number;
  employeesMin?: number;
  employeesMax?: number;
  companyDescription?: string;
  investor?: string;
  limit?: number;
  offset?: number;
}

function buildFundedCompaniesArgs(p: IcpFundedCompaniesParams, includePaging: boolean): Json {
  const args: Json = { context: 'Appointmentlyy Lead Finder — ICP Funded Companies' };
  if (p.industries?.length) args.industries = p.industries;
  if (p.headquartersCountries?.length) args.headquarters_countries = p.headquartersCountries;
  if (p.roundTypes?.length) args.funding_round_types = p.roundTypes;
  if (p.announcedFrom?.trim()) args.funding_announced_from = p.announcedFrom.trim();
  if (p.announcedTo?.trim()) args.funding_announced_to = p.announcedTo.trim();
  if (typeof p.amountMinUsd === 'number' && p.amountMinUsd > 0) args.funding_amount_min = p.amountMinUsd;
  if (typeof p.amountMaxUsd === 'number' && p.amountMaxUsd > 0) args.funding_amount_max = p.amountMaxUsd;
  if (typeof p.employeesMin === 'number' && p.employeesMin > 0) args.company_size_min = p.employeesMin;
  if (typeof p.employeesMax === 'number' && p.employeesMax > 0) args.company_size_max = p.employeesMax;
  if (p.companyDescription?.trim()) args.company_description = p.companyDescription.trim();
  if (p.investor?.trim()) args.funding_investor = p.investor.trim();
  if (includePaging) {
    args.limit = Math.max(1, Math.min(100, p.limit ?? 25));
    if (typeof p.offset === 'number' && p.offset > 0) args.offset = p.offset;
  }
  return args;
}

export async function countIcpFundedCompanies(apiKey: string, params: IcpFundedCompaniesParams) {
  return callGetLeadsMcpTool<{ total_matching?: number; count?: number; creditsRemaining?: number }>(
    apiKey,
    'count_companies',
    buildFundedCompaniesArgs(params, false),
  );
}

export async function searchIcpFundedCompanies(
  apiKey: string,
  params: IcpFundedCompaniesParams,
): Promise<
  McpResult<{
    rounds: FundingSignalRound[];
    totalAvailable: number | null;
    nextOffset: number | null;
    hasMore: boolean;
    raw: Json;
  }>
> {
  const res = await callGetLeadsMcpTool<Json>(
    apiKey,
    'search_companies',
    buildFundedCompaniesArgs(params, true),
  );
  if (!res.ok) return res;

  const rows: Json[] = Array.isArray(res.data.companies)
    ? res.data.companies
    : Array.isArray(res.data.items)
      ? res.data.items
      : [];

  const rounds: FundingSignalRound[] = rows.map((r, i) => {
    const mf: Json = r.matched_funding && typeof r.matched_funding === 'object' ? (r.matched_funding as Json) : {};
    const invRaw = mf.investors ?? [];
    const investors = Array.isArray(invRaw)
      ? invRaw
          .map((x) => (typeof x === 'string' ? x : typeof x?.name === 'string' ? x.name : ''))
          .filter(Boolean)
      : [];
    const rawAmt = mf.amount_usd ?? mf.total_funding_usd;
    const amt = typeof rawAmt === 'number' ? rawAmt : rawAmt ? Number(rawAmt) : null;
    return {
      id: String(
        r.company_domain || r._company_li_slug || `icp-fund-${i}-${r.company_name || ''}`,
      ),
      companyName: String(r.company_name || mf.funding_company_name || r.company_domain || 'Unknown Company'),
      domain: String(r.company_domain || r.company_website || ''),
      companyLinkedinUrl: String(r.company_linkedin_url || ''),
      roundType: String(mf.round_type || 'Funded'),
      amountUsd: amt !== null && Number.isFinite(amt) ? amt : null,
      announcedAt: String(mf.announced_date || ''),
      country: String(r.company_hq_country || ''),
      hqCity: String(r.company_hq_city || ''),
      region: '',
      industry: String(r.company_industry || r.main_industry || ''),
      employeeCountRange: String(r.employee_count_range || ''),
      revenueRange: String(r.revenue_range || ''),
      contactCount: typeof r.contact_count === 'number' ? r.contact_count : null,
      investors,
      summary: String(r.company_description || ''),
      sourceUrl: String(mf.source_url || ''),
    };
  });

  const totalAvailable = typeof res.data.total_available === 'number' ? res.data.total_available : null;
  const hasMore = Boolean(res.data.has_more);
  const nextOffset = typeof res.data.next_offset === 'number' ? res.data.next_offset : null;
  return { ok: true, data: { rounds, totalAvailable, nextOffset, hasMore, raw: res.data } };
}

export async function listFundingSignals(
  apiKey: string,
  params: FundingSignalsListParams,
): Promise<McpResult<{ rounds: FundingSignalRound[]; nextCursor: string | null; raw: Json }>> {
  const res = await callGetLeadsMcpTool<Json>(apiKey, 'list_funding_signals', {
    context: 'Appointmentlyy Lead Finder — Funding Signals',
    type: 'funding',
    region: params.region || 'US',
    since: params.since || undefined,
    limit: Math.max(1, Math.min(200, params.limit ?? 25)),
    cursor: params.cursor || undefined,
  });
  if (!res.ok) return res;

  const rows: Json[] = Array.isArray(res.data.rounds)
    ? res.data.rounds
    : Array.isArray(res.data.signals)
      ? res.data.signals
      : Array.isArray(res.data.items)
        ? res.data.items
        : Array.isArray(res.data.data)
          ? res.data.data
          : [];

  const rounds: FundingSignalRound[] = rows.map((r, i) => {
    const companyObj: Json = r.company && typeof r.company === 'object' ? (r.company as Json) : {};
    const invRaw = r.investors ?? r.lead_investors ?? [];
    const investors = Array.isArray(invRaw)
      ? invRaw
          .map((x) => (typeof x === 'string' ? x : typeof x?.name === 'string' ? x.name : ''))
          .filter(Boolean)
      : typeof invRaw === 'string'
        ? invRaw.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
    const rawAmt = r.amountUsd ?? r.amount_usd ?? r.amount;
    const amt = typeof rawAmt === 'number' ? rawAmt : rawAmt ? Number(rawAmt) : null;
    const primaryIndustry = Array.isArray(companyObj.industries)
      ? String(
          (companyObj.industries.find((ind: Json) => ind?.primary) || companyObj.industries[0])?.name || '',
        )
      : '';
    const firstSourceUrl =
      Array.isArray(r.sources) && r.sources.length > 0 && typeof r.sources[0]?.url === 'string'
        ? r.sources[0].url
        : '';
    return {
      id: String(r.signalId || r.id || r.round_id || `fund-${i}-${r.companyName || r.company_name || ''}`),
      companyName: String(r.companyName || r.company_name || companyObj.name || r.domain || 'Unknown Company'),
      domain: String(r.domain || r.companyDomain || r.company_domain || companyObj.domain || ''),
      companyLinkedinUrl: String(
        r.linkedinCompanyUrl ||
          r.linkedin_company_url ||
          r.company_linkedin_url ||
          companyObj.linkedinUrl ||
          companyObj.linkedin_url ||
          '',
      ),
      roundType: String(r.roundType || r.round_type || r.funding_type || r.stage || 'Funding'),
      amountUsd: amt !== null && Number.isFinite(amt) ? amt : null,
      announcedAt: String(
        r.announcedDate || r.announced_date || r.announced_at || r.date || r.createdAt || r.created_at || '',
      ),
      country: String(
        r.country || r.company_country || companyObj.countryName || companyObj.countryIso || '',
      ),
      region: String(r.region || ''),
      industry: String(r.industry || r.company_industry || primaryIndustry || ''),
      investors,
      summary: String(r.summary || r.description || r.headline || companyObj.description || ''),
      sourceUrl: String(r.sourceUrl || r.source_url || r.article_url || r.url || firstSourceUrl || ''),
    };
  });

  const nextCursor =
    typeof res.data.nextCursor === 'string'
      ? res.data.nextCursor
      : typeof res.data.next_cursor === 'string'
        ? res.data.next_cursor
        : null;
  return { ok: true, data: { rounds, nextCursor, raw: res.data } };
}

export async function createFundingSignalMonitor(
  apiKey: string,
  params: {
    countries?: string[];
    regions?: string[];
    industries?: string[];
    roundTypes?: string[];
    minAmountUsd?: number;
    maxAmountUsd?: number;
    labels?: string[];
  },
) {
  return callGetLeadsMcpTool<Json>(apiKey, 'create_funding_signal', {
    context: 'Appointmentlyy Lead Finder — Create Funding Monitor',
    countries: params.countries?.length ? params.countries : undefined,
    regions: params.regions?.length ? params.regions : undefined,
    industries: params.industries?.length ? params.industries : undefined,
    round_types: params.roundTypes?.length ? params.roundTypes : undefined,
    min_amount_usd: params.minAmountUsd || undefined,
    max_amount_usd: params.maxAmountUsd || undefined,
    labels: params.labels?.length ? params.labels : ['appointmentlyy'],
  });
}

/* ============================================================================
 * 3. SOCIAL ENGAGEMENT SCRAPING (LinkedIn Posts, Profiles & Keywords)
 * ========================================================================== */

export interface SocialEngagementLead {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  title: string;
  companyName: string;
  companyDomain: string;
  email: string;
  phone: string;
  linkedinUrl: string;
  engagementType: string;
  commentText: string;
  postUrl: string;
}

function normalizeEngagementLeads(raw: Json): SocialEngagementLead[] {
  const rows: Json[] = Array.isArray(raw.leads)
    ? raw.leads
    : Array.isArray(raw.items)
      ? raw.items
      : Array.isArray(raw.engagers)
        ? raw.engagers
        : Array.isArray(raw.data)
          ? raw.data
          : [];

  return rows.map((r, i) => {
    const c: Json = (r.contact && typeof r.contact === 'object' ? r.contact : r) as Json;
    const first = String(c.first_name || r.first_name || '').trim();
    const last = String(c.last_name || r.last_name || '').trim();
    const full =
      String(c.full_name || r.full_name || r.name || `${first} ${last}`.trim() || 'LinkedIn Engager').trim();
    return {
      id: String(r.id || r.lead_id || c.id || `eng-${i}-${full}`),
      fullName: full,
      firstName: first || full.split(' ')[0] || '',
      lastName: last || full.split(' ').slice(1).join(' ') || '',
      title: String(c.job_title || c.title || r.headline || r.title || ''),
      companyName: String(c.company_name || r.company_name || ''),
      companyDomain: String(c.company_domain || c.domain || r.company_domain || ''),
      email: String(c.work_email || c.email || r.email || ''),
      phone: String(c.direct_phone || c.mobile_phone || c.phone || r.phone || ''),
      linkedinUrl: String(c.linkedin_url || r.linkedin_url || r.profile_url || ''),
      engagementType: String(r.engagement_type || r.reaction_type || r.action || 'Engaged'),
      commentText: String(r.comment_text || r.comment || ''),
      postUrl: String(r.post_url || raw.post_url || ''),
    };
  });
}

export async function getSocialEngagementUsage(apiKey: string) {
  return callGetLeadsMcpTool<Json>(apiKey, 'get_engagement_usage', {
    context: 'Appointmentlyy Lead Finder — Engagement Usage',
  });
}

export async function scrapeLinkedinPostEngagers(
  apiKey: string,
  postUrl: string,
): Promise<McpResult<{ status: string; leads: SocialEngagementLead[]; raw: Json }>> {
  const res = await callGetLeadsMcpTool<Json>(apiKey, 'scrape_post_engagers', {
    context: 'Appointmentlyy Lead Finder — Scrape Post Engagers',
    post_url: postUrl.trim(),
  });
  if (!res.ok) return res;
  const leads = normalizeEngagementLeads(res.data);
  const status = String(res.data.status || (leads.length > 0 ? 'completed' : 'processing'));
  return { ok: true, data: { status, leads, raw: res.data } };
}

export async function createProfileEngagementSignal(
  apiKey: string,
  params: { linkedinProfileUrl: string; backfill?: boolean; label?: string },
) {
  return callGetLeadsMcpTool<Json>(apiKey, 'create_profile_engagement_signal', {
    context: 'Appointmentlyy Lead Finder — Profile Engagement Signal',
    linkedin_profile_url: params.linkedinProfileUrl.trim(),
    backfill: Boolean(params.backfill),
    labels: params.label?.trim() ? [params.label.trim()] : ['appointmentlyy'],
  });
}

export async function createKeywordEngagementSignal(
  apiKey: string,
  params: { keyword: string; relevanceCheck?: string; autoScrape?: boolean; label?: string },
) {
  return callGetLeadsMcpTool<Json>(apiKey, 'create_keyword_engagement_signal', {
    context: 'Appointmentlyy Lead Finder — Keyword Engagement Signal',
    keyword: params.keyword.trim(),
    relevance_check: params.relevanceCheck?.trim() || undefined,
    auto_scrape: params.autoScrape !== false,
    labels: params.label?.trim() ? [params.label.trim()] : ['appointmentlyy'],
  });
}

export async function listSocialSignalLeads(
  apiKey: string,
  params: { type?: 'profile_engagement' | 'keyword_engagement' | 'funding' | 'job_post'; limit?: number },
): Promise<McpResult<{ leads: SocialEngagementLead[]; raw: Json }>> {
  const res = await callGetLeadsMcpTool<Json>(apiKey, 'list_signal_leads', {
    context: 'Appointmentlyy Lead Finder — List Signal Leads',
    type: params.type || undefined,
    limit: Math.max(1, Math.min(200, params.limit ?? 50)),
  });
  if (!res.ok) return res;
  return { ok: true, data: { leads: normalizeEngagementLeads(res.data), raw: res.data } };
}

export async function listActiveSignals(apiKey: string, type?: string) {
  return callGetLeadsMcpTool<Json>(apiKey, 'list_signals', {
    context: 'Appointmentlyy Lead Finder — List Active Signals',
    type: type || undefined,
  });
}

/* ============================================================================
 * 4. SHARED DECISION-MAKER LOOKUP (for Funding / Local / Jobs)
 * ========================================================================== */

export async function lookupDecisionMakersMcp(
  apiKey: string,
  params: { domain?: string; companyName?: string; linkedinCompanyUrl?: string; limit?: number },
): Promise<McpResult<{ contacts: SocialEngagementLead[]; raw: Json }>> {
  const args: Json = {
    context: 'Appointmentlyy Lead Finder — Decision Makers',
    limit: Math.max(1, Math.min(25, params.limit ?? 5)),
    require_email: true,
  };
  if (params.domain?.trim()) {
    args.domain = params.domain.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0];
  } else if (params.linkedinCompanyUrl?.trim()) {
    args.linkedin_company_url = params.linkedinCompanyUrl.trim();
  } else if (params.companyName?.trim()) {
    args.company_name = params.companyName.trim();
  } else {
    return { ok: false, status: 400, error: 'Provide a domain, LinkedIn URL, or company name.' };
  }

  const res = await callGetLeadsMcpTool<Json>(apiKey, 'lookup_decision_makers', args);
  if (!res.ok) return res;
  const rows: Json[] = Array.isArray(res.data.contacts)
    ? res.data.contacts
    : Array.isArray(res.data.decision_makers)
      ? res.data.decision_makers
      : Array.isArray(res.data.items)
        ? res.data.items
        : [];
  const contacts = normalizeEngagementLeads({ leads: rows });
  return { ok: true, data: { contacts, raw: res.data } };
}

'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  FolderPlus,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageSquareHeart,
  Phone,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import { createIcpFolderWithLeads, type ContactRecord } from '@/lib/leadStore';
import type {
  FundingSignalRound,
  LocalBusinessRecord,
  SocialEngagementLead,
} from '@/lib/server/leadData/getleadsMcp';
import type { JobSignalCompanyGroup, JobSignalMode } from '@/lib/server/leadData/getleadsJobs';

export type LeadFinderMcpMode = 'icp' | 'local' | 'jobs' | 'funding' | 'social';

interface McpSignalWorkspaceProps {
  mode: Exclude<LeadFinderMcpMode, 'icp'>;
  tenantCode: string;
  tenantName: string;
  createdBy: string;
  selectedReps: string[];
  onFolderSaved: (folderName: string, count: number) => void;
  onCreditsChanged?: () => void;
}

function formatUsd(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return 'Undisclosed';
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${Math.round(amount / 1_000)}K`;
  return `$${amount.toLocaleString('en-US')}`;
}

function defaultSinceDate(daysAgo = 30): string {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function parseCsvList(input: string): string[] {
  return input
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const US_REGIONS = ['US', 'NORAM', 'EMEA', 'APAC', 'LATAM', 'EU', 'GLOBAL'] as const;
const FUNDING_ROUND_CHIPS = ['Pre-Seed', 'Seed', 'Series A', 'Series B', 'Series C', 'Growth'] as const;
const FUNDING_INDUSTRY_PRESETS = [
  'Software Development',
  'Financial Services',
  'Hospitals and Health Care',
  'Real Estate',
  'Insurance',
  'IT Services and IT Consulting',
  'Retail',
  'Transportation, Logistics, Supply Chain and Storage',
] as const;
const LOCAL_CATEGORY_PRESETS = [
  'Call center',
  'Staffing',
  'Outsourcing',
  'HVAC',
  'Roofing',
  'Dental',
  'Insurance',
  'Real estate',
  'Law firm',
  'Logistics',
] as const;
const JOB_COUNTRIES = [
  { code: 'US', label: 'US' },
  { code: 'CA', label: 'Canada' },
  { code: 'GB', label: 'UK' },
  { code: 'AU', label: 'Australia' },
  { code: 'PH', label: 'Philippines' },
] as const;

export default function McpSignalWorkspace({
  mode,
  tenantCode,
  tenantName,
  createdBy,
  selectedReps,
  onFolderSaved,
  onCreditsChanged,
}: McpSignalWorkspaceProps) {
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [folderNameInput, setFolderNameInput] = useState('');

  // Shared decision-maker drawer/map (company key -> pulled contacts)
  const [dmLoadingKey, setDmLoadingKey] = useState<string | null>(null);
  const [dmByCompany, setDmByCompany] = useState<Record<string, SocialEngagementLead[]>>({});

  /* ---------------------- 1. LOCAL BUSINESSES STATE ---------------------- */
  const [localCategory, setLocalCategory] = useState('Call center, Staffing');
  const [localStates, setLocalStates] = useState('TX, FL, AZ, VA');
  const [localCities, setLocalCities] = useState('');
  const [localZips, setLocalZips] = useState('');
  const [localBizName, setLocalBizName] = useState('');
  const [localMinRating, setLocalMinRating] = useState('');
  const [localMinReviews, setLocalMinReviews] = useState('');
  const [localHasEmail, setLocalHasEmail] = useState(false);
  const [localHasPhone, setLocalHasPhone] = useState(true);
  const [localHasWebsite, setLocalHasWebsite] = useState(true);
  const [localHasLinkedin, setLocalHasLinkedin] = useState(false);
  const [localLimit, setLocalLimit] = useState(25);
  const [localCountLoading, setLocalCountLoading] = useState(false);
  const [localCountResult, setLocalCountResult] = useState<number | null>(null);
  const [localMatchedCats, setLocalMatchedCats] = useState<string[]>([]);
  const [localPullLoading, setLocalPullLoading] = useState(false);
  const [localPlaces, setLocalPlaces] = useState<LocalBusinessRecord[]>([]);
  const [localCatLookupLoading, setLocalCatLookupLoading] = useState(false);
  const [localCatSuggestions, setLocalCatSuggestions] = useState<string[]>([]);

  /* ---------------------- 2. JOB SIGNALS STATE ---------------------- */
  const [jobMode, setJobMode] = useState<JobSignalMode>('role');
  const [jobRoleQuery, setJobRoleQuery] = useState('Business Development Manager, SDR');
  const [jobDescQuery, setJobDescQuery] = useState('apollo.io, zoominfo, lusha');
  const [jobCountries, setJobCountries] = useState<string[]>(['US', 'CA']);
  const [jobWorkplace, setJobWorkplace] = useState<'any' | 'remote' | 'hybrid' | 'onsite'>('any');
  const [jobDays, setJobDays] = useState(30);
  const [jobLoading, setJobLoading] = useState(false);
  const [jobCompanies, setJobCompanies] = useState<JobSignalCompanyGroup[]>([]);
  const [jobTotalPostings, setJobTotalPostings] = useState<number | null>(null);

  /* ---------------------- 3. FUNDING SIGNALS STATE ---------------------- */
  const [fundingSubMode, setFundingSubMode] = useState<'icp' | 'feed'>('icp');
  const [fundingIndustries, setFundingIndustries] = useState<string>('Software Development');
  const [fundingCountries, setFundingCountries] = useState<string>('United States');
  const [fundingRoundTypes, setFundingRoundTypes] = useState<string[]>(['Seed', 'Series A']);
  const [fundingAmountMin, setFundingAmountMin] = useState<string>('1000000');
  const [fundingAmountMax, setFundingAmountMax] = useState<string>('');
  const [fundingEmpMin, setFundingEmpMin] = useState<string>('11');
  const [fundingEmpMax, setFundingEmpMax] = useState<string>('500');
  const [fundingKeywords, setFundingKeywords] = useState<string>('');
  const [fundingInvestor, setFundingInvestor] = useState<string>('');
  const [fundingIcpCount, setFundingIcpCount] = useState<number | null>(null);
  const [fundingCountLoading, setFundingCountLoading] = useState(false);
  const [fundingNextOffset, setFundingNextOffset] = useState<number | null>(null);
  const [fundingHasMore, setFundingHasMore] = useState(false);

  const [fundingRegion, setFundingRegion] = useState<string>('US');
  const [fundingSince, setFundingSince] = useState<string>(() => defaultSinceDate(90));
  const [fundingLimit, setFundingLimit] = useState<number>(25);
  const [fundingLoading, setFundingLoading] = useState(false);
  const [fundingRounds, setFundingRounds] = useState<FundingSignalRound[]>([]);
  const [fundingCursor, setFundingCursor] = useState<string | null>(null);
  const [fundingAlertOpen, setFundingAlertOpen] = useState(false);
  const [fundingAlertIndustries, setFundingAlertIndustries] = useState('');
  const [fundingAlertMinUsd, setFundingAlertMinUsd] = useState('2000000');
  const [fundingAlertSaving, setFundingAlertSaving] = useState(false);

  /* ---------------------- 4. SOCIAL ENGAGEMENT STATE ---------------------- */
  const [socialSubTab, setSocialSubTab] = useState<'post' | 'monitor' | 'leads'>('post');
  const [socialPostUrl, setSocialPostUrl] = useState('');
  const [socialProfileUrl, setSocialProfileUrl] = useState('');
  const [socialProfileBackfill, setSocialProfileBackfill] = useState(false);
  const [socialKeyword, setSocialKeyword] = useState('');
  const [socialRelevanceCheck, setSocialRelevanceCheck] = useState('');
  const [socialLoading, setSocialLoading] = useState(false);
  const [socialLeads, setSocialLeads] = useState<SocialEngagementLead[]>([]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [engagementUsage, setEngagementUsage] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    setError(null);
    setStatusBanner(null);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'social') return;
    let active = true;
    fetch('/api/intelligence/mcp-signals', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (active && d?.ok && d.engagementUsage) {
          setEngagementUsage(d.engagementUsage);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mode]);

  async function callMcpApi(payload: Record<string, unknown>) {
    const res = await fetch('/api/intelligence/mcp-signals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({ ok: false, error: 'Invalid server response.' }));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  /* ---------------------- SHARED SAVE TO FOLDER ---------------------- */
  function saveContactsToFolder(
    defaultTitle: string,
    sourceLabel: string,
    leads: Omit<ContactRecord, 'folderId' | 'folderName' | 'assignedRep'>[],
    filtersSummary: { industry?: string; location?: string; titles?: string },
  ) {
    if (!leads.length) {
      setError('No leads to save yet. Run a search or pull decision-makers first.');
      return;
    }
    const finalName = folderNameInput.trim() || defaultTitle;
    const { folder, addedContacts, skippedDuplicates } = createIcpFolderWithLeads({
      folderName: finalName,
      tenantCode,
      tenantName,
      createdBy,
      filtersSummary,
      newLeads: leads,
      selectedReps,
      keepCompaniesTogether: true,
      origin: {
        footprintTitle: `Imported via ${sourceLabel}`,
        source: sourceLabel,
      },
    });
    setFolderNameInput('');
    setStatusBanner(
      `Saved ${addedContacts.length} lead${addedContacts.length === 1 ? '' : 's'} to folder "${folder.name}"${
        skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped)` : ''
      }.`,
    );
    onFolderSaved(folder.name, addedContacts.length);
  }

  /* ---------------------- SHARED DECISION MAKERS ---------------------- */
  async function handlePullDecisionMakers(key: string, target: { domain?: string; companyName?: string; linkedinCompanyUrl?: string }) {
    setError(null);
    setDmLoadingKey(key);
    try {
      const data = await callMcpApi({
        action: 'decision_makers',
        domain: target.domain,
        companyName: target.companyName,
        linkedinCompanyUrl: target.linkedinCompanyUrl,
        limit: 5,
      });
      const contacts = (data.contacts || []) as SocialEngagementLead[];
      setDmByCompany((prev) => ({ ...prev, [key]: contacts }));
      if (!contacts.length) {
        setStatusBanner(`No verified decision-makers found for ${target.companyName || target.domain}.`);
      }
      onCreditsChanged?.();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to pull decision-makers.');
    } finally {
      setDmLoadingKey(null);
    }
  }

  /* ---------------------- 1. LOCAL BUSINESSES HANDLERS ---------------------- */
  function buildLocalParams() {
    return {
      categoryContains: parseCsvList(localCategory),
      states: parseCsvList(localStates),
      cities: parseCsvList(localCities),
      zips: parseCsvList(localZips),
      businessName: localBizName.trim() || undefined,
      ratingMin: localMinRating ? Number(localMinRating) : undefined,
      reviewCountMin: localMinReviews ? Number(localMinReviews) : undefined,
      hasEmail: localHasEmail || undefined,
      hasPhone: localHasPhone || undefined,
      hasWebsite: localHasWebsite || undefined,
      hasLinkedin: localHasLinkedin || undefined,
      limit: localLimit,
    };
  }

  async function handleLocalCategoryLookup() {
    setError(null);
    setLocalCatLookupLoading(true);
    try {
      const q = localCategory.split(',')[0]?.trim() || '';
      const data = await callMcpApi({ action: 'local_categories', query: q || undefined });
      const cats = Array.isArray(data.data?.categories) ? (data.data.categories as string[]) : [];
      setLocalCatSuggestions(cats.slice(0, 20));
      if (!cats.length) {
        setStatusBanner(
          `No official Google Maps category matches "${q}". Try a broader word (e.g. "call", "staffing", "consultant") or leave Category blank to search by Business name.`,
        );
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Category lookup failed.');
    } finally {
      setLocalCatLookupLoading(false);
    }
  }

  async function handleLocalCount() {
    setError(null);
    setStatusBanner(null);
    setLocalCountLoading(true);
    try {
      const data = await callMcpApi({ action: 'local_count', params: buildLocalParams() });
      const total = data.data?.total_matching ?? data.data?.count ?? 0;
      setLocalCountResult(Number(total));
      setLocalMatchedCats(Array.isArray(data.data?.matchedCategories) ? data.data.matchedCategories : []);
      if (data.data?.fallbackToName) {
        setStatusBanner(`Matched by business name (no exact Google Maps category for "${localCategory}").`);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Count failed.');
    } finally {
      setLocalCountLoading(false);
    }
  }

  async function handleLocalPull() {
    setError(null);
    setStatusBanner(null);
    setLocalPullLoading(true);
    try {
      const data = await callMcpApi({ action: 'local_search', params: buildLocalParams() });
      const places = (data.places || []) as LocalBusinessRecord[];
      setLocalPlaces(places);
      if (typeof data.totalMatching === 'number') setLocalCountResult(data.totalMatching);
      if (Array.isArray(data.matchedCategories)) setLocalMatchedCats(data.matchedCategories);
      if (!places.length) {
        setStatusBanner('0 businesses matched those filters. Try clearing Min rating or unchecking Has email / Has LinkedIn.');
      }
      onCreditsChanged?.();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Local business pull failed.');
    } finally {
      setLocalPullLoading(false);
    }
  }

  function handleSaveLocalPlaces() {
    const nowIso = new Date().toISOString();
    const leads: Omit<ContactRecord, 'folderId' | 'folderName' | 'assignedRep'>[] = localPlaces.map((p, i) => ({
      id: `local_${Date.now()}_${i}`,
      name: `${p.businessName} (Owner / Office)`,
      company: p.businessName,
      title: p.category || 'Local Business',
      department: 'Executive',
      email: p.primaryEmail,
      phone: p.phone,
      headcount: 'Local SMB',
      website: p.website,
      linkedinUrl: p.linkedin,
      tenantId: tenantCode,
      industry: p.category,
      location: [p.city, p.state, p.zip].filter(Boolean).join(', '),
      status: 'New Lead',
      cadenceDay: 1,
      touchNumber: 0,
      leadNotes: [
        `Local Business Signal (${p.category || 'Google Maps'})`,
        p.rating !== null ? `Rating: ${p.rating} (${p.reviewCount ?? 0} reviews)` : '',
        p.streetAddress ? `Address: ${p.streetAddress}, ${p.city} ${p.state} ${p.zip}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      footprint: [
        {
          id: `fp_${Date.now()}_${i}`,
          timestamp: new Date().toLocaleString(),
          isoDate: nowIso,
          type: 'note',
          title: 'Local Business MCP Pull',
          summary: `Pulled from GetLeads US Google Maps (${p.category || 'Local'}, ${p.city} ${p.state}).`,
          repName: createdBy,
        },
      ],
    }));
    saveContactsToFolder(
      `Local: ${localCategory || 'US Businesses'} (${localStates || 'US'})`,
      'GetLeads MCP · Local Businesses',
      leads,
      { industry: localCategory, location: localStates || localCities || 'US' },
    );
  }

  /* ---------------------- 2. JOB SIGNALS HANDLERS ---------------------- */
  async function handleJobSearch() {
    setError(null);
    setStatusBanner(null);
    setJobLoading(true);
    try {
      const data = await callMcpApi({
        action: 'jobs_search',
        params: {
          mode: jobMode,
          roleQuery: jobMode === 'role' ? jobRoleQuery : undefined,
          descriptionQuery: jobMode === 'description' ? jobDescQuery : undefined,
          countries: jobCountries,
          workplaceType: jobWorkplace,
          postedWithinDays: jobDays,
          linkedinOnly: true,
          limit: 50,
        },
      });
      setJobCompanies((data.companies || []) as JobSignalCompanyGroup[]);
      setJobTotalPostings(typeof data.totalMatchingPostings === 'number' ? data.totalMatchingPostings : null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Job signal search failed.');
    } finally {
      setJobLoading(false);
    }
  }

  function handleSavePulledDecisionMakers(sourceTag: string, contextByKey: Record<string, string>) {
    const nowIso = new Date().toISOString();
    const leads: Omit<ContactRecord, 'folderId' | 'folderName' | 'assignedRep'>[] = [];
    for (const [key, contacts] of Object.entries(dmByCompany)) {
      const ctx = contextByKey[key] || sourceTag;
      contacts.forEach((c, i) => {
        leads.push({
          id: `mcp_dm_${Date.now()}_${leads.length}_${i}`,
          name: c.fullName,
          company: c.companyName || key,
          title: c.title || 'Decision Maker',
          department: 'Executive',
          email: c.email,
          phone: c.phone,
          headcount: '',
          website: c.companyDomain ? `https://${c.companyDomain}` : '',
          linkedinUrl: c.linkedinUrl,
          tenantId: tenantCode,
          status: 'New Lead',
          cadenceDay: 1,
          touchNumber: 0,
          leadNotes: ctx,
          footprint: [
            {
              id: `fp_${Date.now()}_${leads.length}`,
              timestamp: new Date().toLocaleString(),
              isoDate: nowIso,
              type: 'note',
              title: sourceTag,
              summary: ctx,
              repName: createdBy,
            },
          ],
        });
      });
    }
    saveContactsToFolder(`${sourceTag} (${new Date().toLocaleDateString()})`, sourceTag, leads, {
      titles: 'Decision Makers',
    });
  }

  /* ---------------------- 3. FUNDING SIGNALS HANDLERS ---------------------- */
  function buildFundingIcpParams(offset = 0) {
    return {
      industries: parseCsvList(fundingIndustries),
      headquartersCountries: parseCsvList(fundingCountries),
      roundTypes: fundingRoundTypes,
      announcedFrom: fundingSince || undefined,
      amountMinUsd: fundingAmountMin ? Number(fundingAmountMin) : undefined,
      amountMaxUsd: fundingAmountMax ? Number(fundingAmountMax) : undefined,
      employeesMin: fundingEmpMin ? Number(fundingEmpMin) : undefined,
      employeesMax: fundingEmpMax ? Number(fundingEmpMax) : undefined,
      companyDescription: fundingKeywords.trim() || undefined,
      investor: fundingInvestor.trim() || undefined,
      limit: fundingLimit,
      offset,
    };
  }

  async function handleFundingIcpCount() {
    setError(null);
    setStatusBanner(null);
    setFundingCountLoading(true);
    try {
      const data = await callMcpApi({ action: 'funding_icp_count', params: buildFundingIcpParams(0) });
      const total = data.data?.total_matching ?? data.data?.count ?? 0;
      setFundingIcpCount(Number(total));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'ICP funding count failed.');
    } finally {
      setFundingCountLoading(false);
    }
  }

  async function handleFundingIcpSearch(append = false) {
    setError(null);
    setStatusBanner(null);
    setFundingLoading(true);
    try {
      const offset = append && fundingNextOffset !== null ? fundingNextOffset : 0;
      const data = await callMcpApi({ action: 'funding_icp_search', params: buildFundingIcpParams(offset) });
      const rounds = (data.rounds || []) as FundingSignalRound[];
      setFundingRounds((prev) => (append ? [...prev, ...rounds] : rounds));
      if (typeof data.totalAvailable === 'number') setFundingIcpCount(data.totalAvailable);
      setFundingHasMore(Boolean(data.hasMore));
      setFundingNextOffset(typeof data.nextOffset === 'number' ? data.nextOffset : null);
      setFundingCursor(null);
      onCreditsChanged?.();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'ICP funded company search failed.');
    } finally {
      setFundingLoading(false);
    }
  }

  async function handleFundingFetch(append = false) {
    setError(null);
    setStatusBanner(null);
    setFundingLoading(true);
    try {
      const data = await callMcpApi({
        action: 'funding_list',
        region: fundingRegion,
        since: fundingSince || undefined,
        limit: fundingLimit,
        cursor: append && fundingCursor ? fundingCursor : undefined,
      });
      const rounds = (data.rounds || []) as FundingSignalRound[];
      setFundingRounds((prev) => (append ? [...prev, ...rounds] : rounds));
      setFundingCursor(typeof data.nextCursor === 'string' ? data.nextCursor : null);
      setFundingHasMore(false);
      setFundingNextOffset(null);
      onCreditsChanged?.();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Funding signals fetch failed.');
    } finally {
      setFundingLoading(false);
    }
  }

  async function handleCreateFundingAlert() {
    setError(null);
    setStatusBanner(null);
    setFundingAlertSaving(true);
    try {
      await callMcpApi({
        action: 'funding_create_monitor',
        regions: fundingRegion === 'GLOBAL' ? undefined : [fundingRegion],
        industries: parseCsvList(fundingAlertIndustries),
        minAmountUsd: fundingAlertMinUsd ? Number(fundingAlertMinUsd) : undefined,
        labels: ['appointmentlyy', tenantCode],
      });
      setStatusBanner(`Created live funding monitor for ${fundingRegion} (min ${formatUsd(Number(fundingAlertMinUsd) || null)}).`);
      setFundingAlertOpen(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create funding monitor.');
    } finally {
      setFundingAlertSaving(false);
    }
  }

  /* ---------------------- 4. SOCIAL ENGAGEMENT HANDLERS ---------------------- */
  async function handleScrapePost() {
    setError(null);
    setStatusBanner(null);
    if (!socialPostUrl.trim()) {
      setError('Paste a LinkedIn post URL (e.g., https://www.linkedin.com/posts/...).');
      return;
    }
    setSocialLoading(true);
    try {
      const data = await callMcpApi({ action: 'social_scrape_post', postUrl: socialPostUrl.trim() });
      const leads = (data.leads || []) as SocialEngagementLead[];
      setSocialLeads(leads);
      if (data.status === 'processing' && !leads.length) {
        setStatusBanner(
          'Post scrape queued on GetLeads (taking >40s). Check "Captured Signal Leads" in a minute to load the engagers.',
        );
      } else {
        setStatusBanner(`Scraped ${leads.length} LinkedIn engager${leads.length === 1 ? '' : 's'} from post.`);
      }
      onCreditsChanged?.();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Post scrape failed.');
    } finally {
      setSocialLoading(false);
    }
  }

  async function handleCreateProfileSignal() {
    setError(null);
    setStatusBanner(null);
    if (!socialProfileUrl.trim()) {
      setError('Enter a LinkedIn profile URL (linkedin.com/in/...).');
      return;
    }
    setSocialLoading(true);
    try {
      await callMcpApi({
        action: 'social_create_profile_signal',
        linkedinProfileUrl: socialProfileUrl.trim(),
        backfill: socialProfileBackfill,
        label: tenantCode,
      });
      setStatusBanner(
        `Profile engagement monitor active for ${socialProfileUrl.trim()}.${
          socialProfileBackfill ? ' Backfilling 10 recent posts (ready in ~1 hour).' : ''
        }`,
      );
      setSocialProfileUrl('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create profile signal.');
    } finally {
      setSocialLoading(false);
    }
  }

  async function handleCreateKeywordSignal() {
    setError(null);
    setStatusBanner(null);
    if (!socialKeyword.trim()) {
      setError('Enter a LinkedIn keyword to monitor (e.g., "cold email" or "outsourcing").');
      return;
    }
    setSocialLoading(true);
    try {
      await callMcpApi({
        action: 'social_create_keyword_signal',
        keyword: socialKeyword.trim(),
        relevanceCheck: socialRelevanceCheck.trim() || undefined,
        autoScrape: true,
        label: tenantCode,
      });
      setStatusBanner(`Keyword engagement monitor active for "${socialKeyword.trim()}".`);
      setSocialKeyword('');
      setSocialRelevanceCheck('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create keyword signal.');
    } finally {
      setSocialLoading(false);
    }
  }

  async function handleLoadSignalLeads() {
    setError(null);
    setStatusBanner(null);
    setSocialLoading(true);
    try {
      const data = await callMcpApi({ action: 'social_list_leads', limit: 50 });
      const leads = (data.leads || []) as SocialEngagementLead[];
      setSocialLeads(leads);
      if (!leads.length) {
        setStatusBanner('No captured engagement leads yet. Scrape a post URL or wait for active monitors to run.');
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load engagement leads.');
    } finally {
      setSocialLoading(false);
    }
  }

  function handleSaveSocialLeads() {
    const nowIso = new Date().toISOString();
    const leads: Omit<ContactRecord, 'folderId' | 'folderName' | 'assignedRep'>[] = socialLeads.map((l, i) => ({
      id: `social_${Date.now()}_${i}`,
      name: l.fullName,
      company: l.companyName || 'LinkedIn Prospect',
      title: l.title || 'LinkedIn Engager',
      department: 'Executive',
      email: l.email,
      phone: l.phone,
      headcount: '',
      website: l.companyDomain ? `https://${l.companyDomain}` : '',
      linkedinUrl: l.linkedinUrl,
      tenantId: tenantCode,
      status: 'New Lead',
      cadenceDay: 1,
      touchNumber: 0,
      leadNotes: [
        `LinkedIn Social Engagement (${l.engagementType})`,
        l.commentText ? `Comment: "${l.commentText.slice(0, 180)}"` : '',
        l.postUrl ? `Post: ${l.postUrl}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      footprint: [
        {
          id: `fp_${Date.now()}_${i}`,
          timestamp: new Date().toLocaleString(),
          isoDate: nowIso,
          type: 'linkedin',
          title: 'LinkedIn Engagement Signal',
          summary: `${l.engagementType}${l.commentText ? `: "${l.commentText.slice(0, 140)}"` : ''}`,
          repName: createdBy,
        },
      ],
    }));
    saveContactsToFolder(
      `Social Engagement (${new Date().toLocaleDateString()})`,
      'GetLeads MCP · Social Engagement',
      leads,
      { titles: 'LinkedIn Engagers' },
    );
  }

  const totalPulledDms = Object.values(dmByCompany).reduce((sum, list) => sum + list.length, 0);

  return (
    <div className="space-y-5">
      {error && (
        <div className="flex items-start gap-2.5 rounded-md border border-danger/30 bg-danger-subtle px-4 py-3 text-small text-danger">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusBanner && (
        <div className="flex items-start gap-2.5 rounded-md border border-success/30 bg-success-subtle px-4 py-3 text-small text-success">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* ==================== MODE 1: LOCAL BUSINESSES ==================== */}
      {mode === 'local' && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-brand" />
                  <h2 className="text-heading font-semibold text-fg">Local Businesses (US Google Maps)</h2>
                  <Badge tone="neutral">20.5M US listings</Badge>
                </div>
                <p className="mt-1 text-small text-fg-secondary">
                  Run a free count first (0 credits), then pull verified local businesses with phone, email, website, and social handles (1 credit/row).
                </p>
              </div>
              {localCountResult !== null && (
                <div className="rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-small tabular-nums">
                  Matching businesses: <strong className="text-fg">{localCountResult.toLocaleString('en-US')}</strong>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="space-y-1 text-small">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-fg">What are you looking for? (auto-expands Google categories)</span>
                  <button
                    type="button"
                    onClick={handleLocalCategoryLookup}
                    disabled={localCatLookupLoading}
                    className="text-caption font-medium text-brand hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {localCatLookupLoading ? 'Looking up...' : 'Browse categories'}
                  </button>
                </div>
                <input
                  value={localCategory}
                  onChange={(e) => setLocalCategory(e.target.value)}
                  placeholder="e.g. Staffing, Call center, HVAC, Dental, Roofing"
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                />
              </div>
              <label className="space-y-1 text-small">
                <span className="font-medium text-fg">US States (comma-separated)</span>
                <input
                  value={localStates}
                  onChange={(e) => setLocalStates(e.target.value)}
                  placeholder="e.g. TX, FL, CA"
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-small">
                <span className="font-medium text-fg">Cities (optional)</span>
                <input
                  value={localCities}
                  onChange={(e) => setLocalCities(e.target.value)}
                  placeholder="e.g. Austin, Dallas, Miami"
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-small">
                <span className="font-medium text-fg">ZIP codes (optional)</span>
                <input
                  value={localZips}
                  onChange={(e) => setLocalZips(e.target.value)}
                  placeholder="e.g. 78701, 33131"
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                />
              </label>
              <label className="space-y-1 text-small">
                <span className="font-medium text-fg">Business name contains (optional)</span>
                <input
                  value={localBizName}
                  onChange={(e) => setLocalBizName(e.target.value)}
                  placeholder="Optional name filter"
                  className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1 text-small">
                  <span className="font-medium text-fg">Min rating</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="5"
                    value={localMinRating}
                    onChange={(e) => setLocalMinRating(e.target.value)}
                    className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-small">
                  <span className="font-medium text-fg">Min reviews</span>
                  <input
                    type="number"
                    min="0"
                    value={localMinReviews}
                    onChange={(e) => setLocalMinReviews(e.target.value)}
                    className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-small">
                  <span className="font-medium text-fg">Pull size</span>
                  <select
                    value={localLimit}
                    onChange={(e) => setLocalLimit(Number(e.target.value))}
                    className="w-full rounded-md border border-line bg-surface px-2 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  >
                    {[10, 25, 50, 100].map((n) => (
                      <option key={n} value={n}>
                        {n} rows
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-caption">
              <span className="text-fg-tertiary mr-1">
                {localCatSuggestions.length > 0 ? 'Matching Google Maps categories:' : 'Quick categories:'}
              </span>
              {(localCatSuggestions.length > 0 ? localCatSuggestions : [...LOCAL_CATEGORY_PRESETS]).map((cat) => {
                const current = parseCsvList(localCategory);
                const active = current.some((x) => x.toLowerCase() === cat.toLowerCase());
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      if (active) {
                        setLocalCategory(current.filter((x) => x.toLowerCase() !== cat.toLowerCase()).join(', '));
                      } else {
                        setLocalCategory(localCatSuggestions.length > 0 ? cat : [...current, cat].join(', '));
                      }
                    }}
                    className={`rounded-sm border px-2 py-0.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-selected bg-selected-soft text-selected-soft-fg font-medium'
                        : 'border-line bg-surface text-fg-secondary hover:text-fg'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
              {localCatSuggestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLocalCatSuggestions([])}
                  className="text-caption text-fg-tertiary hover:text-fg underline ml-1 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            {localMatchedCats.length > 0 && (
              <div className="text-caption text-fg-tertiary">
                Expanded to Google Maps categories:{' '}
                <span className="text-fg-secondary font-medium">{localMatchedCats.join(', ')}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-small text-fg-secondary">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={localHasEmail} onChange={(e) => setLocalHasEmail(e.target.checked)} />
                  Has email
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={localHasPhone} onChange={(e) => setLocalHasPhone(e.target.checked)} />
                  Has phone
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={localHasWebsite} onChange={(e) => setLocalHasWebsite(e.target.checked)} />
                  Has website
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={localHasLinkedin} onChange={(e) => setLocalHasLinkedin(e.target.checked)} />
                  Has LinkedIn
                </label>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={handleLocalCount}
                  disabled={localCountLoading}
                  icon={localCountLoading ? <Loader2 className="animate-spin" /> : <Search />}
                >
                  Check count (Free)
                </Button>
                <Button
                  variant="primary"
                  onClick={handleLocalPull}
                  disabled={localPullLoading}
                  icon={localPullLoading ? <Loader2 className="animate-spin" /> : <Sparkles />}
                >
                  Pull {localLimit} businesses
                </Button>
              </div>
            </div>
          </Card>

          {localPlaces.length > 0 && (
            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-body font-semibold text-fg">
                  Pulled {localPlaces.length} local business{localPlaces.length === 1 ? '' : 'es'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={folderNameInput}
                    onChange={(e) => setFolderNameInput(e.target.value)}
                    placeholder="Optional folder name..."
                    className="rounded-md border border-line bg-surface px-3 py-1.5 text-small text-fg focus:border-brand focus:outline-none"
                  />
                  <Button variant="primary" size="sm" icon={<FolderPlus />} onClick={handleSaveLocalPlaces}>
                    Save all to Lead Finder folder
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-small">
                  <thead>
                    <tr className="border-b border-line text-fg-tertiary">
                      <th className="py-2 pr-3 font-medium">Business</th>
                      <th className="py-2 pr-3 font-medium">Location</th>
                      <th className="py-2 pr-3 font-medium">Rating</th>
                      <th className="py-2 pr-3 font-medium">Contact</th>
                      <th className="py-2 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {localPlaces.map((p) => {
                      const dms = dmByCompany[p.id];
                      return (
                        <React.Fragment key={p.id}>
                          <tr className="align-top">
                            <td className="py-2.5 pr-3">
                              <div className="font-medium text-fg">{p.businessName}</div>
                              <div className="text-caption text-fg-tertiary">{p.category}</div>
                            </td>
                            <td className="py-2.5 pr-3 text-fg-secondary">
                              {[p.city, p.state, p.zip].filter(Boolean).join(', ') || '—'}
                            </td>
                            <td className="py-2.5 pr-3 tabular-nums text-fg-secondary">
                              {p.rating !== null ? (
                                <span className="inline-flex items-center gap-1">
                                  <Star className="h-3.5 w-3.5 text-warning fill-warning" />
                                  {p.rating} ({p.reviewCount ?? 0})
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-2.5 pr-3 space-y-0.5 text-caption">
                              {p.primaryEmail && (
                                <div className="flex items-center gap-1 text-fg">
                                  <Mail className="h-3 w-3 text-fg-tertiary" /> {p.primaryEmail}
                                </div>
                              )}
                              {p.phone && (
                                <div className="flex items-center gap-1 text-fg-secondary">
                                  <Phone className="h-3 w-3 text-fg-tertiary" /> {p.phone}
                                </div>
                              )}
                              {p.website && (
                                <a
                                  href={p.website.startsWith('http') ? p.website : `https://${p.website}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-brand hover:underline"
                                >
                                  <Globe className="h-3 w-3" /> {p.website.replace(/^https?:\/\//i, '').slice(0, 32)}
                                </a>
                              )}
                            </td>
                            <td className="py-2.5 text-right">
                              {p.website && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={dmLoadingKey === p.id}
                                  icon={dmLoadingKey === p.id ? <Loader2 className="animate-spin" /> : <Users />}
                                  onClick={() =>
                                    handlePullDecisionMakers(p.id, { domain: p.website, companyName: p.businessName })
                                  }
                                >
                                  Decision Makers
                                </Button>
                              )}
                            </td>
                          </tr>
                          {dms && dms.length > 0 && (
                            <tr className="bg-surface-subtle">
                              <td colSpan={5} className="px-3 py-2">
                                <div className="text-caption font-medium text-fg mb-1">
                                  Decision makers found ({dms.length}):
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {dms.map((c) => (
                                    <span
                                      key={c.id}
                                      className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-2 py-1 text-caption"
                                    >
                                      <strong>{c.fullName}</strong> ({c.title}) &middot; {c.email || 'no email'}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ==================== MODE 2: JOB SIGNALS ==================== */}
      {mode === 'jobs' && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Briefcase className="h-4 w-4 text-brand" />
                  <h2 className="text-heading font-semibold text-fg">Job Signals (Live Hiring Intent)</h2>
                  <Badge tone="neutral">0 contact credits to search</Badge>
                </div>
                <p className="mt-1 text-small text-fg-secondary">
                  Find companies actively hiring on LinkedIn by role title or tools mentioned in the job description, then pull verified decision-makers.
                </p>
              </div>
              {jobTotalPostings !== null && (
                <div className="rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-small tabular-nums">
                  Matching postings: <strong className="text-fg">{jobTotalPostings.toLocaleString('en-US')}</strong>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={jobMode === 'role' ? 'primary' : 'secondary'}
                onClick={() => setJobMode('role')}
              >
                By Role Title
              </Button>
              <Button
                size="sm"
                variant={jobMode === 'description' ? 'primary' : 'secondary'}
                onClick={() => setJobMode('description')}
              >
                By Tech / Keyword in Description
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {jobMode === 'role' ? (
                <label className="space-y-1 text-small md:col-span-2">
                  <span className="font-medium text-fg">Role title keywords</span>
                  <input
                    value={jobRoleQuery}
                    onChange={(e) => setJobRoleQuery(e.target.value)}
                    placeholder="e.g. Sales Development Representative, Customer Support, Accountant"
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  />
                </label>
              ) : (
                <label className="space-y-1 text-small md:col-span-2">
                  <span className="font-medium text-fg">Job description keywords (comma-separated OR)</span>
                  <input
                    value={jobDescQuery}
                    onChange={(e) => setJobDescQuery(e.target.value)}
                    placeholder="e.g. apollo.io, zoominfo, hubspot, salesforce, zendesk"
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  />
                </label>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-small">
                  <span className="font-medium text-fg">Posted within</span>
                  <select
                    value={jobDays}
                    onChange={(e) => setJobDays(Number(e.target.value))}
                    className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  >
                    <option value={7}>Last 7 days</option>
                    <option value={14}>Last 14 days</option>
                    <option value={30}>Last 30 days</option>
                    <option value={0}>Any time</option>
                  </select>
                </label>
                <label className="space-y-1 text-small">
                  <span className="font-medium text-fg">Workplace</span>
                  <select
                    value={jobWorkplace}
                    onChange={(e) => setJobWorkplace(e.target.value as 'any' | 'remote' | 'hybrid' | 'onsite')}
                    className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  >
                    <option value="any">Any</option>
                    <option value="remote">Remote</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="onsite">Onsite</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-small">
                <span className="text-fg-secondary">Countries:</span>
                {JOB_COUNTRIES.map((c) => {
                  const active = jobCountries.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() =>
                        setJobCountries((prev) =>
                          prev.includes(c.code) ? prev.filter((x) => x !== c.code) : [...prev, c.code],
                        )
                      }
                      className={`rounded-sm border px-2.5 py-1 text-caption font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-selected bg-selected-soft text-selected-soft-fg'
                          : 'border-line bg-surface text-fg-secondary hover:text-fg'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>

              <Button
                variant="primary"
                onClick={handleJobSearch}
                disabled={jobLoading}
                icon={jobLoading ? <Loader2 className="animate-spin" /> : <Search />}
              >
                Search hiring signals
              </Button>
            </div>
          </Card>

          {jobCompanies.length > 0 && (
            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-body font-semibold text-fg">
                  {jobCompanies.length} hiring compan{jobCompanies.length === 1 ? 'y' : 'ies'} found
                </div>
                {totalPulledDms > 0 && (
                  <div className="flex items-center gap-2">
                    <input
                      value={folderNameInput}
                      onChange={(e) => setFolderNameInput(e.target.value)}
                      placeholder="Optional folder name..."
                      className="rounded-md border border-line bg-surface px-3 py-1.5 text-small text-fg focus:border-brand focus:outline-none"
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<FolderPlus />}
                      onClick={() =>
                        handleSavePulledDecisionMakers(
                          'GetLeads MCP · Job Signals',
                          Object.fromEntries(
                            jobCompanies.map((g) => [
                              g.id,
                              `Hiring Signal: ${g.openRoleCount} open role(s) (${g.postings
                                .slice(0, 2)
                                .map((p) => p.title)
                                .join(', ')})`,
                            ]),
                          ),
                        )
                      }
                    >
                      Save {totalPulledDms} decision maker{totalPulledDms === 1 ? '' : 's'} to folder
                    </Button>
                  </div>
                )}
              </div>

              <div className="divide-y divide-line">
                {jobCompanies.map((g) => {
                  const dms = dmByCompany[g.id];
                  return (
                    <div key={g.id} className="py-3 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <Building2 className="h-4 w-4 text-fg-tertiary" />
                            <span className="font-semibold text-fg">{g.companyName}</span>
                            <Badge tone="neutral">{g.openRoleCount} open role{g.openRoleCount === 1 ? '' : 's'}</Badge>
                            {g.countries.length > 0 && (
                              <span className="text-caption text-fg-tertiary">{g.countries.join(', ')}</span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-2 text-caption text-fg-secondary">
                            {g.postings.slice(0, 3).map((p) => (
                              <a
                                key={p.id}
                                href={p.linkedinJobUrl || p.primaryUrl || '#'}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface-subtle px-2 py-0.5 hover:border-brand"
                              >
                                {p.title}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ))}
                          </div>
                        </div>

                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={dmLoadingKey === g.id}
                          icon={dmLoadingKey === g.id ? <Loader2 className="animate-spin" /> : <Users />}
                          onClick={() =>
                            handlePullDecisionMakers(g.id, {
                              domain: g.companyDomain,
                              linkedinCompanyUrl: g.companyLinkedinUrl,
                              companyName: g.companyName,
                            })
                          }
                        >
                          Pull decision makers
                        </Button>
                      </div>

                      {dms && dms.length > 0 && (
                        <div className="flex flex-wrap gap-2 pl-6">
                          {dms.map((c) => (
                            <span
                              key={c.id}
                              className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface-subtle px-2.5 py-1 text-caption"
                            >
                              <strong>{c.fullName}</strong> &middot; {c.title} &middot; {c.email || 'no email'}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ==================== MODE 3: FUNDING SIGNALS ==================== */}
      {mode === 'funding' && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-brand" />
                  <h2 className="text-heading font-semibold text-fg">Funding Signals (ICP &amp; Capital Raises)</h2>
                  <Badge tone="neutral">
                    {fundingSubMode === 'icp' ? 'Free count · 1 credit/company' : '1 credit / round'}
                  </Badge>
                </div>
                <p className="mt-1 text-small text-fg-secondary">
                  {fundingSubMode === 'icp'
                    ? 'Filter recently funded companies by your exact ICP industry, round type, raise size, headcount, and HQ country—then pull decision-makers.'
                    : 'Browse the newest capital raises across a region via GetLeads list_funding_signals, then pull decision-makers.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {fundingSubMode === 'icp' && fundingIcpCount !== null && (
                  <div className="rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-small tabular-nums">
                    Matching funded companies: <strong className="text-fg">{fundingIcpCount.toLocaleString('en-US')}</strong>
                  </div>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setFundingAlertOpen((v) => !v)}
                  icon={<Sparkles />}
                >
                  {fundingAlertOpen ? 'Hide alert setup' : 'Create live alert'}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={fundingSubMode === 'icp' ? 'primary' : 'secondary'}
                onClick={() => setFundingSubMode('icp')}
              >
                ICP Funded Companies (By Industry &amp; Round)
              </Button>
              <Button
                size="sm"
                variant={fundingSubMode === 'feed' ? 'primary' : 'secondary'}
                onClick={() => setFundingSubMode('feed')}
              >
                Latest Global Feed
              </Button>
            </div>

            {fundingSubMode === 'icp' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <label className="space-y-1 text-small md:col-span-2">
                    <span className="font-medium text-fg">Target Industries (LinkedIn industry names, comma-separated)</span>
                    <input
                      value={fundingIndustries}
                      onChange={(e) => setFundingIndustries(e.target.value)}
                      placeholder="e.g. Software Development, Financial Services, Hospitals and Health Care"
                      className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">HQ Countries (comma-separated)</span>
                    <input
                      value={fundingCountries}
                      onChange={(e) => setFundingCountries(e.target.value)}
                      placeholder="e.g. United States, Canada"
                      className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-caption">
                  <span className="text-fg-tertiary mr-1">Quick industries:</span>
                  {FUNDING_INDUSTRY_PRESETS.map((ind) => {
                    const current = parseCsvList(fundingIndustries);
                    const active = current.some((x) => x.toLowerCase() === ind.toLowerCase());
                    return (
                      <button
                        key={ind}
                        type="button"
                        onClick={() => {
                          if (active) {
                            setFundingIndustries(current.filter((x) => x.toLowerCase() !== ind.toLowerCase()).join(', '));
                          } else {
                            setFundingIndustries([...current, ind].join(', '));
                          }
                        }}
                        className={`rounded-sm border px-2 py-0.5 transition-colors cursor-pointer ${
                          active
                            ? 'border-selected bg-selected-soft text-selected-soft-fg font-medium'
                            : 'border-line bg-surface text-fg-secondary hover:text-fg'
                        }`}
                      >
                        {ind}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-caption">
                  <span className="text-fg-tertiary mr-1">Round types:</span>
                  {FUNDING_ROUND_CHIPS.map((rt) => {
                    const active = fundingRoundTypes.includes(rt);
                    return (
                      <button
                        key={rt}
                        type="button"
                        onClick={() =>
                          setFundingRoundTypes((prev) =>
                            prev.includes(rt) ? prev.filter((x) => x !== rt) : [...prev, rt],
                          )
                        }
                        className={`rounded-sm border px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-selected bg-selected-soft text-selected-soft-fg'
                            : 'border-line bg-surface text-fg-secondary hover:text-fg'
                        }`}
                      >
                        {rt}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">Announced since</span>
                    <input
                      type="date"
                      value={fundingSince}
                      onChange={(e) => setFundingSince(e.target.value)}
                      className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-small text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">Min raise (USD)</span>
                    <input
                      type="number"
                      value={fundingAmountMin}
                      onChange={(e) => setFundingAmountMin(e.target.value)}
                      placeholder="1000000"
                      className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-small text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">Max raise (USD)</span>
                    <input
                      type="number"
                      value={fundingAmountMax}
                      onChange={(e) => setFundingAmountMax(e.target.value)}
                      placeholder="Optional"
                      className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-small text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">Min employees</span>
                    <input
                      type="number"
                      value={fundingEmpMin}
                      onChange={(e) => setFundingEmpMin(e.target.value)}
                      placeholder="11"
                      className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-small text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">Max employees</span>
                    <input
                      type="number"
                      value={fundingEmpMax}
                      onChange={(e) => setFundingEmpMax(e.target.value)}
                      placeholder="500"
                      className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-small text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">Pull size</span>
                    <select
                      value={fundingLimit}
                      onChange={(e) => setFundingLimit(Number(e.target.value))}
                      className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-small text-fg focus:border-brand focus:outline-none"
                    >
                      {[10, 25, 50, 100].map((n) => (
                        <option key={n} value={n}>
                          {n} companies
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">Company description keyword (optional)</span>
                    <input
                      value={fundingKeywords}
                      onChange={(e) => setFundingKeywords(e.target.value)}
                      placeholder="e.g. SaaS, fintech, healthcare, e-commerce"
                      className="w-full rounded-md border border-line bg-surface px-3 py-2 text-small text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-small">
                    <span className="font-medium text-fg">Investor name (optional)</span>
                    <input
                      value={fundingInvestor}
                      onChange={(e) => setFundingInvestor(e.target.value)}
                      placeholder="e.g. Sequoia, a16z, Y Combinator"
                      className="w-full rounded-md border border-line bg-surface px-3 py-2 text-small text-fg focus:border-brand focus:outline-none"
                    />
                  </label>
                  <div className="flex items-end justify-end gap-2">
                    <Button
                      variant="secondary"
                      onClick={handleFundingIcpCount}
                      disabled={fundingCountLoading}
                      icon={fundingCountLoading ? <Loader2 className="animate-spin" /> : <Search />}
                    >
                      Check count (Free)
                    </Button>
                    <Button
                      variant="primary"
                      onClick={() => handleFundingIcpSearch(false)}
                      disabled={fundingLoading}
                      icon={fundingLoading ? <Loader2 className="animate-spin" /> : <DollarSign />}
                    >
                      Pull {fundingLimit} funded
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <label className="space-y-1 text-small">
                  <span className="font-medium text-fg">Region</span>
                  <select
                    value={fundingRegion}
                    onChange={(e) => setFundingRegion(e.target.value)}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  >
                    {US_REGIONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-small">
                  <span className="font-medium text-fg">Announced since</span>
                  <input
                    type="date"
                    value={fundingSince}
                    onChange={(e) => setFundingSince(e.target.value)}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-small">
                  <span className="font-medium text-fg">Rounds per page</span>
                  <select
                    value={fundingLimit}
                    onChange={(e) => setFundingLimit(Number(e.target.value))}
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                  >
                    {[10, 25, 50, 100].map((n) => (
                      <option key={n} value={n}>
                        {n} rounds
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => handleFundingFetch(false)}
                    disabled={fundingLoading}
                    icon={fundingLoading ? <Loader2 className="animate-spin" /> : <DollarSign />}
                  >
                    Fetch funding rounds
                  </Button>
                </div>
              </div>
            )}

            {fundingAlertOpen && (
              <div className="rounded-md border border-line bg-surface-subtle p-4 space-y-3">
                <div className="text-small font-semibold text-fg">
                  Create ongoing Funding Signal alert (free — runs on GetLeads MCP)
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <label className="space-y-1 text-small">
                    <span className="text-fg-secondary">Industries (optional, comma-separated)</span>
                    <input
                      value={fundingAlertIndustries}
                      onChange={(e) => setFundingAlertIndustries(e.target.value)}
                      placeholder="e.g. Software Development, Financial Services"
                      className="w-full rounded-md border border-line bg-surface px-3 py-1.5 text-small text-fg"
                    />
                  </label>
                  <label className="space-y-1 text-small">
                    <span className="text-fg-secondary">Min round amount (USD)</span>
                    <input
                      type="number"
                      value={fundingAlertMinUsd}
                      onChange={(e) => setFundingAlertMinUsd(e.target.value)}
                      className="w-full rounded-md border border-line bg-surface px-3 py-1.5 text-small text-fg"
                    />
                  </label>
                  <div className="flex items-end">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={fundingAlertSaving}
                      onClick={handleCreateFundingAlert}
                      icon={fundingAlertSaving ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                    >
                      Save funding alert
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </Card>

          {fundingRounds.length > 0 && (
            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-body font-semibold text-fg">
                  {fundingRounds.length} recent funding round{fundingRounds.length === 1 ? '' : 's'}
                </div>
                {totalPulledDms > 0 && (
                  <div className="flex items-center gap-2">
                    <input
                      value={folderNameInput}
                      onChange={(e) => setFolderNameInput(e.target.value)}
                      placeholder="Optional folder name..."
                      className="rounded-md border border-line bg-surface px-3 py-1.5 text-small text-fg focus:border-brand focus:outline-none"
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<FolderPlus />}
                      onClick={() =>
                        handleSavePulledDecisionMakers(
                          'GetLeads MCP · Funding Signals',
                          Object.fromEntries(
                            fundingRounds.map((r) => [
                              r.id,
                              `Funding Signal: ${r.companyName} raised ${formatUsd(r.amountUsd)} (${r.roundType}) on ${r.announcedAt}${
                                r.investors.length ? ` · Investors: ${r.investors.slice(0, 3).join(', ')}` : ''
                              }`,
                            ]),
                          ),
                        )
                      }
                    >
                      Save {totalPulledDms} decision maker{totalPulledDms === 1 ? '' : 's'} to folder
                    </Button>
                  </div>
                )}
              </div>

              <div className="divide-y divide-line">
                {fundingRounds.map((r) => {
                  const dms = dmByCompany[r.id];
                  return (
                    <div key={r.id} className="py-3 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 max-w-2xl">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-fg">{r.companyName}</span>
                            <Badge tone="brand">{r.roundType}</Badge>
                            <span className="font-semibold tabular-nums text-success">{formatUsd(r.amountUsd)}</span>
                            {r.announcedAt && (
                              <span className="text-caption text-fg-tertiary">{r.announcedAt.slice(0, 10)}</span>
                            )}
                            {r.country && <span className="text-caption text-fg-tertiary">&middot; {r.country}</span>}
                          </div>
                          {r.summary && <p className="text-small text-fg-secondary">{r.summary}</p>}
                          <div className="flex flex-wrap items-center gap-3 text-caption text-fg-tertiary">
                            {r.domain && <span>{r.domain}</span>}
                            {r.industry && <span>&middot; {r.industry}</span>}
                            {r.employeeCountRange && <span>&middot; {r.employeeCountRange} employees</span>}
                            {r.hqCity && <span>&middot; {r.hqCity}</span>}
                            {typeof r.contactCount === 'number' && r.contactCount > 0 && (
                              <span>&middot; {r.contactCount.toLocaleString('en-US')} contacts</span>
                            )}
                            {r.investors.length > 0 && (
                              <span>&middot; Investors: {r.investors.slice(0, 4).join(', ')}</span>
                            )}
                            {r.sourceUrl && (
                              <a
                                href={r.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-brand hover:underline"
                              >
                                Source <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={dmLoadingKey === r.id}
                          icon={dmLoadingKey === r.id ? <Loader2 className="animate-spin" /> : <Users />}
                          onClick={() =>
                            handlePullDecisionMakers(r.id, {
                              domain: r.domain,
                              linkedinCompanyUrl: r.companyLinkedinUrl,
                              companyName: r.companyName,
                            })
                          }
                        >
                          Pull decision makers
                        </Button>
                      </div>

                      {dms && dms.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {dms.map((c) => (
                            <span
                              key={c.id}
                              className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface-subtle px-2.5 py-1 text-caption"
                            >
                              <strong>{c.fullName}</strong> &middot; {c.title} &middot; {c.email || 'no email'}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {(fundingCursor || fundingHasMore) && (
                <div className="pt-2 flex justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={fundingLoading}
                    onClick={() => (fundingHasMore ? handleFundingIcpSearch(true) : handleFundingFetch(true))}
                    icon={fundingLoading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                  >
                    Load more funded companies
                  </Button>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* ==================== MODE 4: SOCIAL ENGAGEMENT SCRAPING ==================== */}
      {mode === 'social' && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <MessageSquareHeart className="h-4 w-4 text-brand" />
                  <h2 className="text-heading font-semibold text-fg">Social Engagement Scraping (LinkedIn)</h2>
                  <Badge tone="neutral">Up to 100 likes + 100 comments/post</Badge>
                </div>
                <p className="mt-1 text-small text-fg-secondary">
                  Scrape B2B leads who liked or commented on any LinkedIn post immediately, or monitor target LinkedIn profiles &amp; keywords continuously.
                </p>
              </div>
              {engagementUsage && (
                <div className="rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-caption tabular-nums text-fg-secondary">
                  {typeof engagementUsage.posts_remaining === 'number'
                    ? `${engagementUsage.posts_remaining} monthly posts remaining`
                    : 'Engagement MCP connected'}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={socialSubTab === 'post' ? 'primary' : 'secondary'}
                onClick={() => setSocialSubTab('post')}
              >
                Scrape Post URL Now
              </Button>
              <Button
                size="sm"
                variant={socialSubTab === 'monitor' ? 'primary' : 'secondary'}
                onClick={() => setSocialSubTab('monitor')}
              >
                Profile &amp; Keyword Monitors
              </Button>
              <Button
                size="sm"
                variant={socialSubTab === 'leads' ? 'primary' : 'secondary'}
                onClick={() => {
                  setSocialSubTab('leads');
                  handleLoadSignalLeads();
                }}
              >
                Captured Signal Leads
              </Button>
            </div>

            {socialSubTab === 'post' && (
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  value={socialPostUrl}
                  onChange={(e) => setSocialPostUrl(e.target.value)}
                  placeholder="https://www.linkedin.com/posts/..."
                  className="flex-1 rounded-md border border-line bg-surface px-3 py-2 text-body text-fg focus:border-brand focus:outline-none"
                />
                <Button
                  variant="primary"
                  onClick={handleScrapePost}
                  disabled={socialLoading}
                  icon={socialLoading ? <Loader2 className="animate-spin" /> : <Sparkles />}
                >
                  Scrape post engagers
                </Button>
              </div>
            )}

            {socialSubTab === 'monitor' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-md border border-line bg-surface-subtle p-4 space-y-3">
                  <div className="text-small font-semibold text-fg">Track a LinkedIn Profile</div>
                  <input
                    value={socialProfileUrl}
                    onChange={(e) => setSocialProfileUrl(e.target.value)}
                    placeholder="https://www.linkedin.com/in/..."
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-small text-fg focus:border-brand focus:outline-none"
                  />
                  <label className="inline-flex items-center gap-2 text-caption text-fg-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={socialProfileBackfill}
                      onChange={(e) => setSocialProfileBackfill(e.target.checked)}
                    />
                    Backfill 10 most recent posts
                  </label>
                  <div>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={socialLoading}
                      onClick={handleCreateProfileSignal}
                    >
                      Start profile monitor
                    </Button>
                  </div>
                </div>

                <div className="rounded-md border border-line bg-surface-subtle p-4 space-y-3">
                  <div className="text-small font-semibold text-fg">Track a LinkedIn Keyword</div>
                  <input
                    value={socialKeyword}
                    onChange={(e) => setSocialKeyword(e.target.value)}
                    placeholder='e.g. "outsourcing" or "cold email"'
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-small text-fg focus:border-brand focus:outline-none"
                  />
                  <input
                    value={socialRelevanceCheck}
                    onChange={(e) => setSocialRelevanceCheck(e.target.value)}
                    placeholder="Optional AI relevance rule (e.g. Post is about hiring BPO/SDR teams)"
                    className="w-full rounded-md border border-line bg-surface px-3 py-2 text-small text-fg focus:border-brand focus:outline-none"
                  />
                  <div>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={socialLoading}
                      onClick={handleCreateKeywordSignal}
                    >
                      Start keyword monitor
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {socialSubTab === 'leads' && (
              <div className="flex items-center justify-between">
                <p className="text-small text-fg-secondary">
                  Showing leads captured across your active GetLeads social engagement monitors and post scrapes.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleLoadSignalLeads}
                  disabled={socialLoading}
                  icon={socialLoading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                >
                  Refresh leads
                </Button>
              </div>
            )}
          </Card>

          {socialLeads.length > 0 && (
            <Card className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-body font-semibold text-fg">
                  {socialLeads.length} LinkedIn engager{socialLeads.length === 1 ? '' : 's'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={folderNameInput}
                    onChange={(e) => setFolderNameInput(e.target.value)}
                    placeholder="Optional folder name..."
                    className="rounded-md border border-line bg-surface px-3 py-1.5 text-small text-fg focus:border-brand focus:outline-none"
                  />
                  <Button variant="primary" size="sm" icon={<FolderPlus />} onClick={handleSaveSocialLeads}>
                    Save all to Lead Finder folder
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-small">
                  <thead>
                    <tr className="border-b border-line text-fg-tertiary">
                      <th className="py-2 pr-3 font-medium">Lead</th>
                      <th className="py-2 pr-3 font-medium">Company</th>
                      <th className="py-2 pr-3 font-medium">Engagement</th>
                      <th className="py-2 font-medium">Contact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {socialLeads.map((l) => (
                      <tr key={l.id} className="align-top">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-fg">{l.fullName}</div>
                          <div className="text-caption text-fg-tertiary">{l.title || '—'}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-fg-secondary">{l.companyName || '—'}</td>
                        <td className="py-2.5 pr-3">
                          <Badge tone="neutral">{l.engagementType}</Badge>
                          {l.commentText && (
                            <p className="mt-1 max-w-xs text-caption text-fg-secondary line-clamp-2">
                              “{l.commentText}”
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 space-y-0.5 text-caption">
                          {l.email && (
                            <div className="flex items-center gap-1 text-fg">
                              <Mail className="h-3 w-3 text-fg-tertiary" /> {l.email}
                            </div>
                          )}
                          {l.phone && (
                            <div className="flex items-center gap-1 text-fg-secondary">
                              <Phone className="h-3 w-3 text-fg-tertiary" /> {l.phone}
                            </div>
                          )}
                          {l.linkedinUrl && (
                            <a
                              href={l.linkedinUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-brand hover:underline"
                            >
                              LinkedIn <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

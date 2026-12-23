'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Building2,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  LogOut,
  Mail,
  Pause,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { IndustryMultiSelect } from '@/components/IndustryMultiSelect';
import { WiseUpgradeModal } from '@/components/WiseUpgradeModal';
import { CurrencySwitcher, useCurrency } from '@/components/CurrencyProvider';
import type { JobSignalCompanyGroup } from '@/lib/getleads';
import type { PlanConfig } from '@/lib/plans';
import type { UserProfile } from '@/lib/supabase/server';

interface WatcherRecord {
  id: string;
  name: string;
  mode: 'role' | 'description';
  role_query: string;
  description_query: string;
  industries: string[];
  countries: string[];
  workplace_type: string;
  frequency: string;
  is_active: boolean;
  last_notified_at: string | null;
}

interface EnrichedLeadRecord {
  id: string;
  company_name: string;
  company_domain: string;
  linkedin_industry: string;
  job_title: string;
  job_url: string;
  matched_terms: string[];
  job_excerpt: string;
  contact_name: string;
  contact_title: string;
  email: string;
  phone: string;
  linkedin_url: string;
  created_at: string;
}

const COUNTRIES = [
  { code: 'US', label: 'US' },
  { code: 'AU', label: 'AU' },
  { code: 'GB', label: 'UK' },
  { code: 'CA', label: 'CA' },
  { code: 'PH', label: 'PH' },
];

const QUICK_ROLES = [
  'Executive Assistant',
  'Virtual Assistant',
  'Bookkeeper',
  'Video Editor',
  'Social Media Manager',
  'Appointment Setter',
  'GoHighLevel Specialist',
  'Shopify Manager',
];

function csvCell(v: string | undefined): string {
  const s = (v || '').replace(/\r?\n/g, ' ').trim();
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function DashboardPage() {
  const router = useRouter();
  const { formatPrice } = useCurrency();
  const starterPrice = formatPrice(39);
  const proPrice = formatPrice(50);
  const [tab, setTab] = useState<'search' | 'alerts' | 'leads'>('search');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [planActive, setPlanActive] = useState(false);
  const [planConfig, setPlanConfig] = useState<PlanConfig | null>(null);
  const [todayEnriched, setTodayEnriched] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [pendingPaymentRef, setPendingPaymentRef] = useState<string | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  // Search form state (manual job role entry first!)
  const [mode, setMode] = useState<'role' | 'description'>('role');
  const [roleQuery, setRoleQuery] = useState('');
  const [descriptionQuery, setDescriptionQuery] = useState('');
  const [industries, setIndustries] = useState<string[]>([]);
  const [countries, setCountries] = useState<string[]>(['US']);
  const [workplaceType, setWorkplaceType] = useState<'any' | 'remote' | 'hybrid' | 'onsite'>('remote');
  const [postedWithinDays, setPostedWithinDays] = useState(14);

  const [searching, setSearching] = useState(false);
  const [companies, setCompanies] = useState<JobSignalCompanyGroup[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [enriching, setEnriching] = useState(false);
  const [savingAlert, setSavingAlert] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Watchers & Leads state
  const [watchers, setWatchers] = useState<WatcherRecord[]>([]);
  const [leads, setLeads] = useState<EnrichedLeadRecord[]>([]);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    const res = await fetch('/api/me');
    if (res.status === 401) {
      router.replace('/login');
      return;
    }
    const data = await res.json();
    if (data.ok) {
      setProfile(data.profile);
      setPlanActive(Boolean(data.planActive));
      setPlanConfig(data.planConfig);
      setTodayEnriched(data.todayEnriched || 0);
      setIsAdmin(Boolean(data.isAdmin));
      setNotifyEmail(data.profile.notify_email || data.profile.email || '');
      setPendingPaymentRef(data.pendingPayment?.reference_code || null);
    }
  }, [router]);

  const loadWatchers = useCallback(async () => {
    const res = await fetch('/api/watchers');
    const data = await res.json().catch(() => ({}));
    if (data.ok) setWatchers(data.watchers || []);
  }, []);

  const loadLeads = useCallback(async () => {
    const res = await fetch('/api/leads');
    const data = await res.json().catch(() => ({}));
    if (data.ok) setLeads(data.leads || []);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadAccount();
      void loadWatchers();
      void loadLeads();
    }, 0);
    return () => clearTimeout(id);
  }, [loadAccount, loadWatchers, loadLeads]);

  const handleSearch = async () => {
    setBanner(null);
    setSearching(true);
    setSelectedIds([]);
    try {
      const res = await fetch('/api/signals/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          roleQuery,
          descriptionQuery,
          industries,
          countries,
          workplaceType,
          postedWithinDays,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setBanner({ kind: 'err', text: data.error || 'Search failed.' });
      } else {
        setCompanies(data.companies || []);
        if (!data.companies?.length) {
          setBanner({
            kind: 'err',
            text: 'No matching hiring companies found. Try a broader role title, wider days window, or fewer industry filters.',
          });
        }
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSaveAlert = async () => {
    if (!planActive) {
      setUpgradeOpen(true);
      return;
    }
    setSavingAlert(true);
    setBanner(null);
    try {
      const res = await fetch('/api/watchers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: (roleQuery || descriptionQuery).trim(),
          mode,
          roleQuery,
          descriptionQuery,
          industries,
          countries,
          workplaceType,
          frequency: planConfig?.allowedFrequencies[0] || 'every_48h',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setBanner({ kind: 'err', text: data.error || 'Could not save Gmail alert.' });
      } else {
        setBanner({ kind: 'ok', text: `Gmail alert saved! We’ll notify ${notifyEmail} whenever new matches post.` });
        loadWatchers();
      }
    } finally {
      setSavingAlert(false);
    }
  };

  const handleEnrichSelected = async () => {
    if (!planActive) {
      setUpgradeOpen(true);
      return;
    }
    const chosen = companies.filter((c) => selectedIds.includes(c.id));
    if (!chosen.length) return;
    setEnriching(true);
    setBanner(null);
    try {
      const res = await fetch('/api/signals/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          limitPerCompany: 2,
          companies: chosen.map((c) => ({
            companyName: c.companyName,
            companyDomain: c.companyDomain,
            linkedinIndustry: c.linkedinIndustry,
            jobTitle: c.postings[0]?.title || '',
            jobUrl: c.postings[0]?.primaryUrl || '',
            matchedTerms: c.matchedTerms,
            jobExcerpt: c.postings[0]?.excerpts[0] || '',
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setBanner({ kind: 'err', text: data.error || 'Enrichment failed.' });
      } else {
        setBanner({
          kind: 'ok',
          text: `Unlocked ${data.contacts?.length || 0} decision-maker(s) and saved to your Leads tab!`,
        });
        setSelectedIds([]);
        loadAccount();
        loadLeads();
      }
    } finally {
      setEnriching(false);
    }
  };

  const exportCsv = () => {
    const headers = [
      'Decision Maker Name',
      'Title',
      'Email',
      'Phone',
      'LinkedIn URL',
      'Company Name',
      'Company Domain',
      'LinkedIn Industry',
      'Job Title',
      'Matched Keywords',
      'Job Excerpt',
      'Job URL',
    ];
    const lines = [
      headers.join(','),
      ...leads.map((l) =>
        [
          l.contact_name,
          l.contact_title,
          l.email,
          l.phone,
          l.linkedin_url,
          l.company_name,
          l.company_domain,
          l.linkedin_industry,
          l.job_title,
          (l.matched_terms || []).join('; '),
          l.job_excerpt,
          l.job_url,
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-signals-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyForAi = (l: EnrichedLeadRecord) => {
    const block = [
      `Decision Maker: ${l.contact_name} (${l.contact_title})`,
      `Company: ${l.company_name} (${l.linkedin_industry || 'N/A'})`,
      `Hiring For: ${l.job_title}`,
      `Matched Keywords: ${(l.matched_terms || []).join(', ')}`,
      `Job Excerpt: ${l.job_excerpt}`,
      `Email: ${l.email}`,
      `LinkedIn: ${l.linkedin_url}`,
    ].join('\n');
    navigator.clipboard?.writeText(block);
    setCopiedLeadId(l.id);
    setTimeout(() => setCopiedLeadId(null), 1800);
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace('/login');
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5]">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="text-base font-bold tracking-tight text-stone-900">Job Signals</span>
            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
              {planActive ? planConfig?.name : 'Free Preview'}
            </span>
            {profile && planActive && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                {profile.is_unlimited
                  ? `Unlimited* (${todayEnriched}/${profile.daily_enrichment_cap} today)`
                  : `${profile.enrichment_credits} credits left`}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CurrencySwitcher compact />
            {profile?.playbook_unlocked ? (
              <a
                href="/api/playbook/download"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                <FileText className="h-3.5 w-3.5 text-[#D90036]" />
                Download AI Prompts PDF
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setUpgradeOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#D90036] px-4 text-xs font-semibold text-white hover:bg-[#B3002C]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {pendingPaymentRef
                  ? `Pending Wise (${pendingPaymentRef})`
                  : `Activate Plan (${starterPrice} / ${proPrice})`}
              </button>
            )}

            {isAdmin && (
              <Link
                href="/admin/payments"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-stone-900 px-3.5 text-xs font-semibold text-white hover:bg-stone-800"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin Wise Queue
              </Link>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-4">
          {[
            { id: 'search' as const, label: 'Find Job Signals', icon: Search },
            { id: 'alerts' as const, label: `My Gmail Alerts (${watchers.length})`, icon: Bell },
            { id: 'leads' as const, label: `Saved Leads & CSV (${leads.length})`, icon: Users },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
                  active ? 'bg-stone-900 text-white' : 'bg-white text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {banner && (
          <div
            className={`mt-5 rounded-xl border px-4 py-3 text-sm font-medium ${
              banner.kind === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* TAB 1: SEARCH & ENRICH */}
        {tab === 'search' && (
          <div className="mt-6 space-y-6">
            <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-lg font-bold text-stone-900">Enter the exact job role you prefer</h1>
                <div className="inline-flex rounded-full bg-stone-100 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setMode('role')}
                    className={`rounded-full px-3 py-1 ${mode === 'role' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600'}`}
                  >
                    By Job Role
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('description')}
                    className={`rounded-full px-3 py-1 ${mode === 'description' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600'}`}
                  >
                    By Tool / Skill in JD
                  </button>
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {mode === 'role' ? (
                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Job Role(s) — manual entry (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={roleQuery}
                      onChange={(e) => setRoleQuery(e.target.value)}
                      placeholder="e.g. Executive Assistant, Real Estate VA, Bookkeeper"
                      className="mt-1.5 h-10 w-full rounded-xl border border-stone-300 px-3 text-sm outline-none focus:border-stone-900"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {QUICK_ROLES.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRoleQuery(r)}
                          className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-[11px] font-medium text-stone-600 hover:border-stone-400 hover:text-stone-900"
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-stone-700">
                      Tools or Skills mentioned in job description (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={descriptionQuery}
                      onChange={(e) => setDescriptionQuery(e.target.value)}
                      placeholder="e.g. GoHighLevel, Klaviyo, QuickBooks, Notion"
                      className="mt-1.5 h-10 w-full rounded-xl border border-stone-300 px-3 text-sm outline-none focus:border-stone-900"
                    />
                  </div>
                )}

                <IndustryMultiSelect
                  selected={industries}
                  onChange={setIndustries}
                  maxAllowed={planConfig?.maxIndustriesPerWatcher || 2}
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-stone-100 pt-4">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-stone-600">Countries:</span>
                  {COUNTRIES.map((c) => {
                    const on = countries.includes(c.code);
                    return (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() =>
                          setCountries(on ? countries.filter((x) => x !== c.code) : [...countries, c.code])
                        }
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          on ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>

                <select
                  value={workplaceType}
                  onChange={(e) => setWorkplaceType(e.target.value as 'any' | 'remote' | 'hybrid' | 'onsite')}
                  className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-800"
                >
                  <option value="any">Any Workplace</option>
                  <option value="remote">Remote Only</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="onsite">On-site</option>
                </select>

                <select
                  value={postedWithinDays}
                  onChange={(e) => setPostedWithinDays(Number(e.target.value))}
                  className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-800"
                >
                  <option value={7}>Last 7 days</option>
                  <option value={14}>Last 14 days</option>
                  <option value={30}>Last 30 days</option>
                </select>

                <div className="ml-auto flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSaveAlert}
                    disabled={savingAlert}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50"
                  >
                    <Bell className="h-3.5 w-3.5 text-[#D90036]" />
                    {savingAlert ? 'Saving...' : 'Save as Gmail Alert'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSearch}
                    disabled={searching}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#D90036] px-5 text-xs font-semibold text-white hover:bg-[#B3002C] disabled:opacity-50"
                  >
                    <Search className="h-3.5 w-3.5" />
                    {searching ? 'Searching...' : 'Find Hiring Signals'}
                  </button>
                </div>
              </div>
            </div>

            {/* Results */}
            {companies.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-stone-700">
                    {companies.length} hiring companies found ({selectedIds.length} selected)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds(selectedIds.length === companies.length ? [] : companies.map((c) => c.id))
                      }
                      className="rounded-full border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                    >
                      {selectedIds.length === companies.length ? 'Clear All' : 'Select All'}
                    </button>
                    <button
                      type="button"
                      disabled={!selectedIds.length || enriching}
                      onClick={handleEnrichSelected}
                      className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40"
                    >
                      <Users className="h-3.5 w-3.5" />
                      {enriching ? 'Enriching...' : `Enrich Decision-Makers (${selectedIds.length})`}
                    </button>
                  </div>
                </div>

                <div className="grid gap-3">
                  {companies.map((c) => {
                    const checked = selectedIds.includes(c.id);
                    const topJob = c.postings[0];
                    return (
                      <div
                        key={c.id}
                        onClick={() =>
                          setSelectedIds(checked ? selectedIds.filter((id) => id !== c.id) : [...selectedIds, c.id])
                        }
                        className={`cursor-pointer rounded-xl border bg-white p-4 transition ${
                          checked ? 'border-stone-900 ring-1 ring-stone-900' : 'border-stone-200 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Building2 className="h-4 w-4 text-stone-400" />
                              <span className="font-bold text-stone-900">{c.companyName}</span>
                              {c.linkedinIndustry && (
                                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-700">
                                  {c.linkedinIndustry}
                                </span>
                              )}
                              {c.companyDomain && (
                                <span className="text-xs text-stone-500">{c.companyDomain}</span>
                              )}
                            </div>
                            {topJob && (
                              <div className="mt-1.5 text-sm font-semibold text-[#D90036]">
                                {topJob.title}
                                {topJob.location ? ` · ${topJob.location}` : ''}
                                {topJob.postedAt ? ` · ${topJob.postedAt}` : ''}
                              </div>
                            )}
                            {topJob?.excerpts?.[0] && (
                              <p className="mt-1.5 text-xs leading-5 text-stone-600">{topJob.excerpts[0]}</p>
                            )}
                          </div>
                          {topJob?.primaryUrl && (
                            <a
                              href={topJob.primaryUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stone-200 px-3 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100"
                            >
                              Job Post <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: GMAIL ALERTS */}
        {tab === 'alerts' && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5">
              <div className="flex-1 min-w-[240px]">
                <label className="block text-xs font-semibold text-stone-700">
                  Gmail address receiving automated hiring alerts
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="email"
                    value={notifyEmail}
                    onChange={(e) => setNotifyEmail(e.target.value)}
                    className="h-10 flex-1 rounded-xl border border-stone-300 px-3 text-sm outline-none focus:border-stone-900"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/me', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ notifyEmail }),
                      });
                      const d = await res.json();
                      setBanner(d.ok ? { kind: 'ok', text: 'Notification Gmail updated.' } : { kind: 'err', text: d.error });
                    }}
                    className="h-10 rounded-full bg-stone-900 px-4 text-xs font-semibold text-white hover:bg-stone-800"
                  >
                    Save Gmail
                  </button>
                </div>
              </div>
              <div className="text-xs text-stone-500">
                Active alerts: <strong>{watchers.filter((w) => w.is_active).length}</strong> / {planConfig?.maxWatchers || 0}
              </div>
            </div>

            {watchers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
                No saved Gmail alerts yet. Run a search in <strong>Find Job Signals</strong> and click{' '}
                <strong>Save as Gmail Alert</strong>.
              </div>
            ) : (
              <div className="grid gap-3">
                {watchers.map((w) => (
                  <div key={w.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white p-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-stone-900">{w.name}</span>
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                          {w.frequency === 'daily' ? 'Daily Gmail' : w.frequency === 'every_48h' ? 'Every 48h' : 'Weekly'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            w.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-500'
                          }`}
                        >
                          {w.is_active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-stone-500">
                        Countries: {(w.countries || []).join(', ') || 'Global'} · Workplace: {w.workplace_type}
                        {w.industries?.length ? ` · Industries: ${w.industries.join(', ')}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/watchers/${w.id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ isActive: !w.is_active }),
                          });
                          loadWatchers();
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-300 px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                      >
                        {w.is_active ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        {w.is_active ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/watchers/${w.id}`, { method: 'DELETE' });
                          loadWatchers();
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SAVED LEADS & CSV */}
        {tab === 'leads' && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-stone-700">{leads.length} unlocked decision-makers</div>
              <button
                type="button"
                disabled={!leads.length}
                onClick={exportCsv}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-stone-900 px-5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Export All to CSV
              </button>
            </div>

            {leads.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
                No enriched leads yet. Select hiring companies in <strong>Find Job Signals</strong> and click{' '}
                <strong>Enrich Decision-Makers</strong>.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
                <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                      <th className="px-4 py-3">Decision Maker</th>
                      <th className="px-4 py-3">Company &amp; Industry</th>
                      <th className="px-4 py-3">Hiring Signal</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {leads.map((l) => (
                      <tr key={l.id} className="align-top">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-stone-900">{l.contact_name || '—'}</div>
                          <div className="text-xs text-stone-500">{l.contact_title}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-stone-900">{l.company_name}</div>
                          {l.linkedin_industry && <div className="text-xs text-stone-500">{l.linkedin_industry}</div>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#D90036]">{l.job_title}</div>
                          {l.job_excerpt && (
                            <div className="mt-0.5 max-w-xs truncate text-xs text-stone-500">{l.job_excerpt}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {l.email && (
                            <div className="flex items-center gap-1 font-medium text-stone-800">
                              <Mail className="h-3 w-3 text-stone-400" /> {l.email}
                            </div>
                          )}
                          {l.linkedin_url && (
                            <a
                              href={l.linkedin_url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-0.5 inline-flex items-center gap-1 text-stone-500 underline hover:text-stone-900"
                            >
                              LinkedIn <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {planConfig?.copyForAi && (
                              <button
                                type="button"
                                onClick={() => copyForAi(l)}
                                className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                              >
                                {copiedLeadId === l.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-700" /> Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" /> Copy for AI
                                  </>
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await fetch(`/api/leads?id=${encodeURIComponent(l.id)}`, { method: 'DELETE' });
                                loadLeads();
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      <WiseUpgradeModal
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        onSubmitted={() => {
          loadAccount();
        }}
      />
    </div>
  );
}

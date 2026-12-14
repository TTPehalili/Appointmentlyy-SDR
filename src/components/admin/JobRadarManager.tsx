'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  Mail,
  Phone,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  PageHeader,
  SearchInput,
  SegmentedControl,
  StatusDot,
} from '@/components/ui';
import LinkedinIcon from '@/components/icons/LinkedinIcon';
import { getStoredContacts, saveStoredContacts, type ContactRecord } from '@/lib/leadStore';
import type {
  GetLeadsUsageSummary,
  JobSignalCompanyGroup,
  JobSignalMode,
  JobsFairUseSummary,
  PulledDecisionMaker,
} from '@/lib/server/leadData/getleadsJobs';

const COUNTRY_OPTIONS = [
  { code: 'US', label: 'United States' },
  { code: 'AU', label: 'Australia' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'CA', label: 'Canada' },
  { code: 'PH', label: 'Philippines' },
] as const;

const PRESETS: Array<{
  label: string;
  mode: JobSignalMode;
  roleQuery?: string;
  descriptionQuery?: string;
  targetTitles?: string;
}> = [
  {
    label: 'Business Development Manager',
    mode: 'role',
    roleQuery: 'Business Development Manager',
    descriptionQuery: '',
    targetTitles: 'VP Sales, Head of Sales, CRO, Chief Revenue Officer, Founder, CEO',
  },
  {
    label: 'SDR / Appointment Setter',
    mode: 'role',
    roleQuery: 'SDR, Sales Development Representative',
    descriptionQuery: '',
    targetTitles: 'VP Sales, Head of Sales, Director of Sales Development, CRO, Founder',
  },
  {
    label: 'Apollo / ZoomInfo / Lusha',
    mode: 'description',
    roleQuery: '',
    descriptionQuery: 'apollo.io, zoominfo, lusha',
    targetTitles: 'VP Sales, Head of Sales, RevOps, Head of Growth, Founder',
  },
  {
    label: 'HubSpot / Salesforce',
    mode: 'description',
    roleQuery: '',
    descriptionQuery: 'hubspot, salesforce',
    targetTitles: 'VP Sales, Head of RevOps, Sales Operations, CRO',
  },
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function HighlightedExcerpt({ text, terms }: { text: string; terms: string[] }) {
  const cleanTerms = terms.map((t) => t.trim()).filter((t) => t.length >= 2);
  if (!cleanTerms.length) return <span>{text}</span>;
  const re = new RegExp(`(${cleanTerms.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <mark
            key={idx}
            className="rounded-xs bg-brand-subtle px-1 py-0.5 font-medium text-brand-text"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

function csvCell(v: string | undefined): string {
  const s = (v || '').replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export default function JobRadarManager() {
  // Usage / status
  const [usage, setUsage] = useState<GetLeadsUsageSummary | null>(null);
  const [jobsFairUse, setJobsFairUse] = useState<JobsFairUseSummary | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Step 01 — Search trigger state
  const [mode, setMode] = useState<JobSignalMode>('role');
  const [roleQuery, setRoleQuery] = useState('Business Development Manager');
  const [descriptionQuery, setDescriptionQuery] = useState('');
  const [companyListInput, setCompanyListInput] = useState('');
  const [countries, setCountries] = useState<string[]>(['US', 'AU', 'GB', 'CA', 'PH']);
  const [linkedinOnly, setLinkedinOnly] = useState(true);
  const [workplaceType, setWorkplaceType] = useState<'any' | 'remote' | 'hybrid' | 'onsite'>('any');
  const [postedWithinDays, setPostedWithinDays] = useState<number>(30);
  const [isSearching, setIsSearching] = useState(false);

  // Step 02 — Qualify accounts state
  const [companies, setCompanies] = useState<JobSignalCompanyGroup[]>([]);
  const [totalMatchingPostings, setTotalMatchingPostings] = useState<number>(0);
  const [nextOffset, setNextOffset] = useState<number>(0);
  const [hasMoreCompanies, setHasMoreCompanies] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [filterText, setFilterText] = useState('');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [qualifiedIds, setQualifiedIds] = useState<Set<string>>(new Set());
  const [expandedCompanyIds, setExpandedCompanyIds] = useState<Set<string>>(new Set());
  const [expandedDescIds, setExpandedDescIds] = useState<Set<string>>(new Set());

  // Step 03 — Pull decision-makers & Review state
  const [targetTitles, setTargetTitles] = useState(
    'VP Sales, Head of Sales, CRO, Chief Revenue Officer, Founder, CEO',
  );
  const [limitPerCompanyInput, setLimitPerCompanyInput] = useState<string>('2');
  const [maxTotalLeadsInput, setMaxTotalLeadsInput] = useState<string>('10');
  const [requirePhone, setRequirePhone] = useState(false);
  const [isPullingPeople, setIsPullingPeople] = useState(false);
  const [pullingCompanyId, setPullingCompanyId] = useState<string | null>(null);
  const [pullFeedback, setPullFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [pulledContacts, setPulledContacts] = useState<PulledDecisionMaker[]>([]);
  const [selectedContactIds, setSelectedContactIds] = useState<Set<string>>(new Set());
  const [pushedContactIds, setPushedContactIds] = useState<Set<string>>(new Set());
  const [actionToast, setActionToast] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/job-radar', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.usage) setUsage(data.usage);
        if (data?.configured === false) {
          setStatusError(data.error || 'GetLeads API key is not configured.');
        }
      })
      .catch(() => {
        // Non-blocking status check
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleCountry = (code: string) => {
    setCountries((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setMode(preset.mode);
    setRoleQuery(preset.roleQuery ?? '');
    setDescriptionQuery(preset.descriptionQuery ?? '');
    if (preset.targetTitles !== undefined) setTargetTitles(preset.targetTitles);
  };

  const executeSearch = async (append: boolean) => {
    if (append) setIsLoadingMore(true);
    else setIsSearching(true);
    setStatusError(null);
    if (!append) setWarnings([]);

    try {
      const parsedCompanies = companyListInput
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch('/api/admin/job-radar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          roleQuery: roleQuery.trim() || undefined,
          descriptionQuery: descriptionQuery.trim() || undefined,
          companies: mode === 'enrich' ? parsedCompanies : undefined,
          countries,
          linkedinOnly,
          workplaceType,
          postedWithinDays,
          offset: append ? nextOffset : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setStatusError(data.error || 'Could not search job postings.');
        return;
      }

      const found: JobSignalCompanyGroup[] = Array.isArray(data.companies) ? data.companies : [];
      setTotalMatchingPostings(Number(data.totalMatchingPostings || 0));
      setNextOffset(Number(data.nextOffset || 0));
      setHasMoreCompanies(Boolean(data.hasMore));
      setJobsFairUse(data.jobsFairUse || null);
      setWarnings((prev) =>
        append
          ? Array.from(new Set([...prev, ...(Array.isArray(data.warnings) ? data.warnings : [])]))
          : Array.isArray(data.warnings)
            ? data.warnings
            : [],
      );
      setHasSearched(true);

      if (append) {
        setCompanies((prev) => {
          const map = new Map(prev.map((c) => [c.id, { ...c, postings: [...c.postings], matchedTerms: [...c.matchedTerms], countries: [...c.countries] }]));
          for (const co of found) {
            const existing = map.get(co.id);
            if (!existing) {
              map.set(co.id, co);
            } else {
              const seenPostIds = new Set(existing.postings.map((p) => p.id));
              for (const p of co.postings) {
                if (!seenPostIds.has(p.id)) existing.postings.push(p);
              }
              existing.openRoleCount = existing.postings.length;
              for (const t of co.matchedTerms) {
                if (!existing.matchedTerms.includes(t)) existing.matchedTerms.push(t);
              }
              for (const c of co.countries) {
                if (!existing.countries.includes(c)) existing.countries.push(c);
              }
            }
          }
          return Array.from(map.values());
        });
      } else {
        setCompanies(found);
        setQualifiedIds(new Set());
        setShowSelectedOnly(false);
        setExpandedCompanyIds(new Set(found.slice(0, 3).map((c) => c.id)));
        setExpandedDescIds(new Set());
      }
    } catch {
      setStatusError('Network error while searching job postings.');
    } finally {
      setIsSearching(false);
      setIsLoadingMore(false);
    }
  };

  const runSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await executeSearch(false);
  };

  const filteredCompanies = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return companies.filter((c) => {
      if (showSelectedOnly && !qualifiedIds.has(c.id)) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.companyDomain.toLowerCase().includes(q) ||
        c.matchedTerms.some((t) => t.toLowerCase().includes(q)) ||
        c.postings.some(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.location.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q),
        )
      );
    });
  }, [companies, filterText, showSelectedOnly, qualifiedIds]);

  const toggleQualified = (id: string) => {
    setQualifiedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpandCompany = (id: string) => {
    setExpandedCompanyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpandDesc = (postingId: string) => {
    setExpandedDescIds((prev) => {
      const next = new Set(prev);
      if (next.has(postingId)) next.delete(postingId);
      else next.add(postingId);
      return next;
    });
  };

  const pullPeople = async (targetCompanies: JobSignalCompanyGroup[], fromCompanyRow = false) => {
    if (!targetCompanies.length) return;
    setIsPullingPeople(true);
    setPullingCompanyId(fromCompanyRow && targetCompanies.length === 1 ? targetCompanies[0].id : null);
    setStatusError(null);
    setPullFeedback({
      tone: 'info',
      message: `Looking up decision-makers for ${targetCompanies.map((c) => c.companyName).slice(0, 3).join(', ')}${targetCompanies.length > 3 ? ` +${targetCompanies.length - 3} more` : ''}…`,
    });

    try {
      const parsedPerCo = Math.min(Math.max(Math.floor(Number(limitPerCompanyInput) || 2), 1), 25);
      const parsedTotalRaw = maxTotalLeadsInput.trim() ? Math.floor(Number(maxTotalLeadsInput)) : NaN;
      const parsedTotal =
        Number.isFinite(parsedTotalRaw) && parsedTotalRaw > 0
          ? Math.min(parsedTotalRaw, 500)
          : undefined;

      const res = await fetch('/api/admin/job-radar/decision-makers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companies: targetCompanies.map((c) => ({
            companyId: c.id,
            companyName: c.companyName,
            companyDomain: c.companyDomain || undefined,
            companyLinkedinUrl: c.companyLinkedinUrl || undefined,
            jobTitle: c.postings[0]?.title || '',
            linkedinJobUrl: c.postings[0]?.primaryUrl || '',
            matchedTerms: c.matchedTerms,
          })),
          targetTitles: targetTitles.trim() || undefined,
          limitPerCompany: parsedPerCo,
          maxTotalContacts: fromCompanyRow && targetCompanies.length === 1 ? parsedPerCo : parsedTotal,
          requirePhone,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        const errMsg = data.error || 'Could not pull decision-makers.';
        setStatusError(errMsg);
        setPullFeedback({ tone: 'error', message: errMsg });
        return;
      }

      const incoming: PulledDecisionMaker[] = Array.isArray(data.contacts) ? data.contacts : [];
      if (data.usage) setUsage(data.usage);
      if (Array.isArray(data.warnings) && data.warnings.length) {
        setWarnings((prev) => Array.from(new Set([...prev, ...data.warnings])));
      }

      if (!incoming.length) {
        const names = targetCompanies.map((c) => c.companyName).join(', ');
        const missingDomain = targetCompanies.every((c) => !c.companyDomain && !c.companyLinkedinUrl);
        const msg = `No verified decision-makers found in GetLeads for ${names} (0 credits used).${
          missingDomain
            ? ' This job post had no website domain attached — try selecting a company with a website domain or clearing Target titles.'
            : ' Try clearing Target titles or unchecking Phone.'
        }`;
        setPullFeedback({ tone: 'info', message: msg });
        return;
      }

      setPulledContacts((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const merged = [...incoming.filter((c) => !existingIds.has(c.id)), ...prev];
        return merged;
      });
      setSelectedContactIds((prev) => {
        const next = new Set(prev);
        for (const c of incoming) next.add(c.id);
        return next;
      });
      setPullFeedback({
        tone: 'success',
        message: `Pulled ${incoming.length} decision-maker${incoming.length === 1 ? '' : 's'} (${incoming.length} ${incoming.length === 1 ? 'credit' : 'credits'} used). Review below before pushing to Dialer or exporting CSV.`,
      });
    } catch {
      const errMsg = 'Network error while pulling decision-makers.';
      setStatusError(errMsg);
      setPullFeedback({ tone: 'error', message: errMsg });
    } finally {
      setIsPullingPeople(false);
      setPullingCompanyId(null);
    }
  };

  const qualifiedCompanies = useMemo(
    () => companies.filter((c) => qualifiedIds.has(c.id)),
    [companies, qualifiedIds],
  );

  const estimatedMaxCredits = useMemo(() => {
    const perCo = Math.min(Math.max(Math.floor(Number(limitPerCompanyInput) || 2), 1), 25);
    const raw = qualifiedCompanies.length * perCo;
    const totalCap = maxTotalLeadsInput.trim() ? Math.floor(Number(maxTotalLeadsInput)) : NaN;
    if (Number.isFinite(totalCap) && totalCap > 0) return Math.min(raw, totalCap);
    return raw;
  }, [qualifiedCompanies.length, limitPerCompanyInput, maxTotalLeadsInput]);

  const selectedContacts = useMemo(
    () => pulledContacts.filter((c) => selectedContactIds.has(c.id)),
    [pulledContacts, selectedContactIds],
  );

  const toggleContactSelected = (id: string) => {
    setSelectedContactIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePushSelectedToDialer = () => {
    if (!selectedContacts.length) return;
    try {
      const existing = getStoredContacts();
      const now = new Date();
      const stamp = `${now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} • ${now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;

      const newLeads: ContactRecord[] = selectedContacts.map((c, idx) => {
        const triggerLabel = c.signalMatchedTerms.length
          ? c.signalMatchedTerms.join(', ')
          : c.signalJobTitle || 'Hiring Signal';
        return {
          id: `job_sig_${Date.now()}_${idx}`,
          name: c.name,
          company: c.company || c.signalCompanyName,
          title: c.title || 'Decision Maker',
          department: c.department || 'Sales & Leadership',
          email: c.email || '',
          phone: c.phone || '',
          headcount: c.headcount || '',
          website: c.website || (c.companyDomain ? `https://${c.companyDomain}` : ''),
          linkedinUrl: c.linkedinUrl || '',
          assignedRep: 'Emil Halili',
          tenantId: 'APPOINTMENTLYY',
          folderId: 'folder_job_signals',
          folderName: `Job Signals: ${triggerLabel.slice(0, 42)}`,
          industry: c.industry || '',
          location: c.location || '',
          status: 'New Lead',
          dealValue: 9500,
          cadenceDay: 0,
          touchNumber: 0,
          leadNotes: `Job Post Signal: ${c.signalCompanyName} is hiring "${c.signalJobTitle}". Matched trigger: ${triggerLabel}.${c.signalJobUrl ? ` Source: ${c.signalJobUrl}` : ''}`,
          footprint: [
            {
              id: `fp_${Date.now()}_${idx}`,
              timestamp: stamp,
              isoDate: now.toISOString(),
              type: 'status',
              title: 'Captured from Job Post Signals',
              summary: `Company hiring "${c.signalJobTitle}" (${triggerLabel}). Decision-maker: ${c.name} (${c.title}).`,
              repName: 'Emil Halili',
            },
          ],
        };
      });

      saveStoredContacts([...newLeads, ...existing]);
      setPushedContactIds((prev) => {
        const next = new Set(prev);
        for (const c of selectedContacts) next.add(c.id);
        return next;
      });
      setActionToast(
        `Pushed ${newLeads.length} decision-maker${newLeads.length === 1 ? '' : 's'} to Leads & Dialer.`,
      );
      setTimeout(() => setActionToast(null), 5000);
    } catch {
      setStatusError('Could not save selected contacts to Leads.');
    }
  };

  const handleExportCsv = () => {
    if (!selectedContacts.length) return;
    const headers = [
      'Name',
      'Title',
      'Company',
      'Company Domain',
      'Work Email',
      'Email Verified',
      'Phone',
      'LinkedIn URL',
      'Location',
      'Matched Job Title',
      'Matched Signal',
      'Job Post URL',
    ];
    const rows = selectedContacts.map((c) =>
      [
        c.name,
        c.title,
        c.company || c.signalCompanyName,
        c.companyDomain,
        c.email,
        c.emailVerified ? 'Yes' : 'No',
        c.phone,
        c.linkedinUrl,
        c.location,
        c.signalJobTitle,
        c.signalMatchedTerms.join('; '),
        c.signalJobUrl,
      ]
        .map(csvCell)
        .join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-signals-decision-makers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Job post signals"
        description="Find the company hiring, qualify the job post and excerpt, then pull decision-makers to review before exporting."
        secondaryActions={
          <div className="flex flex-wrap items-center gap-3 text-small text-fg-secondary">
            {usage?.creditsRemaining !== null && usage?.creditsRemaining !== undefined && (
              <span className="rounded-sm border border-line bg-surface px-2.5 py-1 tabular-nums">
                Contact credits: <strong className="text-fg">{usage.creditsRemaining.toLocaleString('en-US')}</strong>
              </span>
            )}
            {jobsFairUse && (
              <span className="rounded-sm border border-line bg-surface px-2.5 py-1 tabular-nums">
                Jobs budget: <strong className="text-fg">{jobsFairUse.dailyRemaining.toLocaleString('en-US')}</strong>/day
              </span>
            )}
            <span className="text-fg-tertiary">Super Admin only</span>
          </div>
        }
      />

      {/* 3-Step Workflow Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-line bg-surface p-3.5">
          <div className="flex items-center justify-between text-caption uppercase tracking-wide text-brand-text">
            <span>01 · Search the hiring signal</span>
            <Search className="h-3.5 w-3.5" />
          </div>
          <p className="mt-1 text-small text-fg-secondary">
            Trigger by open role, tool mention in job descriptions, or enrich a company list. Uses the separate Jobs budget (0 contact credits).
          </p>
        </div>

        <div className="rounded-lg border border-line bg-surface p-3.5">
          <div className="flex items-center justify-between text-caption uppercase tracking-wide text-brand-text">
            <span>02 · Qualify the account</span>
            <FileText className="h-3.5 w-3.5" />
          </div>
          <p className="mt-1 text-small text-fg-secondary">
            Inspect the highlighted excerpt, full job description, and LinkedIn post. Check accounts that fit before pulling people.
          </p>
        </div>

        <div className="rounded-lg border border-line bg-surface p-3.5">
          <div className="flex items-center justify-between text-caption uppercase tracking-wide text-brand-text">
            <span>03 · Pull the people</span>
            <Users className="h-3.5 w-3.5" />
          </div>
          <p className="mt-1 text-small text-fg-secondary">
            Pull decision-makers for qualified companies (1 credit/contact) and review them before pushing to Dialer or exporting CSV.
          </p>
        </div>
      </div>

      {/* Step 01: Search Card */}
      <Card className="p-5">
        <form onSubmit={runSearch} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              label="Signal type"
              size="sm"
              value={mode}
              onChange={(v) => setMode(v as JobSignalMode)}
              items={[
                { value: 'role', label: '01 · Role signal' },
                { value: 'description', label: '02 · Description / tool signal' },
                { value: 'enrich', label: '03 · Enrich company list' },
              ]}
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-caption text-fg-tertiary">Presets:</span>
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="focus-ring rounded-sm border border-line bg-subtle px-2 py-1 text-caption text-fg-secondary transition-colors hover:border-line-strong hover:text-fg"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mode-specific inputs */}
          {mode === 'role' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-caption font-medium text-fg-secondary">
                  Open role title(s) <span className="text-fg-tertiary">(comma-separated for OR)</span>
                </label>
                <input
                  type="text"
                  value={roleQuery}
                  onChange={(e) => setRoleQuery(e.target.value)}
                  placeholder="e.g. Business Development Manager, SDR"
                  className="focus-ring h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-body text-fg placeholder:text-fg-disabled"
                />
              </div>
              <div>
                <label className="mb-1 block text-caption font-medium text-fg-secondary">
                  Optional description keyword <span className="text-fg-tertiary">(narrow postings)</span>
                </label>
                <input
                  type="text"
                  value={descriptionQuery}
                  onChange={(e) => setDescriptionQuery(e.target.value)}
                  placeholder="e.g. outbound, B2B, cold calling"
                  className="focus-ring h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-body text-fg placeholder:text-fg-disabled"
                />
              </div>
            </div>
          )}

          {mode === 'description' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-caption font-medium text-fg-secondary">
                  Tool or keyword mentioned in job description <span className="text-fg-tertiary">(comma-separated)</span>
                </label>
                <input
                  type="text"
                  value={descriptionQuery}
                  onChange={(e) => setDescriptionQuery(e.target.value)}
                  placeholder="e.g. apollo.io, zoominfo, lusha"
                  className="focus-ring h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-body text-fg placeholder:text-fg-disabled"
                />
              </div>
              <div>
                <label className="mb-1 block text-caption font-medium text-fg-secondary">
                  Optional role title filter
                </label>
                <input
                  type="text"
                  value={roleQuery}
                  onChange={(e) => setRoleQuery(e.target.value)}
                  placeholder="Leave blank for any role, or e.g. Sales"
                  className="focus-ring h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-body text-fg placeholder:text-fg-disabled"
                />
              </div>
            </div>
          )}

          {mode === 'enrich' && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-caption font-medium text-fg-secondary">
                  Company domains or LinkedIn slugs <span className="text-fg-tertiary">(up to 50, comma or newline separated)</span>
                </label>
                <textarea
                  rows={3}
                  value={companyListInput}
                  onChange={(e) => setCompanyListInput(e.target.value)}
                  placeholder={'acme.com\nstripe.com\nthe-home-depot'}
                  className="focus-ring w-full rounded-sm border border-line-strong bg-surface p-2.5 text-body text-fg placeholder:text-fg-disabled"
                />
              </div>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-caption font-medium text-fg-secondary">
                    Optional role title filter
                  </label>
                  <input
                    type="text"
                    value={roleQuery}
                    onChange={(e) => setRoleQuery(e.target.value)}
                    placeholder="e.g. Business Development Manager"
                    className="focus-ring h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-body text-fg placeholder:text-fg-disabled"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-caption font-medium text-fg-secondary">
                    Optional description keyword
                  </label>
                  <input
                    type="text"
                    value={descriptionQuery}
                    onChange={(e) => setDescriptionQuery(e.target.value)}
                    placeholder="e.g. apollo.io"
                    className="focus-ring h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-body text-fg placeholder:text-fg-disabled"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Filters row */}
          {mode !== 'enrich' && (
            <div className="flex flex-wrap items-center gap-4 border-t border-line pt-3">
              {/* Countries */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-caption text-fg-tertiary">Countries:</span>
                {COUNTRY_OPTIONS.map((c) => {
                  const active = countries.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => toggleCountry(c.code)}
                      className={`focus-ring rounded-sm border px-2 py-1 text-caption transition-colors ${
                        active
                          ? 'border-brand bg-brand-subtle font-medium text-brand-text'
                          : 'border-line bg-surface text-fg-secondary hover:border-line-strong'
                      }`}
                    >
                      {c.code}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setCountries([])}
                  className={`focus-ring rounded-sm border px-2 py-1 text-caption transition-colors ${
                    countries.length === 0
                      ? 'border-brand bg-brand-subtle font-medium text-brand-text'
                      : 'border-line bg-surface text-fg-secondary hover:border-line-strong'
                  }`}
                >
                  Global
                </button>
              </div>

              {/* LinkedIn source toggle */}
              <label className="inline-flex cursor-pointer items-center gap-2 text-small text-fg">
                <input
                  type="checkbox"
                  checked={linkedinOnly}
                  onChange={(e) => setLinkedinOnly(e.target.checked)}
                  className="h-4 w-4 rounded-xs border-line-strong"
                />
                <span className="inline-flex items-center gap-1">
                  <LinkedinIcon className="h-3.5 w-3.5" />
                  LinkedIn job posts only
                </span>
              </label>

              {/* Workplace */}
              <div className="flex items-center gap-1.5 text-small">
                <span className="text-caption text-fg-tertiary">Workplace:</span>
                <select
                  value={workplaceType}
                  onChange={(e) =>
                    setWorkplaceType(e.target.value as 'any' | 'remote' | 'hybrid' | 'onsite')
                  }
                  className="focus-ring h-8 rounded-sm border border-line-strong bg-surface px-2 text-small text-fg"
                >
                  <option value="any">Any</option>
                  <option value="remote">Remote</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="onsite">Onsite</option>
                </select>
              </div>

              {/* Posted window */}
              <div className="flex items-center gap-1.5 text-small">
                <span className="text-caption text-fg-tertiary">Posted:</span>
                <select
                  value={postedWithinDays}
                  onChange={(e) => setPostedWithinDays(Number(e.target.value))}
                  className="focus-ring h-8 rounded-sm border border-line-strong bg-surface px-2 text-small text-fg"
                >
                  <option value={7}>Last 7 days</option>
                  <option value={14}>Last 14 days</option>
                  <option value={30}>Last 30 days</option>
                  <option value={0}>Any open post</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-caption text-fg-tertiary">
              Step 01 searches real open postings and groups them by company (0 contact credits).
            </span>
            <Button
              type="submit"
              variant="brand"
              disabled={isSearching}
              icon={<Search className={isSearching ? 'animate-pulse' : ''} />}
            >
              {isSearching ? 'Searching job posts…' : 'Search hiring signals'}
            </Button>
          </div>
        </form>
      </Card>

      {statusError && (
        <div className="flex items-center gap-2 rounded-lg border border-danger-fg/30 bg-danger-bg p-3 text-small text-danger-fg">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="space-y-1 rounded-lg border border-warning-fg/30 bg-warning-bg p-3 text-small text-warning-fg">
          {warnings.map((w, i) => (
            <div key={i}>{w}</div>
          ))}
        </div>
      )}

      {actionToast && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-success-fg/20 bg-success-bg p-3 text-small text-success-fg">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{actionToast}</span>
          </div>
          <Link
            href="/dialer"
            className="focus-ring shrink-0 rounded-sm text-small font-medium text-success-fg underline underline-offset-2"
          >
            Open dialer &rarr;
          </Link>
        </div>
      )}

      {/* Step 02: Qualify Accounts */}
      {hasSearched && (
        <Card className="overflow-hidden">
          <div className="flex flex-col justify-between gap-3 border-b border-line p-4 lg:flex-row lg:items-center">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-brand-text" />
                <h2 className="text-h3 text-fg">02 · Qualify hiring companies</h2>
              </div>
              <StatusDot
                tone={companies.length > 0 ? 'success' : 'neutral'}
                label={
                  <span className="text-small text-fg-secondary">
                    <strong className="tabular-nums text-fg">{filteredCompanies.length}</strong> companies
                    {totalMatchingPostings > 0 && (
                      <> · <span className="tabular-nums">{totalMatchingPostings.toLocaleString('en-US')}</span> total open matches</>
                    )}
                  </span>
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="w-60">
                <SearchInput
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filter companies or excerpts…"
                />
              </div>
              <Button
                size="sm"
                variant={showSelectedOnly ? 'brand' : 'secondary'}
                onClick={() => setShowSelectedOnly((v) => !v)}
                disabled={qualifiedIds.size === 0 && !showSelectedOnly}
              >
                Selected ({qualifiedIds.size})
              </Button>
              {qualifiedIds.size > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setQualifiedIds(new Set());
                    setShowSelectedOnly(false);
                  }}
                >
                  Clear
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setQualifiedIds(
                    qualifiedIds.size === filteredCompanies.length
                      ? new Set()
                      : new Set(filteredCompanies.map((c) => c.id)),
                  )
                }
                disabled={filteredCompanies.length === 0}
              >
                {qualifiedIds.size === filteredCompanies.length && filteredCompanies.length > 0
                  ? 'Unselect all'
                  : 'Select all'}
              </Button>
            </div>
          </div>

          {mode === 'description' && companies.length > 0 && (
            <div className="border-b border-line bg-subtle px-4 py-2 text-caption text-fg-secondary">
              <strong>Context check:</strong> A tool mention in a job description is context to inspect, not proof that the company uses it. Review the excerpt and LinkedIn posting before qualifying.
            </div>
          )}

          {filteredCompanies.length === 0 ? (
            <div className="p-10 text-center text-small text-fg-secondary">
              No matching open job postings found for those filters. Try broadening the role keyword, countries, or unchecking &ldquo;LinkedIn job posts only&rdquo;.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {filteredCompanies.map((co) => {
                const isQualified = qualifiedIds.has(co.id);
                const isExpanded = expandedCompanyIds.has(co.id);
                const isPullingThis = isPullingPeople && pullingCompanyId === co.id;

                return (
                  <div
                    key={co.id}
                    className={`p-4 transition-colors ${isQualified ? 'bg-brand-subtle/20' : 'hover:bg-subtle/50'}`}
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isQualified}
                          onChange={() => toggleQualified(co.id)}
                          aria-label={`Qualify ${co.companyName}`}
                          className="mt-1 h-4 w-4 rounded-xs border-line-strong"
                        />
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span className="text-body-strong text-fg">{co.companyName}</span>
                            {co.companyDomain && (
                              <a
                                href={`https://${co.companyDomain}`}
                                target="_blank"
                                rel="noreferrer"
                                className="focus-ring inline-flex items-center gap-1 rounded-sm text-small text-fg-tertiary underline underline-offset-2 hover:text-fg"
                              >
                                {co.companyDomain}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            {co.companyLinkedinUrl && (
                              <a
                                href={co.companyLinkedinUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="focus-ring rounded-sm p-0.5 text-fg-tertiary hover:text-fg"
                                title="Company LinkedIn page"
                              >
                                <LinkedinIcon className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <span className="rounded-sm border border-line bg-surface px-1.5 py-0.5 text-caption tabular-nums text-fg-secondary">
                              {co.openRoleCount} open {co.openRoleCount === 1 ? 'post' : 'posts'}
                            </span>
                            {co.countries.length > 0 && (
                              <span className="text-caption text-fg-tertiary">
                                {co.countries.join(', ')}
                              </span>
                            )}
                            {co.latestPostedAt && (
                              <span className="text-caption text-fg-tertiary">
                                Latest: {co.latestPostedAt}
                              </span>
                            )}
                          </div>

                          {co.matchedTerms.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {co.matchedTerms.map((term) => (
                                <span
                                  key={term}
                                  className="rounded-sm bg-brand-subtle px-1.5 py-0.5 text-caption font-medium text-brand-text"
                                >
                                  Signal: {term}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => toggleExpandCompany(co.id)}
                          icon={isExpanded ? <ChevronUp /> : <ChevronDown />}
                        >
                          {isExpanded ? 'Hide posts' : 'Inspect posts'}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isPullingPeople}
                          onClick={() => pullPeople([co], true)}
                          icon={<Users />}
                        >
                          {isPullingThis ? 'Pulling…' : 'Find decision-makers'}
                        </Button>
                      </div>
                    </div>

                    {/* Expanded postings + excerpts */}
                    {isExpanded && (
                      <div className="mt-3 space-y-2.5 pl-7">
                        {co.postings.map((post) => {
                          const showFull = expandedDescIds.has(post.id);
                          return (
                            <div
                              key={post.id}
                              className="rounded-md border border-line bg-surface p-3.5 space-y-2"
                            >
                              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Briefcase className="h-3.5 w-3.5 text-fg-tertiary" />
                                    <span className="text-body-strong text-fg">{post.title}</span>
                                    {post.workplaceType && (
                                      <span className="rounded-sm bg-subtle px-1.5 py-0.5 text-caption capitalize text-fg-secondary">
                                        {post.workplaceType}
                                      </span>
                                    )}
                                    {post.salaryLabel && (
                                      <span className="rounded-sm border border-line px-1.5 py-0.5 text-caption tabular-nums text-fg">
                                        {post.salaryLabel}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-0.5 text-caption text-fg-tertiary">
                                    {[
                                      post.location,
                                      post.postedAt ? `Posted ${post.postedAt}` : '',
                                      post.sources.length ? `Sources: ${post.sources.join(', ')}` : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </div>

                                {post.primaryUrl && (
                                  <a
                                    href={post.primaryUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-sm border border-line bg-subtle px-2.5 py-1 text-caption font-medium text-fg hover:border-line-strong"
                                  >
                                    {post.linkedinJobUrl ? (
                                      <>
                                        <LinkedinIcon className="h-3.5 w-3.5" />
                                        View LinkedIn post
                                      </>
                                    ) : (
                                      <>
                                        View source post
                                        <ExternalLink className="h-3 w-3" />
                                      </>
                                    )}
                                  </a>
                                )}
                              </div>

                              {/* Relevant excerpts */}
                              {post.excerpts.length > 0 && (
                                <div className="space-y-1.5 rounded-sm bg-subtle p-2.5 text-small text-fg-secondary">
                                  {post.excerpts.map((ex, idx) => (
                                    <p key={idx} className="leading-relaxed">
                                      <HighlightedExcerpt text={ex} terms={post.matchedTerms} />
                                    </p>
                                  ))}
                                </div>
                              )}

                              {post.description && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => toggleExpandDesc(post.id)}
                                    className="focus-ring rounded-sm text-caption font-medium text-brand-text underline underline-offset-2"
                                  >
                                    {showFull ? 'Hide full description' : 'Read full job description'}
                                  </button>
                                  {showFull && (
                                    <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-sm border border-line bg-subtle p-3 font-sans text-small leading-relaxed text-fg-secondary">
                                      {post.description}
                                    </pre>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {hasMoreCompanies && (
            <div className="flex items-center justify-center border-t border-line bg-subtle/50 p-3">
              <Button
                size="sm"
                variant="secondary"
                disabled={isLoadingMore}
                onClick={() => executeSearch(true)}
                icon={<Search className={isLoadingMore ? 'animate-pulse' : ''} />}
              >
                {isLoadingMore ? 'Loading more companies…' : 'Load more companies'}
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Step 03: Pull Decision-Makers & Review Before Exporting */}
      {(hasSearched || pulledContacts.length > 0) && (
        <Card className="overflow-hidden">
          <div className="space-y-4 border-b border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand-text" />
                <h2 className="text-h3 text-fg">03 · Pull decision-makers &amp; review before exporting</h2>
              </div>
              <span className="text-caption text-fg-tertiary">
                1 contact credit per person returned
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
              <div className="md:col-span-5">
                <label className="mb-1 block text-caption font-medium text-fg-secondary">
                  Target titles <span className="text-fg-tertiary">(blank = auto C-level / VP / Director)</span>
                </label>
                <input
                  type="text"
                  value={targetTitles}
                  onChange={(e) => setTargetTitles(e.target.value)}
                  placeholder="VP Sales, Head of Sales, CRO, Founder, CEO"
                  className="focus-ring h-9 w-full rounded-sm border border-line-strong bg-surface px-3 text-small text-fg"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-caption font-medium text-fg-secondary">
                  Leads / company
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={limitPerCompanyInput}
                  onChange={(e) => setLimitPerCompanyInput(e.target.value)}
                  placeholder="2"
                  className="focus-ring h-9 w-full rounded-sm border border-line-strong bg-surface px-2.5 text-small tabular-nums text-fg"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-caption font-medium text-fg-secondary">
                  Total leads cap
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={maxTotalLeadsInput}
                  onChange={(e) => setMaxTotalLeadsInput(e.target.value)}
                  placeholder="No cap"
                  className="focus-ring h-9 w-full rounded-sm border border-line-strong bg-surface px-2.5 text-small tabular-nums text-fg"
                />
              </div>

              <div className="flex items-center pb-1.5 md:col-span-1">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-caption text-fg">
                  <input
                    type="checkbox"
                    checked={requirePhone}
                    onChange={(e) => setRequirePhone(e.target.checked)}
                    className="h-4 w-4 rounded-xs border-line-strong"
                  />
                  <span>Phone</span>
                </label>
              </div>

              <div className="md:col-span-2">
                <Button
                  variant="brand"
                  className="w-full"
                  disabled={isPullingPeople || qualifiedCompanies.length === 0}
                  onClick={() => pullPeople(qualifiedCompanies, false)}
                  icon={<Users />}
                >
                  {isPullingPeople && !pullingCompanyId
                    ? 'Pulling…'
                    : `Pull (${qualifiedCompanies.length})`}
                </Button>
              </div>
            </div>

            {pullFeedback && (
              <div
                className={`rounded-md border p-3 text-small ${
                  pullFeedback.tone === 'error'
                    ? 'border-danger-fg/30 bg-danger-bg text-danger-fg'
                    : pullFeedback.tone === 'success'
                      ? 'border-success-fg/25 bg-success-bg text-success-fg'
                      : 'border-line bg-subtle text-fg-secondary'
                }`}
              >
                {pullFeedback.message}
              </div>
            )}

            {qualifiedCompanies.length > 0 && (
              <div className="space-y-2 rounded-md border border-line bg-subtle p-3">
                <div className="text-caption text-fg-secondary">
                  Credit guard: pulling ONLY from your{' '}
                  <strong className="tabular-nums text-fg">
                    {qualifiedCompanies.length} manually selected{' '}
                    {qualifiedCompanies.length === 1 ? 'company' : 'companies'}
                  </strong>{' '}
                  — up to{' '}
                  <strong className="tabular-nums text-fg">
                    {estimatedMaxCredits} {estimatedMaxCredits === 1 ? 'lead' : 'leads'}
                  </strong>{' '}
                  ({estimatedMaxCredits} {estimatedMaxCredits === 1 ? 'credit' : 'credits'} max).
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {qualifiedCompanies.map((co) => (
                    <span
                      key={co.id}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-2 py-0.5 text-caption text-fg"
                    >
                      <span>{co.companyName}</span>
                      <button
                        type="button"
                        onClick={() => toggleQualified(co.id)}
                        aria-label={`Remove ${co.companyName} from pull`}
                        className="text-fg-tertiary hover:text-fg"
                      >
                        &times;
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Review list */}
          {pulledContacts.length === 0 ? (
            <div className="p-8 text-center text-small text-fg-secondary">
              Qualify one or more companies above and click <strong>Find decision-makers</strong> (or <strong>Pull</strong>) to review contacts here before pushing to Dialer or exporting CSV.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-subtle px-4 py-2.5">
                <div className="flex items-center gap-3 text-small text-fg-secondary">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedContactIds.size === pulledContacts.length}
                      onChange={() =>
                        setSelectedContactIds(
                          selectedContactIds.size === pulledContacts.length
                            ? new Set()
                            : new Set(pulledContacts.map((c) => c.id)),
                        )
                      }
                      className="h-4 w-4 rounded-xs border-line-strong"
                    />
                    <span>
                      <strong className="tabular-nums text-fg">{selectedContacts.length}</strong> of{' '}
                      <span className="tabular-nums">{pulledContacts.length}</span> selected for export
                    </span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={selectedContacts.length === 0}
                    onClick={handleExportCsv}
                    icon={<Download />}
                  >
                    Export CSV ({selectedContacts.length})
                  </Button>
                  <Button
                    size="sm"
                    variant="brand"
                    disabled={selectedContacts.length === 0}
                    onClick={handlePushSelectedToDialer}
                    icon={<Phone />}
                  >
                    Push to Dialer ({selectedContacts.length})
                  </Button>
                </div>
              </div>

              <div className="divide-y divide-line">
                {pulledContacts.map((c) => {
                  const checked = selectedContactIds.has(c.id);
                  const pushed = pushedContactIds.has(c.id);
                  return (
                    <div
                      key={c.id}
                      className="flex flex-col justify-between gap-3 p-4 hover:bg-subtle/50 md:flex-row md:items-center"
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleContactSelected(c.id)}
                          aria-label={`Select ${c.name}`}
                          className="mt-1 h-4 w-4 rounded-xs border-line-strong"
                        />
                        <Avatar name={c.name} size="md" />
                        <div className="space-y-0.5 text-small">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-body-strong text-fg">{c.name}</span>
                            {c.linkedinUrl && (
                              <a
                                href={c.linkedinUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="focus-ring rounded-sm p-0.5 text-fg-tertiary hover:text-fg"
                                title="View LinkedIn Profile"
                              >
                                <LinkedinIcon className="h-3.5 w-3.5" />
                              </a>
                            )}
                            {pushed && (
                              <span className="inline-flex items-center gap-1 rounded-sm bg-success-bg px-1.5 py-0.5 text-caption text-success-fg">
                                <CheckCircle2 className="h-3 w-3" />
                                Added to dialer
                              </span>
                            )}
                          </div>
                          <div className="text-fg-secondary">
                            {c.title} · <strong className="text-fg">{c.company || c.signalCompanyName}</strong>
                          </div>
                          {c.signalJobTitle && (
                            <div className="flex flex-wrap items-center gap-1.5 text-caption text-fg-tertiary">
                              <span>Hiring: {c.signalJobTitle}</span>
                              {c.signalJobUrl && (
                                <a
                                  href={c.signalJobUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="underline underline-offset-2 hover:text-fg"
                                >
                                  (job post)
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pl-7 font-mono text-small text-fg-secondary md:pl-0">
                        {c.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3.5 w-3.5 text-fg-tertiary" />
                            <span>{c.email}</span>
                          </span>
                        )}
                        {c.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-fg-tertiary" />
                            <span>{c.phone}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>
      )}
    </div>
  );
}

'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  Bot,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  Inbox,
  Kanban,
  Layers,
  Lock,
  LogOut,
  Menu,
  Mic,
  Pause,
  Phone,
  Play,
  Radio,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { GETLEADS_INDUSTRIES } from '@/lib/server/leadData/getleadsValues';
import {
  POPULAR_FREELANCER_INDUSTRIES,
  STANDALONE_PLANS,
  type StandalonePlanConfig,
} from '@/lib/standalonePlans';
import { NightmareInterviewSimulator } from '@/components/signals/NightmareInterviewSimulator';
import { SignalsThemeToggle } from '@/components/signals/SignalsThemeProvider';
import { CurrencySwitcher, useCurrency } from '@/components/signals/CurrencyProvider';
import {
  buildDrafterReviewerCvPrompt,
  computeInstantFitScore,
  EMPTY_VA_PROFILE,
  hasVaProfile,
  loadSavedVaProfile,
  saveVaProfile,
  type VaLocalProfile,
} from '@/lib/zeroCostCareerKit';

interface LockedTool {
  id: string;
  label: string;
  group: string;
  icon: typeof Phone;
  pitch: string;
  bullets: string[];
}

const LOCKED_TOOLS: LockedTool[] = [
  {
    id: 'dialer',
    label: 'AI Dialer & Rebuttals',
    group: 'Sales Floor',
    icon: Phone,
    pitch: 'Call decision-makers directly from your browser with real-time AI objection rebuttals on screen.',
    bullets: ['Sub-second live objection cards', 'Auto-log call dispositions & callbacks', 'Direct click-to-dial from your enriched leads'],
  },
  {
    id: 'outreach',
    label: 'Cold Email & LinkedIn',
    group: 'Sales Floor',
    icon: Send,
    pitch: 'Turn your enriched Job Signal leads into automated multi-channel email & LinkedIn sequences.',
    bullets: ['Built-in Josh Braun, Will Allred & Chris Voss AI writer', 'Automated Day 3, 7 & 14 follow-ups', 'No manual copy-pasting into Gmail'],
  },
  {
    id: 'inbox',
    label: 'Unified Inbox',
    group: 'Sales Floor',
    icon: Inbox,
    pitch: 'Manage every cold email reply in one inbox with AI-drafted responses and instant meeting booking.',
    bullets: ['All prospect replies in one feed', 'AI-suggested follow-up replies', '1-click calendar booking links'],
  },
  {
    id: 'pipeline',
    label: 'Pipeline & CRM',
    group: 'Sales Floor',
    icon: Kanban,
    pitch: 'Track every warm prospect from first outreach to signed retainer on a visual deal board.',
    bullets: ['Drag-and-drop deal stages', 'Follow-up reminders so no lead goes cold', 'Monthly retainer revenue tracking'],
  },
  {
    id: 'practice',
    label: 'AI Buyer Practice Arena',
    group: 'Training & AI',
    icon: Mic,
    pitch: 'Practice cold calls against 11 realistic AI buyers before dialing real founders.',
    bullets: ['4 difficulty levels (Beginner to Nightmare)', 'Instant scorecard & coaching feedback', 'Practice VA & freelancer objections risk-free'],
  },
  {
    id: 'live-floor',
    label: 'Live Floor Monitoring',
    group: 'Training & AI',
    icon: Radio,
    pitch: 'Listen in and coach live calls in real time—built for boutique agencies and teams.',
    bullets: ['Live sentiment tracking', 'Whisper coaching on active calls', 'Team performance overview'],
  },
  {
    id: 'workflows',
    label: 'Workflow Studio',
    group: 'Automation',
    icon: GitBranch,
    pitch: 'Connect Job Signals -> Enrichment -> Email -> LinkedIn -> Follow-ups on one visual canvas.',
    bullets: ['Zero-touch automated lead routing', 'Webhook & CRM triggers', 'Multi-channel sequences on autopilot'],
  },
  {
    id: 'meetings',
    label: 'Meetings & Calendar',
    group: 'Automation',
    icon: Calendar,
    pitch: 'Automated discovery call booking, reminders, and AI meeting prep one-pagers.',
    bullets: ['Branded booking links', 'Pre-call company research briefs', 'Automated calendar invites'],
  },
  {
    id: 'assistant',
    label: 'AI Executive Assistant',
    group: 'Automation',
    icon: Bot,
    pitch: 'Ask your AI workspace assistant to analyze replies, prep pitches, and summarize daily pipeline.',
    bullets: ['Grounded in your live leads', 'Instant campaign diagnostics', 'Daily action priorities'],
  },
  {
    id: 'reports',
    label: 'Reports & Analytics',
    group: 'Automation',
    icon: BarChart3,
    pitch: 'Measure reply rates, booked calls, and conversion rates by niche and industry.',
    bullets: ['Outreach funnel metrics', 'Best-performing job signals', 'Weekly ROI breakdown'],
  },
];

interface ProfileData {
  user_id: string;
  email: string;
  notify_email: string;
  plan: 'free' | 'starter_39' | 'unlimited_50';
  is_unlimited: boolean;
  enrichment_credits: number;
  daily_enrichment_cap: number;
  playbook_unlocked: boolean;
  playbook_tier: 'none' | 'core' | 'complete';
}

interface CompanyResult {
  id: string;
  companyName: string;
  companyDomain: string;
  linkedinIndustry: string;
  matchedTerms: string[];
  postings: Array<{ id: string; title: string; location: string; postedAt: string; primaryUrl: string; excerpts: string[] }>;
}

interface WatcherRow {
  id: string;
  name: string;
  industries: string[];
  countries: string[];
  workplace_type: string;
  frequency: string;
  is_active: boolean;
}

interface LeadRow {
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
}

const COUNTRIES = ['US', 'AU', 'GB', 'CA', 'PH'];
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

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45c-.28 1.49-1.12 2.75-2.38 3.6v2.99h3.85c2.25-2.07 3.57-5.12 3.57-8.62z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.85-2.99c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.28v3.09C3.25 21.29 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.25 14.28A7.22 7.22 0 0 1 4.87 12c0-.79.14-1.56.38-2.28V6.63H1.28A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.28 5.37l3.97-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.71 1.28 6.63l3.97 3.09c.95-2.85 3.61-4.97 6.75-4.97z"
      />
    </svg>
  );
}

export function StandaloneSignalsWorkspace() {
  const { currency, formatPrice } = useCurrency();
  const starterPrice = formatPrice(STANDALONE_PLANS.starter_39.priceUsd);
  const proPrice = formatPrice(STANDALONE_PLANS.unlimited_50.priceUsd);
  const [token, setToken] = useState<string | null>(null);
  const [deviceSessionId, setDeviceSessionId] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Login screen state (Google-only)
  const [loginErr, setLoginErr] = useState('');

  // Account & Plan state
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [planActive, setPlanActive] = useState(false);
  const [planConfig, setPlanConfig] = useState<StandalonePlanConfig>(STANDALONE_PLANS.free);
  const [todayEnriched, setTodayEnriched] = useState(0);
  const [pendingRef, setPendingRef] = useState<string | null>(null);

  // Workspace tabs & navigation drawer
  const [tab, setTab] = useState<'search' | 'alerts' | 'leads' | 'playbook' | 'interview'>('search');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [windowHidden, setWindowHidden] = useState(false);
  const [lockedModal, setLockedModal] = useState<LockedTool | null>(null);
  const [wiseModalOpen, setWiseModalOpen] = useState(false);

  // Search form state
  const [mode, setMode] = useState<'role' | 'description'>('role');
  const [roleQuery, setRoleQuery] = useState('');
  const [descriptionQuery, setDescriptionQuery] = useState('');
  const [industries, setIndustries] = useState<string[]>([]);
  const [indOpen, setIndOpen] = useState(false);
  const [indSearch, setIndSearch] = useState('');
  const [countries, setCountries] = useState<string[]>(['US']);
  const [workplaceType, setWorkplaceType] = useState<'any' | 'remote' | 'hybrid' | 'onsite'>('any');
  const [postedWithinDays, setPostedWithinDays] = useState(30);

  const [searching, setSearching] = useState(false);
  const [companies, setCompanies] = useState<CompanyResult[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [enriching, setEnriching] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Watchers & Leads
  const [watchers, setWatchers] = useState<WatcherRow[]>([]);
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);
  const [copiedCvCoId, setCopiedCvCoId] = useState<string | null>(null);
  const [vaProfile, setVaProfile] = useState<VaLocalProfile>(EMPTY_VA_PROFILE);
  const [vaProfileOpen, setVaProfileOpen] = useState(false);

  // Wise QR modal state
  const [wisePlan, setWisePlan] = useState<'starter_39' | 'unlimited_50'>('unlimited_50');
  const [wiseRef, setWiseRef] = useState('SIG-4829');
  const [wiseCopied, setWiseCopied] = useState(false);
  const [payerName, setPayerName] = useState('');
  const [transferId, setTransferId] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [wiseSubmitting, setWiseSubmitting] = useState(false);
  const [wiseDone, setWiseDone] = useState(false);
  const [wiseErr, setWiseErr] = useState('');

  const registerDeviceSession = useCallback(async (accessToken: string, forceNew: boolean) => {
    const existing = typeof window !== 'undefined' ? window.localStorage.getItem('js_device_session_id') : null;
    if (existing && !forceNew) {
      setDeviceSessionId(existing);
      return existing;
    }
    try {
      const res = await fetch('/api/signals/session', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && data.sessionId) {
        window.localStorage.setItem('js_device_session_id', data.sessionId);
        setDeviceSessionId(data.sessionId);
        return data.sessionId as string;
      }
    } catch {
      // Ignore network hiccup
    }
    return existing;
  }, []);

  useEffect(() => {
    setVaProfile(loadSavedVaProfile());
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const url = new URL(window.location.href);
      const errDesc = url.searchParams.get('error_description');
      if (errDesc && active) {
        setLoginErr(errDesc);
      }
      const code = url.searchParams.get('code');
      let justSignedIn = false;
      if (code) {
        await supabase.auth.exchangeCodeForSession(code).catch(() => {});
        url.searchParams.delete('code');
        window.history.replaceState({}, '', url.pathname + url.search);
        justSignedIn = true;
      }
      const { data } = await supabase.auth.getSession();
      const tok = data.session?.access_token ?? null;
      if (tok) {
        await registerDeviceSession(tok, justSignedIn);
      }
      if (active) {
        setToken(tok);
        setAuthReady(true);
      }
    };
    void init();
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const tok = session?.access_token ?? null;
      if (tok && event === 'SIGNED_IN') {
        void registerDeviceSession(tok, true);
      }
      setToken(tok);
      setAuthReady(true);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [registerDeviceSession]);

  const apiFetch = useCallback(
    async (path: string, init?: RequestInit) => {
      const sid =
        deviceSessionId ||
        (typeof window !== 'undefined' ? window.localStorage.getItem('js_device_session_id') : null);
      const res = await fetch(path, {
        ...init,
        headers: {
          ...(init?.headers || {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(sid ? { 'x-signals-session': sid } : {}),
        },
      });
      if (res.status === 409) {
        window.localStorage.removeItem('js_device_session_id');
        setDeviceSessionId(null);
        setLoginErr('You were signed out because this account was logged in on another device. Only 1 active device is allowed per plan.');
        await supabase.auth.signOut();
      }
      return res;
    },
    [deviceSessionId, token],
  );

  const loadAll = useCallback(async () => {
    if (!token) return;
    const [meRes, wRes, lRes] = await Promise.all([
      apiFetch('/api/signals/me'),
      apiFetch('/api/signals/watchers'),
      apiFetch('/api/signals/leads'),
    ]);
    const me = await meRes.json().catch(() => ({}));
    if (me.ok) {
      setProfile(me.profile);
      setPlanActive(Boolean(me.planActive));
      setPlanConfig(me.planConfig);
      setTodayEnriched(me.todayEnriched || 0);
      setPendingRef(me.pendingPayment?.reference_code || null);
      setNotifyEmail(me.profile.notify_email || me.profile.email || '');
    }
    const w = await wRes.json().catch(() => ({}));
    if (w.ok) setWatchers(w.watchers || []);
    const l = await lRes.json().catch(() => ({}));
    if (l.ok) setLeads(l.leads || []);
  }, [apiFetch, token]);

  useEffect(() => {
    if (!token) return;
    const id = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(id);
  }, [loadAll, token]);

  useEffect(() => {
    if (tab !== 'playbook' || profile?.playbook_unlocked) return;
    const hide = () => setWindowHidden(true);
    const show = () => setWindowHidden(false);
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === 'PrintScreen' ||
        ((e.ctrlKey || e.metaKey) && ['p', 's', 'c', 'u'].includes(e.key.toLowerCase()))
      ) {
        e.preventDefault();
        setWindowHidden(true);
        setTimeout(() => setWindowHidden(false), 1800);
      }
    };
    window.addEventListener('blur', hide);
    window.addEventListener('focus', show);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('blur', hide);
      window.removeEventListener('focus', show);
      window.removeEventListener('keydown', onKey);
    };
  }, [profile?.playbook_unlocked, tab]);

  const filteredIndustries = useMemo(() => {
    const q = indSearch.trim().toLowerCase();
    if (!q) return GETLEADS_INDUSTRIES.slice(0, 60);
    return GETLEADS_INDUSTRIES.filter((x) => x.toLowerCase().includes(q)).slice(0, 60);
  }, [indSearch]);

  const toggleIndustry = (label: string) => {
    if (industries.includes(label)) setIndustries(industries.filter((x) => x !== label));
    else if (industries.length < planConfig.maxIndustriesPerWatcher) setIndustries([...industries, label]);
  };

  const openWiseCheckout = (plan: 'starter_39' | 'unlimited_50' = 'unlimited_50') => {
    setWisePlan(plan);
    setWiseRef(`SIG-${Math.floor(1000 + Math.random() * 9000)}`);
    setWiseModalOpen(true);
  };

  const handleSearch = async () => {
    setBanner(null);
    setSearching(true);
    setSelectedIds([]);
    try {
      const res = await apiFetch('/api/signals/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, roleQuery, descriptionQuery, industries, countries, workplaceType, postedWithinDays }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) setBanner({ kind: 'err', text: data.error || 'Search failed.' });
      else {
        setCompanies(data.companies || []);
        if (!data.companies?.length) {
          const hint =
            industries.length > 0 && data.beforeIndustryCount > 0
              ? `Found ${data.beforeIndustryCount} companies hiring for this role, but none were tagged "${industries.join(', ')}". Click Clear on LinkedIn Industries to view all ${data.beforeIndustryCount}.`
              : 'No matching hiring companies found. Try "Any Workplace", "Last 30 days", or a broader role title.';
          setBanner({ kind: 'err', text: hint });
        }
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSaveAlert = async () => {
    if (!planActive) {
      openWiseCheckout('unlimited_50');
      return;
    }
    const res = await apiFetch('/api/signals/watchers', {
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
        frequency: planConfig.allowedFrequencies[0] || 'every_48h',
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) setBanner({ kind: 'err', text: data.error || 'Could not save Gmail alert.' });
    else {
      setBanner({ kind: 'ok', text: `Gmail alert saved. New matches will be emailed to ${notifyEmail}.` });
      loadAll();
    }
  };

  const handleEnrich = async () => {
    const hasTrialCredits = !planActive && (profile?.enrichment_credits ?? 0) > 0;
    if (!planActive && !hasTrialCredits) {
      openWiseCheckout('unlimited_50');
      return;
    }
    const chosen = companies.filter((c) => selectedIds.includes(c.id));
    if (!chosen.length) return;
    setEnriching(true);
    setBanner(null);
    try {
      const res = await apiFetch('/api/signals/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          limitPerCompany: 2,
          companies: chosen.map((c) => ({
            companyId: c.id,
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
      if (!res.ok || !data.ok) setBanner({ kind: 'err', text: data.error || 'Enrichment failed.' });
      else {
        setBanner({ kind: 'ok', text: `Unlocked ${data.count || 0} decision-maker(s) and saved to your Leads tab.` });
        setSelectedIds([]);
        loadAll();
      }
    } finally {
      setEnriching(false);
    }
  };

  const handleDownloadPdf = async () => {
    const res = await apiFetch('/api/signals/playbook');
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setBanner({ kind: 'err', text: data.error || 'Activate a plan to download the PDF.' });
      return;
    }
    window.open(data.url, '_blank', 'noopener,noreferrer');
  };

  const handleWiseSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!payerName.trim()) return;
    setWiseSubmitting(true);
    setWiseErr('');
    try {
      const fd = new FormData();
      fd.set('plan', wisePlan);
      fd.set('referenceCode', wiseRef);
      fd.set('payerName', payerName.trim());
      fd.set('transferId', transferId.trim());
      if (receiptFile) fd.set('receipt', receiptFile);
      const res = await apiFetch('/api/signals/payments/submit', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data.ok) setWiseErr(data.error || 'Submission failed.');
      else {
        setWiseDone(true);
        loadAll();
      }
    } finally {
      setWiseSubmitting(false);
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
    a.download = `appointmentlyy-job-signals-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyForAi = (l: LeadRow) => {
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

  const openLockedTool = (tool: LockedTool) => {
    setMobileNavOpen(false);
    setLockedModal(tool);
  };

  const renderSidebarContent = (isMobileDrawer = false) => (
    <>
      <div className="flex items-center justify-between border-b border-stone-200/90 px-4 py-3.5 dark:border-white/10">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#D90036]" />
            <span className="truncate text-sm font-semibold tracking-tight text-stone-900 dark:text-stone-100">
              Appointmentlyy
            </span>
          </div>
          <div className="mt-0.5 pl-4 text-[11px] font-medium text-stone-500 dark:text-stone-400">
            VA &amp; Freelancer Edition
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/[0.06] dark:hover:text-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {/* Active Section: Lead Finder -> Job Signals ONLY */}
        <div>
          <div className="px-2 text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500">
            Lead Finder
          </div>
          <div className="mt-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="flex w-full items-center justify-between rounded-md bg-stone-900 px-2.5 py-2 text-left text-[13px] font-medium text-white dark:bg-white/10 dark:text-stone-100"
            >
              <span className="flex items-center gap-2.5">
                <Search className="h-3.5 w-3.5 text-[#FF4D73]" />
                Job Signals
              </span>
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Active
              </span>
            </button>
            <button
              type="button"
              onClick={() =>
                openLockedTool({
                  id: 'icp-finder',
                  label: '700M+ B2B ICP Lead Finder',
                  group: 'Lead Finder',
                  icon: Users,
                  pitch: 'Build unlimited private B2B prospect lists from 700M+ verified decision-makers by headcount, revenue, funding & tech stack.',
                  bullets: ['AI natural-language filter builder', 'Direct dials + verified work emails', 'Auto-assign lists to sequences'],
                })
              }
              className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium text-stone-500 transition hover:bg-stone-100/80 hover:text-stone-900 dark:text-stone-500 dark:hover:bg-white/[0.04] dark:hover:text-stone-200"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Users className="h-3.5 w-3.5 shrink-0 opacity-70" />
                <span className="truncate">ICP Lead Finder</span>
              </span>
              <Lock className="h-3 w-3 shrink-0 opacity-60" />
            </button>
          </div>
        </div>

        {/* Locked Appointmentlyy Platform Tools */}
        {(['Sales Floor', 'Training & AI', 'Automation'] as const).map((group) => (
          <div key={group}>
            <div className="px-2 text-[11px] font-medium uppercase tracking-wider text-stone-400 dark:text-stone-500">
              {group}
            </div>
            <div className="mt-1.5 space-y-0.5">
              {LOCKED_TOOLS.filter((t) => t.group === group).map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => openLockedTool(tool)}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium text-stone-500 transition hover:bg-stone-100/80 hover:text-stone-900 dark:text-stone-500 dark:hover:bg-white/[0.04] dark:hover:text-stone-200"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span className="truncate">{tool.label}</span>
                    </span>
                    <Lock className="h-3 w-3 shrink-0 opacity-60" />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-stone-200/90 p-3 dark:border-white/10">
        <div className="rounded-lg border border-stone-200/90 bg-stone-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">Full GTM Suite</div>
          <p className="mt-1 text-[11px] leading-4 text-stone-600 dark:text-stone-400">
            Watch the product demo to unlock AI Dialer, Cold Email &amp; LinkedIn sequences.
          </p>
          <button
            type="button"
            onClick={() =>
              openLockedTool({
                id: 'full-suite',
                label: 'Full Appointmentlyy GTM Suite',
                group: 'Full Platform',
                icon: Layers,
                pitch: 'Watch how Appointmentlyy combines 700M+ B2B leads, AI cold calling with live rebuttals, automated email & LinkedIn outreach, and AI buyer sparring in one workspace.',
                bullets: [
                  'AI Dialer with sub-second live objection rebuttals',
                  'Automated Cold Email & LinkedIn multi-channel sequences',
                  'AI Buyer Practice Arena + Unified Inbox & Pipeline CRM',
                ],
              })
            }
            className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-stone-300 bg-white text-xs font-medium text-stone-900 transition hover:bg-stone-100 dark:border-white/15 dark:bg-white/[0.06] dark:text-stone-100 dark:hover:bg-white/10"
          >
            <Play className="h-3 w-3 text-[#D90036] dark:text-[#FF4D73]" />
            Unlock More Tools
          </button>
        </div>
      </div>
    </>
  );

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F5] text-sm text-stone-500 dark:bg-[#0B0B0D] dark:text-stone-400">
        Loading Appointmentlyy...
      </div>
    );
  }

  // Signed-out login screen inside app.appointmentlyy.com/signals (Google-only)
  if (!token) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAF9F5] px-4 py-10 text-stone-900 dark:bg-[#0B0B0D] dark:text-stone-100">
        <div className="w-full max-w-md rounded-xl border border-stone-200/90 bg-white p-6 shadow-xs sm:p-8 dark:border-white/10 dark:bg-[#141417]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-stone-600 dark:text-stone-400">
              <span className="h-2 w-2 rounded-full bg-[#D90036]" />
              <span>Appointmentlyy · Job Signals</span>
            </div>
            <SignalsThemeToggle />
          </div>

          <h1 className="mt-6 text-xl font-semibold tracking-tight text-stone-900 dark:text-stone-100">
            Sign in to Job Signals
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
            Continue with your Google (Gmail) account to access Lead Finder, save automated hiring alerts, and download your AI Prompts PDF.
          </p>

          <button
            type="button"
            onClick={async () => {
              setLoginErr('');
              const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: { redirectTo: `${window.location.origin}/signals` },
              });
              if (error) setLoginErr(error.message);
            }}
            className="mt-6 flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-stone-300 bg-white text-sm font-medium text-stone-900 shadow-2xs transition hover:bg-stone-50 dark:border-white/15 dark:bg-white/[0.06] dark:text-stone-100 dark:hover:bg-white/10"
          >
            <GoogleMark />
            Continue with Google (Gmail)
          </button>

          <p className="mt-4 text-center text-xs text-stone-500 dark:text-stone-500">
            1 active device per account · Gmail required for automated hiring alerts.
          </p>

          {loginErr && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {loginErr}
            </div>
          )}
        </div>
      </div>
    );
  }

  const activeWatcherCount = watchers.filter((w) => w.is_active).length;
  const remainingDaily = Math.max(0, (profile?.daily_enrichment_cap || 150) - todayEnriched);
  const creditPercent = !planActive
    ? Math.min(100, Math.round(((profile?.enrichment_credits ?? 0) / 2) * 100))
    : profile?.is_unlimited
      ? Math.min(100, Math.round((remainingDaily / (profile.daily_enrichment_cap || 150)) * 100))
      : Math.min(100, Math.round(((profile?.enrichment_credits ?? 0) / 100) * 100));

  return (
    <div className="flex min-h-screen bg-[#FAF9F5] text-stone-900 dark:bg-[#0B0B0D] dark:text-stone-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-stone-200/90 bg-white lg:flex dark:border-white/10 dark:bg-[#141417]">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-stone-200/90 bg-white shadow-xl dark:border-white/10 dark:bg-[#141417]">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-stone-200/90 bg-white/95 px-3 py-2.5 backdrop-blur sm:px-5 dark:border-white/10 dark:bg-[#141417]/95">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-stone-200/90 bg-white text-stone-700 transition hover:bg-stone-50 lg:hidden dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="hidden text-stone-400 sm:inline dark:text-stone-500">Lead Finder</span>
              <span className="hidden text-stone-300 sm:inline dark:text-stone-600">/</span>
              <span className="truncate font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                Job Signals
              </span>
            </div>

            <span className="hidden items-center gap-1.5 rounded-md border border-stone-200/90 bg-stone-50 px-2 py-0.5 text-[11px] font-medium text-stone-600 md:inline-flex dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300">
              <span className={`h-1.5 w-1.5 rounded-full ${planActive ? 'bg-emerald-500' : 'bg-stone-400 dark:bg-stone-500'}`} />
              {planActive ? planConfig.name : 'Free Preview'}
            </span>

            {profile && planActive && (
              <span className="hidden items-center rounded-md border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-emerald-800 xl:inline-flex dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
                {profile.is_unlimited
                  ? `Unlimited* (${todayEnriched}/${profile.daily_enrichment_cap} today)`
                  : `${profile.enrichment_credits} credits left`}
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <CurrencySwitcher compact />
            <SignalsThemeToggle />

            {profile?.playbook_unlocked ? (
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-800 transition hover:bg-stone-50 sm:px-3 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-100 dark:hover:bg-white/10"
              >
                <FileText className="h-3.5 w-3.5 text-[#D90036] dark:text-[#FF4D73]" />
                <span className="hidden sm:inline">Download AI Prompts PDF</span>
                <span className="sm:hidden">PDF</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openWiseCheckout('unlimited_50')}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#D90036] px-2.5 text-xs font-medium text-white transition hover:bg-[#B3002C] sm:px-3.5"
              >
                <span className="hidden sm:inline">
                  {pendingRef ? `Pending Wise (${pendingRef})` : `Activate Plan (${starterPrice} / ${proPrice})`}
                </span>
                <span className="sm:hidden">{pendingRef ? 'Pending' : 'Activate'}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={async () => {
                window.localStorage.removeItem('js_device_session_id');
                setDeviceSessionId(null);
                await supabase.auth.signOut();
              }}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 sm:px-2.5 dark:text-stone-400 dark:hover:bg-white/[0.06] dark:hover:text-stone-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
          {/* Plan & Remaining Credits Counter Bar */}
          <div className="mb-5 grid gap-3 rounded-xl border border-stone-200/90 bg-white p-4 sm:grid-cols-3 dark:border-white/10 dark:bg-[#141417]">
            {/* Credits / Daily Fair-Use Counter */}
            <div className="min-w-0 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-stone-600 dark:text-stone-400">
                  {!planActive
                    ? 'Free Trial · Enrichment Credits'
                    : profile?.is_unlimited
                      ? 'Unlimited Pro · Daily Fair-Use Allowance'
                      : 'Starter Plan · Monthly Enrichment Credits'}
                </span>
                <span className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                  {!planActive
                    ? `${profile?.enrichment_credits ?? 0} / 2 free trial left`
                    : profile?.is_unlimited
                      ? `${remainingDaily} / ${profile.daily_enrichment_cap || 150} left today`
                      : `${profile?.enrichment_credits ?? 0} / 100 remaining`}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-white/10">
                <div
                  className={`h-full rounded-full transition-all ${
                    !planActive
                      ? (profile?.enrichment_credits ?? 0) > 0
                        ? 'bg-amber-500'
                        : 'bg-[#D90036]'
                      : profile?.is_unlimited
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : (profile?.enrichment_credits ?? 0) <= 15
                          ? 'bg-[#D90036]'
                          : 'bg-stone-900 dark:bg-stone-200'
                  }`}
                  style={{ width: `${creditPercent}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                <span>
                  {!planActive
                    ? (profile?.enrichment_credits ?? 0) > 0
                      ? `Try enriching up to 2 decision-makers free. Activate Starter (${starterPrice}) or Unlimited Pro (${proPrice}) for full access + PDF.`
                      : `Both free trial credits used — activate Starter (${starterPrice} · 100 credits) or Unlimited Pro (${proPrice} · 150/day).`
                    : profile?.is_unlimited
                      ? `Used ${todayEnriched} today · Resets daily at 00:00 UTC (~4,500/mo capacity).`
                      : 'Each unlocked decision-maker uses 1 credit.'}
                </span>
                {(!planActive || !profile?.is_unlimited) && (
                  <button
                    type="button"
                    onClick={() => openWiseCheckout('unlimited_50')}
                    className="shrink-0 font-medium text-[#D90036] hover:underline dark:text-[#FF4D73]"
                  >
                    {planActive ? `Upgrade to Unlimited (${proPrice}) →` : 'Activate via Wise QR →'}
                  </button>
                )}
              </div>
            </div>

            {/* Gmail Alerts Counter */}
            <div className="flex flex-col justify-between rounded-lg border border-stone-200/70 bg-stone-50/80 px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.03]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-stone-600 dark:text-stone-400">Gmail Alerts</span>
                <span className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                  {activeWatcherCount} / {planConfig.maxWatchers}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                {planActive
                  ? profile?.is_unlimited
                    ? 'Daily priority digest · Up to 5 industries/alert'
                    : 'Every 48 hrs · Up to 2 industries/alert'
                  : 'Locked on Free Preview'}
              </div>
            </div>
          </div>

          {/* Sub-tabs (scrollable underline tab bar) */}
          <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <div className="flex min-w-max items-center gap-1 border-b border-stone-200/90 dark:border-white/10">
              {[
                { id: 'search' as const, label: 'Find Job Signals', count: null, icon: Search },
                { id: 'alerts' as const, label: 'Gmail Alerts', count: watchers.length, icon: Bell },
                { id: 'leads' as const, label: 'Saved Leads & CSV', count: leads.length, icon: Users },
                {
                  id: 'playbook' as const,
                  label: profile?.playbook_unlocked ? 'AI Prompts PDF' : 'AI Prompts PDF (Preview)',
                  count: null,
                  icon: FileText,
                },
                {
                  id: 'interview' as const,
                  label: 'Nightmare Interview Prep',
                  count: null,
                  icon: Mic,
                },
              ].map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-medium transition ${
                      active
                        ? 'border-stone-900 text-stone-900 dark:border-stone-100 dark:text-stone-100'
                        : 'border-transparent text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                    {t.count !== null && (
                      <span
                        className={`ml-0.5 rounded px-1.5 py-0.25 text-[10px] font-semibold tabular-nums ${
                          active
                            ? 'bg-stone-900/10 text-stone-900 dark:bg-white/15 dark:text-stone-100'
                            : 'bg-stone-100 text-stone-500 dark:bg-white/[0.06] dark:text-stone-400'
                        }`}
                      >
                        {t.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {banner && (
            <div
              className={`mt-4 flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium sm:text-sm ${
                banner.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300'
              }`}
            >
              <span>{banner.text}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* TAB 1: SEARCH */}
          {tab === 'search' && (
            <div className="mt-5 space-y-5">
              <div className="rounded-xl border border-stone-200/90 bg-white p-4 sm:p-5 dark:border-white/10 dark:bg-[#141417]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h1 className="text-sm font-semibold tracking-tight text-stone-900 sm:text-base dark:text-stone-100">
                    Enter the exact job role you prefer
                  </h1>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVaProfileOpen((o) => !o)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${
                        hasVaProfile(vaProfile)
                          ? 'border-emerald-300/90 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                          : 'border-stone-200/90 bg-white text-stone-700 hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      {hasVaProfile(vaProfile) ? 'VA Profile Active (Fit Score On)' : 'Set VA Profile'}
                    </button>

                    <div className="inline-flex rounded-md border border-stone-200/90 bg-stone-50 p-0.5 text-xs font-medium dark:border-white/10 dark:bg-white/[0.04]">
                      <button
                        type="button"
                        onClick={() => setMode('role')}
                        className={`rounded px-2.5 py-1 transition ${
                          mode === 'role'
                            ? 'bg-white text-stone-900 shadow-2xs dark:bg-white/15 dark:text-stone-100'
                            : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                        }`}
                      >
                        By Job Role
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('description')}
                        className={`rounded px-2.5 py-1 transition ${
                          mode === 'description'
                            ? 'bg-white text-stone-900 shadow-2xs dark:bg-white/15 dark:text-stone-100'
                            : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                        }`}
                      >
                        By Tool / Skill
                      </button>
                    </div>
                  </div>
                </div>

                {vaProfileOpen && (
                  <div className="mt-4 rounded-lg border border-stone-200/90 bg-stone-50/80 p-3.5 sm:p-4 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                        My VA Profile · Saved Locally for Instant Fit Score &amp; Tailor CV Prompt
                      </div>
                      <button
                        type="button"
                        onClick={() => setVaProfileOpen(false)}
                        className="text-xs font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                      >
                        Close
                      </button>
                    </div>
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={vaProfile.fullName}
                        onChange={(e) => setVaProfile({ ...vaProfile, fullName: e.target.value })}
                        placeholder="Your Name (e.g. Maria Santos)"
                        className="h-9 rounded-md border border-stone-200/90 bg-white px-3 text-xs text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                      />
                      <input
                        type="text"
                        value={vaProfile.headline}
                        onChange={(e) => setVaProfile({ ...vaProfile, headline: e.target.value })}
                        placeholder="Your Niche (e.g. Executive Assistant & CRM Specialist)"
                        className="h-9 rounded-md border border-stone-200/90 bg-white px-3 text-xs text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                      />
                      <input
                        type="text"
                        value={vaProfile.skillsCsv}
                        onChange={(e) => setVaProfile({ ...vaProfile, skillsCsv: e.target.value })}
                        placeholder="Core Skills (Bookkeeper, Inbox Triage, Calendar...)"
                        className="h-9 rounded-md border border-stone-200/90 bg-white px-3 text-xs text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                      />
                      <input
                        type="text"
                        value={vaProfile.toolsCsv}
                        onChange={(e) => setVaProfile({ ...vaProfile, toolsCsv: e.target.value })}
                        placeholder="Tools You Know (GoHighLevel, Xero, HubSpot, Zapier...)"
                        className="h-9 rounded-md border border-stone-200/90 bg-white px-3 text-xs text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={vaProfile.keyWins}
                      onChange={(e) => setVaProfile({ ...vaProfile, keyWins: e.target.value })}
                      placeholder="1-2 real client wins or metrics (used honestly in your Tailor CV Prompt)..."
                      className="mt-2.5 w-full rounded-md border border-stone-200/90 bg-white p-2.5 text-xs text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                    />
                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          saveVaProfile(vaProfile);
                          setVaProfileOpen(false);
                          setBanner({
                            kind: 'ok',
                            text: 'VA Profile saved locally. Fit Scores & Tailor CV Prompts are now personalized to your skills.',
                          });
                        }}
                        className="h-8 rounded-md bg-stone-900 px-3.5 text-xs font-medium text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white"
                      >
                        Save VA Profile
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {mode === 'role' ? (
                    <div className="min-w-0">
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        Manual Job Role Entry (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={roleQuery}
                        onChange={(e) => setRoleQuery(e.target.value)}
                        placeholder="e.g. Executive Assistant, Real Estate VA, Bookkeeper"
                        className="mt-1.5 h-9 w-full rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none transition focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                      />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {QUICK_ROLES.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRoleQuery(r)}
                            className="rounded-md border border-stone-200/90 bg-stone-50 px-2 py-0.5 text-[11px] font-medium text-stone-600 transition hover:border-stone-300 hover:bg-stone-100 hover:text-stone-900 dark:border-white/10 dark:bg-white/[0.03] dark:text-stone-400 dark:hover:border-white/20 dark:hover:text-stone-100"
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        Tools / Skills inside Job Description
                      </label>
                      <input
                        type="text"
                        value={descriptionQuery}
                        onChange={(e) => setDescriptionQuery(e.target.value)}
                        placeholder="e.g. GoHighLevel, Klaviyo, QuickBooks, HubSpot"
                        className="mt-1.5 h-9 w-full rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none transition focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                      />
                    </div>
                  )}

                  {/* 441 LinkedIn Industry Multi-Select */}
                  <div className="relative min-w-0">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        LinkedIn Industries (up to {planConfig.maxIndustriesPerWatcher})
                      </label>
                      {industries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setIndustries([])}
                          className="text-xs font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIndOpen((o) => !o)}
                      className="mt-1.5 flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border border-stone-200/90 bg-white px-3 py-1.5 text-left text-sm transition hover:border-stone-300 dark:border-white/10 dark:bg-[#0B0B0D] dark:hover:border-white/20"
                    >
                      <div className="flex flex-wrap gap-1">
                        {industries.length === 0 ? (
                          <span className="text-stone-400 dark:text-stone-500">All 441 LinkedIn industries</span>
                        ) : (
                          industries.map((ind) => (
                            <span
                              key={ind}
                              className="inline-flex items-center gap-1 rounded bg-stone-900 px-2 py-0.5 text-xs font-medium text-white dark:bg-white/15 dark:text-stone-100"
                            >
                              {ind}
                              <X
                                className="h-3 w-3 cursor-pointer opacity-80 hover:opacity-100"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleIndustry(ind);
                                }}
                              />
                            </span>
                          ))
                        )}
                      </div>
                      <ChevronDown className="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" />
                    </button>

                    {indOpen && (
                      <div className="absolute left-0 right-0 z-30 mt-1.5 rounded-xl border border-stone-200/90 bg-white p-3 shadow-lg dark:border-white/10 dark:bg-[#18181C]">
                        <input
                          type="text"
                          value={indSearch}
                          onChange={(e) => setIndSearch(e.target.value)}
                          placeholder="Search all 441 LinkedIn industries..."
                          className="h-8 w-full rounded-md border border-stone-200/90 bg-white px-2.5 text-xs text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                        />
                        {!indSearch.trim() && (
                          <div className="mt-2 flex flex-wrap gap-1 border-b border-stone-100 pb-2 dark:border-white/[0.07]">
                            {POPULAR_FREELANCER_INDUSTRIES.map((ind) => (
                              <button
                                key={ind}
                                type="button"
                                onClick={() => toggleIndustry(ind)}
                                className={`rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                                  industries.includes(ind)
                                    ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-950'
                                    : 'border-stone-200/90 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300 dark:hover:bg-white/10'
                                }`}
                              >
                                {ind}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="mt-2 max-h-48 overflow-y-auto">
                          {filteredIndustries.map((ind) => (
                            <button
                              key={ind}
                              type="button"
                              onClick={() => toggleIndustry(ind)}
                              className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-stone-800 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-white/[0.06]"
                            >
                              <span className="truncate">{ind}</span>
                              {industries.includes(ind) && (
                                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              )}
                            </button>
                          ))}
                        </div>
                        <div className="mt-2 flex justify-end border-t border-stone-100 pt-2 dark:border-white/[0.07]">
                          <button
                            type="button"
                            onClick={() => setIndOpen(false)}
                            className="rounded-md bg-stone-900 px-3 py-1 text-xs font-medium text-white dark:bg-stone-100 dark:text-stone-950"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t border-stone-100 pt-4 sm:flex-row sm:flex-wrap sm:items-center dark:border-white/[0.07]">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1 rounded-md border border-stone-200/90 bg-stone-50 p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                      {COUNTRIES.map((code) => {
                        const on = countries.includes(code);
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setCountries(on ? countries.filter((x) => x !== code) : [...countries, code])}
                            className={`rounded px-2 py-1 text-xs font-medium transition ${
                              on
                                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-950'
                                : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                            }`}
                          >
                            {code}
                          </button>
                        );
                      })}
                    </div>

                    <select
                      value={workplaceType}
                      onChange={(e) => setWorkplaceType(e.target.value as 'any' | 'remote' | 'hybrid' | 'onsite')}
                      className="h-8 rounded-md border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-700 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-200"
                    >
                      <option value="any">Any Workplace</option>
                      <option value="remote">Remote Only</option>
                      <option value="hybrid">Hybrid</option>
                      <option value="onsite">On-site</option>
                    </select>

                    <select
                      value={postedWithinDays}
                      onChange={(e) => setPostedWithinDays(Number(e.target.value))}
                      className="h-8 rounded-md border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-700 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-200"
                    >
                      <option value={7}>Last 7 days</option>
                      <option value={14}>Last 14 days</option>
                      <option value={30}>Last 30 days</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:ml-auto sm:flex">
                    <button
                      type="button"
                      onClick={handleSaveAlert}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-3.5 text-xs font-medium text-stone-800 transition hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10"
                    >
                      <Bell className="h-3.5 w-3.5 text-stone-500 dark:text-stone-400" />
                      <span>Save Alert</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSearch}
                      disabled={searching}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#D90036] px-4 text-xs font-medium text-white transition hover:bg-[#B3002C] disabled:opacity-50"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>{searching ? 'Searching...' : 'Find Signals'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {companies.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium tabular-nums text-stone-600 sm:text-sm dark:text-stone-400">
                      <strong className="font-semibold text-stone-900 dark:text-stone-100">{companies.length}</strong> hiring companies ({selectedIds.length} selected)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedIds(selectedIds.length === companies.length ? [] : companies.map((c) => c.id))
                        }
                        className="h-8 rounded-md border border-stone-200/90 bg-white px-3 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/10 dark:bg-[#141417] dark:text-stone-200 dark:hover:bg-white/[0.06]"
                      >
                        {selectedIds.length === companies.length ? 'Clear' : 'Select All'}
                      </button>
                      <button
                        type="button"
                        disabled={!selectedIds.length || enriching}
                        onClick={handleEnrich}
                        className="h-8 rounded-md bg-stone-900 px-3.5 text-xs font-medium tabular-nums text-white transition hover:bg-stone-800 disabled:opacity-40 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white"
                      >
                        {enriching ? 'Enriching...' : `Enrich Decision-Makers (${selectedIds.length})`}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {companies.map((c) => {
                      const checked = selectedIds.includes(c.id);
                      const top = c.postings[0];
                      const fit = top
                        ? computeInstantFitScore(vaProfile, {
                            jobTitle: top.title,
                            linkedinIndustry: c.linkedinIndustry,
                            matchedTerms: c.matchedTerms,
                            excerpt: top.excerpts?.[0] || '',
                          })
                        : null;
                      const isPro = Boolean(planActive && profile?.is_unlimited);
                      return (
                        <div
                          key={c.id}
                          onClick={() =>
                            setSelectedIds(checked ? selectedIds.filter((x) => x !== c.id) : [...selectedIds, c.id])
                          }
                          className={`cursor-pointer rounded-xl border bg-white p-4 transition dark:bg-[#141417] ${
                            checked
                              ? 'border-stone-900 ring-1 ring-stone-900 dark:border-stone-200 dark:ring-stone-200'
                              : 'border-stone-200/90 hover:border-stone-300 dark:border-white/10 dark:hover:border-white/20'
                          }`}
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex min-w-0 items-start gap-3">
                              <span
                                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                                  checked
                                    ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-950'
                                    : 'border-stone-300 bg-white dark:border-white/20 dark:bg-transparent'
                                }`}
                              >
                                {checked && <Check className="h-3 w-3" />}
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <Building2 className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500" />
                                  <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                                    {c.companyName}
                                  </span>
                                  {c.linkedinIndustry && (
                                    <span className="rounded border border-stone-200/80 bg-stone-50 px-1.5 py-0.5 text-[11px] font-medium text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-400">
                                      {c.linkedinIndustry}
                                    </span>
                                  )}
                                  {fit && (
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                        fit.score >= 75
                                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                                          : fit.score >= 55
                                            ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                                            : 'bg-stone-100 text-stone-600 dark:bg-white/[0.06] dark:text-stone-400'
                                      }`}
                                    >
                                      {fit.score}% {fit.label}
                                    </span>
                                  )}
                                </div>
                                {top && (
                                  <div className="mt-1 text-sm font-medium text-[#D90036] dark:text-[#FF4D73]">
                                    {top.title}
                                  </div>
                                )}
                                {top?.excerpts?.[0] && (
                                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
                                    {top.excerpts[0]}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-7 sm:flex-col sm:items-end sm:pl-0">
                              {top?.primaryUrl && (
                                <a
                                  href={top.primaryUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300 dark:hover:bg-white/10"
                                >
                                  View Job <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              {top && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!isPro) {
                                      openWiseCheckout('unlimited_50');
                                      return;
                                    }
                                    const prompt = buildDrafterReviewerCvPrompt(vaProfile, {
                                      companyName: c.companyName,
                                      linkedinIndustry: c.linkedinIndustry,
                                      jobTitle: top.title,
                                      matchedTerms: c.matchedTerms,
                                      excerpt: top.excerpts?.[0] || '',
                                    });
                                    navigator.clipboard?.writeText(prompt);
                                    setCopiedCvCoId(c.id);
                                    setTimeout(() => setCopiedCvCoId(null), 2000);
                                  }}
                                  className={`inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium transition ${
                                    isPro
                                      ? 'border-stone-200/90 bg-stone-50 text-stone-800 hover:bg-stone-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10'
                                      : 'border-stone-200/90 bg-stone-50 text-stone-500 hover:border-stone-300 dark:border-white/10 dark:bg-white/[0.03] dark:text-stone-400 dark:hover:border-white/20'
                                  }`}
                                >
                                  {!isPro ? (
                                    <>
                                      <Lock className="h-3 w-3 text-[#D90036] dark:text-[#FF4D73]" />
                                      Tailor CV ({proPrice} Pro)
                                    </>
                                  ) : copiedCvCoId === c.id ? (
                                    <>
                                      <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                      Copied CV Prompt
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      Copy Tailor CV Prompt
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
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
            <div className="mt-5 space-y-4">
              <div className="flex flex-col gap-3 rounded-xl border border-stone-200/90 bg-white p-4 sm:flex-row sm:items-end sm:justify-between dark:border-white/10 dark:bg-[#141417]">
                <div className="min-w-0 flex-1">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Notification Gmail
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      type="email"
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await apiFetch('/api/signals/me', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ notifyEmail }),
                        });
                        const d = await r.json();
                        setBanner(d.ok ? { kind: 'ok', text: 'Notification Gmail saved.' } : { kind: 'err', text: d.error });
                      }}
                      className="h-9 shrink-0 rounded-lg bg-stone-900 px-4 text-xs font-medium text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white"
                    >
                      Save
                    </button>
                  </div>
                </div>
                <div className="text-xs tabular-nums text-stone-500 dark:text-stone-400">
                  Active:{' '}
                  <strong className="font-semibold text-stone-900 dark:text-stone-100">{activeWatcherCount}</strong> /{' '}
                  {planConfig.maxWatchers}
                </div>
              </div>

              {watchers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200/90 bg-white/60 p-8 text-center text-xs text-stone-500 dark:border-white/10 dark:bg-[#141417]/60 dark:text-stone-400">
                  No Gmail alerts saved yet. Run a search in Find Job Signals and click Save Alert to receive automated digests.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {watchers.map((w) => (
                    <div
                      key={w.id}
                      className="flex flex-col gap-3 rounded-xl border border-stone-200/90 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#141417]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              w.is_active ? 'bg-emerald-500' : 'bg-stone-300 dark:bg-stone-600'
                            }`}
                          />
                          <span className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                            {w.name}
                          </span>
                        </div>
                        <div className="mt-1 pl-3.5 text-xs text-stone-500 dark:text-stone-400">
                          {w.frequency} · {(w.countries || []).join(', ')} · {w.workplace_type}
                          {w.industries?.length ? ` · ${w.industries.join(', ')}` : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 pl-3.5 sm:pl-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch('/api/signals/watchers', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ id: w.id, isActive: !w.is_active }),
                            });
                            loadAll();
                          }}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-stone-200/90 bg-white px-3 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10"
                        >
                          {w.is_active ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                          {w.is_active ? 'Pause' : 'Resume'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/signals/watchers?id=${encodeURIComponent(w.id)}`, { method: 'DELETE' });
                            loadAll();
                          }}
                          aria-label={`Delete alert ${w.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:text-stone-500 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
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
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium tabular-nums text-stone-600 sm:text-sm dark:text-stone-400">
                  <strong className="font-semibold text-stone-900 dark:text-stone-100">{leads.length}</strong> unlocked decision-makers
                </span>
                <button
                  type="button"
                  disabled={!leads.length}
                  onClick={exportCsv}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-stone-900 px-3.5 text-xs font-medium text-white transition hover:bg-stone-800 disabled:opacity-40 dark:bg-stone-100 dark:text-stone-950 dark:hover:bg-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>

              {leads.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-200/90 bg-white/60 p-8 text-center text-xs text-stone-500 dark:border-white/10 dark:bg-[#141417]/60 dark:text-stone-400">
                  No saved leads yet. Select hiring companies in Find Job Signals and click Enrich Decision-Makers.
                </div>
              ) : (
                <>
                  {/* Mobile Card Layout (<md) */}
                  <div className="space-y-2.5 md:hidden">
                    {leads.map((l) => (
                      <div
                        key={l.id}
                        className="rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                              {l.contact_name || '—'}
                            </div>
                            <div className="truncate text-xs text-stone-500 dark:text-stone-400">{l.contact_title}</div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/signals/leads?id=${encodeURIComponent(l.id)}`, { method: 'DELETE' });
                              loadAll();
                            }}
                            aria-label={`Delete lead ${l.contact_name}`}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-stone-400 hover:bg-rose-50 hover:text-rose-600 dark:text-stone-500 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="mt-2.5 space-y-1 border-t border-stone-100 pt-2.5 text-xs dark:border-white/[0.07]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-stone-800 dark:text-stone-200">{l.company_name}</span>
                            {l.linkedin_industry && (
                              <span className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                                {l.linkedin_industry}
                              </span>
                            )}
                          </div>
                          <div className="font-medium text-[#D90036] dark:text-[#FF4D73]">{l.job_title}</div>
                          <div className="break-all text-stone-600 dark:text-stone-300">{l.email}</div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {l.linkedin_url && (
                            <a
                              href={l.linkedin_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-stone-200/90 px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-white/10 dark:text-stone-300 dark:hover:bg-white/[0.06]"
                            >
                              LinkedIn <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {planConfig.copyForAi && (
                            <button
                              type="button"
                              onClick={() => copyForAi(l)}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-stone-200/90 bg-stone-50 px-2.5 text-xs font-medium text-stone-800 hover:bg-stone-100 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10"
                            >
                              {copiedLeadId === l.id ? (
                                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copiedLeadId === l.id ? 'Copied' : 'Copy for AI'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table Layout (md+) */}
                  <div className="hidden overflow-x-auto rounded-xl border border-stone-200/90 bg-white md:block dark:border-white/10 dark:bg-[#141417]">
                    <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-stone-200/90 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-stone-400">
                          <th className="px-4 py-2.5">Decision Maker</th>
                          <th className="px-4 py-2.5">Company</th>
                          <th className="px-4 py-2.5">Hiring Signal</th>
                          <th className="px-4 py-2.5">Contact</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-white/[0.06]">
                        {leads.map((l) => (
                          <tr key={l.id} className="transition hover:bg-stone-50/70 dark:hover:bg-white/[0.02]">
                            <td className="px-4 py-3">
                              <div className="font-medium text-stone-900 dark:text-stone-100">{l.contact_name || '—'}</div>
                              <div className="text-xs text-stone-500 dark:text-stone-400">{l.contact_title}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-stone-900 dark:text-stone-100">{l.company_name}</div>
                              <div className="text-xs text-stone-500 dark:text-stone-400">{l.linkedin_industry}</div>
                            </td>
                            <td className="px-4 py-3 text-xs font-medium text-[#D90036] dark:text-[#FF4D73]">
                              {l.job_title}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div className="text-stone-800 dark:text-stone-200">{l.email}</div>
                              {l.linkedin_url && (
                                <a
                                  href={l.linkedin_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-0.5 text-stone-500 underline hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                                >
                                  LinkedIn
                                </a>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {planConfig.copyForAi && (
                                  <button
                                    type="button"
                                    onClick={() => copyForAi(l)}
                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10"
                                  >
                                    {copiedLeadId === l.id ? (
                                      <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3 w-3" />
                                    )}
                                    {copiedLeadId === l.id ? 'Copied' : 'Copy for AI'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await apiFetch(`/api/signals/leads?id=${encodeURIComponent(l.id)}`, { method: 'DELETE' });
                                    loadAll();
                                  }}
                                  aria-label={`Delete lead ${l.contact_name}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:text-stone-500 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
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
                </>
              )}
            </div>
          )}

          {/* TAB 4: COLD OUTREACH AI PROMPTS PDF (LOCKED TEASER FOR FREE, DOWNLOAD FOR PAID) */}
          {tab === 'playbook' && (
            <div
              className="relative mt-5 space-y-4 select-none print:hidden"
              onCopy={(e) => {
                if (!profile?.playbook_unlocked) e.preventDefault();
              }}
              onCut={(e) => {
                if (!profile?.playbook_unlocked) e.preventDefault();
              }}
              onDragStart={(e) => {
                if (!profile?.playbook_unlocked) e.preventDefault();
              }}
              onContextMenu={(e) => {
                if (!profile?.playbook_unlocked) e.preventDefault();
              }}
            >
              {!profile?.playbook_unlocked && windowHidden && (
                <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-stone-950/95 px-6 text-center text-white backdrop-blur-md">
                  <Lock className="h-7 w-7 text-[#FF4D73]" />
                  <div className="mt-3 text-base font-semibold">Preview Protected</div>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-stone-300">
                    Screenshots, printing, and copying are disabled on the free preview. Click back into the window to continue or activate a plan to download the full PDF.
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-4 rounded-xl border border-stone-200/90 bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#141417]">
                <div className="max-w-xl min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    <FileText className="h-3.5 w-3.5 text-[#D90036] dark:text-[#FF4D73]" />
                    {profile?.playbook_unlocked
                      ? profile.playbook_tier === 'complete'
                        ? `Complete Playbook Unlocked · ${proPrice} Pro`
                        : `Core Playbook Unlocked · ${starterPrice} Starter`
                      : 'Locked Teaser Preview · Copy Disabled'}
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                    Cold Outreach Frameworks, Cold Calling Scripts &amp; AI Prompts PDF
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-stone-600 sm:text-sm dark:text-stone-400">
                    Built for ChatGPT, Claude &amp; Gemini. Paste any enriched lead from your CSV and generate peer-to-peer cold emails, LinkedIn DMs, 20-second cold call scripts, and objection rebuttals in 10 seconds.
                  </p>
                </div>

                {profile?.playbook_unlocked ? (
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#D90036] px-5 text-xs font-medium text-white transition hover:bg-[#B3002C] sm:w-auto sm:text-sm"
                  >
                    <Download className="h-4 w-4" />
                    Download Your PDF
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openWiseCheckout('unlimited_50')}
                    className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#D90036] px-5 text-xs font-medium text-white transition hover:bg-[#B3002C] sm:w-auto sm:text-sm"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Unlock PDF ({starterPrice} or {proPrice})
                  </button>
                )}
              </div>

              {/* Teaser Grid of What's Inside the PDF */}
              <div className="relative grid gap-4 md:grid-cols-2">
                {[
                  {
                    badge: 'Starter & Pro · Cold Email',
                    title: '4 Anti-Sales Cold Email Frameworks + AI Prompts',
                    visible: 'Josh Braun 4T (Poke The Bear), Will Allred 50-Word Frictionless, Chris Voss No-Oriented, & Operator Before-After-Bridge.',
                    blurred: '████ ██ █ ██████ █████████ ██████████ ███████ █ ████-██-████ ████ █████ █████ ██ █████ ███████████ {{Job Title}} ███ {{Matched Keywords}}...',
                  },
                  {
                    badge: 'Starter & Pro · Cold Calling',
                    title: '5 Spoken 20-Second Cold Call Openers + Scripts',
                    visible: 'Josh Braun 20-Sec Opener, 30MPC Interruption, Chris Voss Tactical Empathy, Benjamin Dennehy Brutal Honesty, & Morgan Ingram.',
                    blurred: '███ {{First Name}}, ████ █ ██████ ███ ███ ██ ███ ████. ███ ██ ███████ ███ ██ ██ ████ ███ ███ ████ {{Job Title}} ████ ██████ ██ ███...',
                  },
                  {
                    badge: 'Pro Complete · Objection Handling',
                    title: '6 VA & Freelancer Hiring-Manager Objection Rebuttals',
                    visible: 'Word-for-word responses for "Just apply on LinkedIn", "We only want full-time W-2", "Email your resume", "100+ applicants", & "What’s your rate?".',
                    blurred: '███████ ████—█ ███████ ████ ███████. ███ ████ ██████ █ ██████ ██ ███████ ████ ███+ ███████ ███████ █████ █ ███████ ███ {{Matched Keywords}}...',
                  },
                  {
                    badge: 'Pro Complete · Multi-Channel + Master Prompt',
                    title: 'LinkedIn Frameworks, 3-Touch Follow-Ups & Master AI Prompt',
                    visible: 'Justin Welsh <220-char Connection Note, 90-Sec Loom Teardown DM, Day 3/7/14 Breakup Sequence, + All-In-One Master System Prompt.',
                    blurred: '████ █ █████ █ ████ ████ ██ ███ ███████ █████████ ██████: 1. ████ █████ #1 (<60 █████) 2. ███ 3 ████ ██████-██ 3. ████████ ████...',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="rounded-xl border border-stone-200/90 bg-white p-4 sm:p-5 dark:border-white/10 dark:bg-[#141417]"
                  >
                    <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">{item.badge}</div>
                    <h3 className="mt-1.5 text-sm font-semibold text-stone-900 sm:text-base dark:text-stone-100">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-stone-600 dark:text-stone-400">{item.visible}</p>
                    <div className="relative mt-3 overflow-hidden rounded-lg border border-stone-200/80 bg-stone-950 p-3 dark:border-white/10 dark:bg-[#0B0B0D]">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        AI Prompt Preview
                      </div>
                      <p
                        className={`mt-1 break-words font-mono text-xs leading-5 text-stone-300 ${
                          profile?.playbook_unlocked ? '' : 'pointer-events-none blur-[5px]'
                        }`}
                      >
                        {item.blurred}
                      </p>
                      {!profile?.playbook_unlocked && (
                        <div className="absolute inset-0 flex items-center justify-center bg-stone-950/55 px-3">
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-stone-900/95 px-2.5 py-1 text-[11px] font-medium text-stone-100">
                            <Lock className="h-3 w-3 shrink-0 text-[#FF4D73]" />
                            Subscribe ({starterPrice} or {proPrice}) to unlock &amp; download
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: NIGHTMARE INTERVIEW SIMULATOR (ARM + STAR) */}
          {tab === 'interview' && (
            <div className="mt-5">
              <NightmareInterviewSimulator
                allUnlocked={Boolean(planActive && profile?.is_unlimited)}
                onUpgradeClick={() => openWiseCheckout('unlimited_50')}
              />
            </div>
          )}
        </main>
      </div>

      {/* Locked Feature Demo Video + Calendly Modal */}
      {lockedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-stone-200/90 bg-white p-4 shadow-xl sm:p-6 dark:border-white/10 dark:bg-[#141417]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  <Lock className="h-3 w-3 text-[#D90036] dark:text-[#FF4D73]" />
                  {lockedModal.group} · Product Demo
                </div>
                <h3 className="mt-1 text-lg font-semibold tracking-tight text-stone-900 sm:text-xl dark:text-stone-100">
                  Unlock {lockedModal.label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLockedModal(null)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:text-stone-500 dark:hover:bg-white/[0.06] dark:hover:text-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Product Demo Video Player */}
            <div className="mt-4 overflow-hidden rounded-lg border border-stone-200/90 bg-stone-950 dark:border-white/10">
              <video
                src="/videos/product-demo.mp4"
                controls
                autoPlay
                muted
                playsInline
                preload="auto"
                className="aspect-video w-full object-cover"
              />
            </div>

            <p className="mt-4 text-sm leading-relaxed text-stone-600 dark:text-stone-400">{lockedModal.pitch}</p>
            <ul className="mt-3 grid gap-2 border-t border-stone-100 pt-3 text-xs text-stone-700 sm:grid-cols-2 sm:text-sm dark:border-white/[0.07] dark:text-stone-300">
              {lockedModal.bullets.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#D90036] dark:text-[#FF4D73]" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <a
                href={process.env.NEXT_PUBLIC_CALENDLY_URL || 'https://calendly.com/bpogtm/30min'}
                target="_blank"
                rel="noreferrer"
                className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#D90036] px-4 text-sm font-medium text-white transition hover:bg-[#B3002C]"
              >
                <Calendar className="h-4 w-4" />
                Schedule a Meeting on Calendly
              </a>
              <button
                type="button"
                onClick={() => setLockedModal(null)}
                className="h-10 rounded-lg border border-stone-200/90 bg-white px-4 text-sm font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/10"
              >
                Back to Job Signals
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wise QR Checkout Modal ($39 vs $50) */}
      {wiseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-stone-200/90 bg-white p-4 shadow-xl sm:p-6 dark:border-white/10 dark:bg-[#141417]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold tracking-tight text-stone-900 sm:text-xl dark:text-stone-100">
                  Activate Job Signals via Wise QR
                </h2>
                <p className="mt-1 text-xs text-stone-600 sm:text-sm dark:text-stone-400">
                  Select {starterPrice} Starter or {proPrice} Unlimited Pro, scan Wise QR, and upload your receipt screenshot.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <CurrencySwitcher compact />
                <button
                  type="button"
                  onClick={() => setWiseModalOpen(false)}
                  aria-label="Close modal"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:text-stone-500 dark:hover:bg-white/[0.06] dark:hover:text-stone-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {currency !== 'USD' && (
              <p className="mt-2.5 text-[11px] text-stone-500 dark:text-stone-400">
                Showing approx. local prices in {currency} — billed in USD via Wise.
              </p>
            )}

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setWisePlan('starter_39')}
                className={`rounded-lg border p-3.5 text-left transition ${
                  wisePlan === 'starter_39'
                    ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900 dark:border-stone-200 dark:bg-white/[0.06] dark:ring-stone-200'
                    : 'border-stone-200/90 hover:border-stone-300 dark:border-white/10 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    Starter — {starterPrice}
                  </span>
                  {currency !== 'USD' && (
                    <span className="text-[11px] font-medium tabular-nums text-stone-500 dark:text-stone-400">
                      ${STANDALONE_PLANS.starter_39.priceUsd} USD
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
                  100 credits · 2 Gmail alerts (48h) · Core PDF
                </div>
              </button>
              <button
                type="button"
                onClick={() => setWisePlan('unlimited_50')}
                className={`rounded-lg border p-3.5 text-left transition ${
                  wisePlan === 'unlimited_50'
                    ? 'border-[#D90036] bg-rose-50/40 ring-1 ring-[#D90036] dark:border-[#FF4D73] dark:bg-rose-500/10 dark:ring-[#FF4D73]'
                    : 'border-stone-200/90 hover:border-stone-300 dark:border-white/10 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    Unlimited Pro — {proPrice}
                  </span>
                  <span className="rounded bg-[#D90036] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    Popular
                  </span>
                </div>
                {currency !== 'USD' && (
                  <div className="mt-0.5 text-[11px] font-medium tabular-nums text-stone-500 dark:text-stone-400">
                    Billed as ${STANDALONE_PLANS.unlimited_50.priceUsd} USD
                  </div>
                )}
                <div className="mt-0.5 text-xs text-stone-600 dark:text-stone-400">
                  150/day Unlimited* · 8 daily alerts · Copy for AI · Complete PDF
                </div>
              </button>
            </div>

            {wiseDone ? (
              <div className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                <CheckCircle2 className="mb-2 h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <strong>Receipt submitted ({wiseRef}).</strong> Once verified in Wise, your Job Signals plan and AI Prompts PDF unlock automatically.
              </div>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-[180px_1fr]">
                <div className="flex flex-col items-center justify-center rounded-lg border border-stone-200/90 bg-stone-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/wise-qr.png"
                    alt="Wise QR"
                    className="h-36 w-36 rounded-md bg-white object-contain p-1.5 sm:h-40 sm:w-40"
                  />
                  <div className="mt-2 text-center text-xs font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    Send ${STANDALONE_PLANS[wisePlan].priceUsd}.00 USD
                    {currency !== 'USD' && (
                      <div className="mt-0.5 text-[11px] font-normal text-stone-500 dark:text-stone-400">
                        ≈ {formatPrice(STANDALONE_PLANS[wisePlan].priceUsd)} {currency}
                      </div>
                    )}
                  </div>
                </div>
                <form onSubmit={handleWiseSubmit} className="min-w-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/90 bg-stone-50 px-3 py-2 dark:border-white/10 dark:bg-white/[0.03]">
                    <div className="min-w-0">
                      <div className="text-[11px] text-stone-500 dark:text-stone-400">Wise Reference Code</div>
                      <code className="text-sm font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                        {wiseRef}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(wiseRef);
                        setWiseCopied(true);
                        setTimeout(() => setWiseCopied(false), 1800);
                      }}
                      className="h-7 shrink-0 rounded-md border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-stone-200 dark:hover:bg-white/10"
                    >
                      {wiseCopied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    placeholder="Wise Sender Name *"
                    className="h-9 w-full rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                  />
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      value={transferId}
                      onChange={(e) => setTransferId(e.target.value)}
                      placeholder="Transfer ID (optional)"
                      className="h-9 w-full rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-500 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-white/30"
                    />
                    <label className="flex h-9 cursor-pointer items-center gap-2 truncate rounded-lg border border-dashed border-stone-300 bg-stone-50 px-3 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-white/15 dark:bg-white/[0.03] dark:text-stone-300 dark:hover:bg-white/[0.06]">
                      <Upload className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{receiptFile ? receiptFile.name : 'Upload Screenshot'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf"
                        className="sr-only"
                        onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                  {wiseErr && <p className="text-xs text-rose-600 dark:text-rose-400">{wiseErr}</p>}
                  <button
                    type="submit"
                    disabled={wiseSubmitting}
                    className="h-10 w-full rounded-lg bg-[#D90036] text-sm font-medium text-white transition hover:bg-[#B3002C] disabled:opacity-50"
                  >
                    {wiseSubmitting ? 'Submitting...' : `Submit $${STANDALONE_PLANS[wisePlan].priceUsd} Wise Payment`}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

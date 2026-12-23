'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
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
  Lock,
  LogOut,
  Mail,
  Mic,
  Pause,
  Phone,
  Play,
  Radio,
  Search,
  Send,
  Sparkles,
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

export function StandaloneSignalsWorkspace() {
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

  // Workspace tabs inside Lead Finder -> Job Signals
  const [tab, setTab] = useState<'search' | 'alerts' | 'leads' | 'playbook' | 'interview'>('search');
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
      setWiseModalOpen(true);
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
      setBanner({ kind: 'ok', text: `Gmail alert saved! New matches will be emailed to ${notifyEmail}.` });
      loadAll();
    }
  };

  const handleEnrich = async () => {
    const hasTrialCredits = !planActive && (profile?.enrichment_credits ?? 0) > 0;
    if (!planActive && !hasTrialCredits) {
      setWiseModalOpen(true);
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
        setBanner({ kind: 'ok', text: `Unlocked ${data.count || 0} decision-maker(s) and saved to your Leads tab!` });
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

  if (!authReady) {
    return <div className="flex min-h-screen items-center justify-center bg-[#FAF9F5] text-sm text-stone-500">Loading Appointmentlyy...</div>;
  }

  // Signed-out login screen inside app.appointmentlyy.com/signals (Google-only)
  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F5] px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#D90036]">
            <Bell className="h-3.5 w-3.5" />
            Appointmentlyy · VA &amp; Freelancer Edition
          </div>
          <h1 className="mt-4 text-2xl font-bold text-stone-900">Sign in to Job Signals</h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Sign in with your Google (Gmail) account to access Lead Finder → Job Signals, save Gmail alerts, and download your AI Prompts PDF.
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
            className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-stone-900 text-sm font-semibold text-white hover:bg-stone-800"
          >
            <Sparkles className="h-4 w-4" />
            Continue with Google (Gmail)
          </button>

          <p className="mt-4 text-center text-xs text-stone-500">
            1 active device per account · Gmail required for automated hiring alerts.
          </p>

          {loginErr && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
              {loginErr}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#FAF9F5] text-stone-900">
      {/* ==================================================================== */}
      {/* Appointmentlyy Sidebar — Only Lead Finder > Job Signals is unlocked; */}
      {/* all other platform features are visible & greyed out to drive upsell */}
      {/* ==================================================================== */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-stone-200 bg-white lg:flex">
        <div className="border-b border-stone-200 px-5 py-4">
          <div className="text-base font-bold tracking-tight text-stone-900">Appointmentlyy</div>
          <div className="mt-0.5 inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-[#D90036]">
            VA &amp; Freelancer Edition
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {/* Active Section: Lead Finder -> Job Signals ONLY */}
          <div>
            <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Lead Finder
            </div>
            <div className="mt-1.5 space-y-1">
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg bg-stone-900 px-3 py-2 text-left text-sm font-semibold text-white"
              >
                <span className="flex items-center gap-2.5">
                  <Search className="h-4 w-4 text-[#FF0943]" />
                  Job Signals
                </span>
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  Active
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setLockedModal({
                    id: 'icp-finder',
                    label: '700M+ B2B ICP Lead Finder',
                    group: 'Lead Finder',
                    icon: Users,
                    pitch: 'Build unlimited private B2B prospect lists from 700M+ verified decision-makers by headcount, revenue, funding & tech stack.',
                    bullets: ['AI natural-language filter builder', 'Direct dials + verified work emails', 'Auto-assign lists to sequences'],
                  })
                }
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium text-stone-400 opacity-65 transition hover:bg-stone-100 hover:opacity-100"
              >
                <span className="flex items-center gap-2.5">
                  <Users className="h-4 w-4" />
                  ICP Lead Finder
                </span>
                <Lock className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Greyed-out Locked Appointmentlyy Platform Tools */}
          {(['Sales Floor', 'Training & AI', 'Automation'] as const).map((group) => (
            <div key={group}>
              <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                {group}
              </div>
              <div className="mt-1.5 space-y-0.5">
                {LOCKED_TOOLS.filter((t) => t.group === group).map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => setLockedModal(tool)}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium text-stone-400 opacity-65 transition hover:bg-stone-100 hover:text-stone-700 hover:opacity-100"
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{tool.label}</span>
                      </span>
                      <Lock className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-stone-200 p-3">
          <div className="rounded-xl bg-stone-950 p-3.5 text-white">
            <div className="text-xs font-semibold">Want the full GTM Suite?</div>
            <p className="mt-1 text-[11px] leading-4 text-stone-400">
              Watch our product demo &amp; unlock AI Dialer, Cold Email &amp; LinkedIn sequences.
            </p>
            <button
              type="button"
              onClick={() =>
                setLockedModal({
                  id: 'full-suite',
                  label: 'Full Appointmentlyy GTM Suite',
                  group: 'Full Platform',
                  icon: Sparkles,
                  pitch: 'Watch how Appointmentlyy combines 700M+ B2B leads, AI cold calling with live rebuttals, automated email & LinkedIn outreach, and AI buyer sparring in one workspace.',
                  bullets: [
                    'AI Dialer with sub-second live objection rebuttals',
                    'Automated Cold Email & LinkedIn multi-channel sequences',
                    'AI Buyer Practice Arena + Unified Inbox & Pipeline CRM',
                  ],
                })
              }
              className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-[#D90036] text-xs font-semibold text-white hover:bg-[#B3002C]"
            >
              <Play className="h-3 w-3" />
              Unlock More Tools
            </button>
          </div>
        </div>
      </aside>

      {/* ==================================================================== */}
      {/* Main Content: Lead Finder -> Job Signals                             */}
      {/* ==================================================================== */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-5 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-bold text-stone-900">Lead Finder / Job Signals</span>
            <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
              {planActive ? planConfig.name : 'Free Preview'}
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
            {profile?.playbook_unlocked ? (
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                <FileText className="h-3.5 w-3.5 text-[#D90036]" />
                Download AI Prompts PDF
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setWiseRef(`SIG-${Math.floor(1000 + Math.random() * 9000)}`);
                  setWiseModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#D90036] px-4 text-xs font-semibold text-white hover:bg-[#B3002C]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {pendingRef ? `Pending Wise (${pendingRef})` : 'Activate Plan ($39 / $50)'}
              </button>
            )}

            <button
              type="button"
              onClick={async () => {
                window.localStorage.removeItem('js_device_session_id');
                setDeviceSessionId(null);
                await supabase.auth.signOut();
              }}
              className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
          {/* Plan & Remaining Credits Counter Widget */}
          <div className="mb-5 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:grid-cols-3">
            {/* Credits / Daily Fair-Use Counter */}
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-stone-600">
                  {!planActive
                    ? 'Free Trial — Enrichment Credits'
                    : profile?.is_unlimited
                      ? 'Unlimited Pro — Daily Fair-Use Allowance'
                      : 'Starter Plan — Monthly Enrichment Credits'}
                </span>
                <span className="tabular-nums text-stone-900">
                  {!planActive
                    ? `${profile?.enrichment_credits ?? 0} / 2 free trial left`
                    : profile?.is_unlimited
                      ? `${Math.max(0, (profile.daily_enrichment_cap || 150) - todayEnriched)} / ${profile.daily_enrichment_cap || 150} left today`
                      : `${profile?.enrichment_credits ?? 0} / 100 remaining`}
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                <div
                  className={`h-full rounded-full transition-all ${
                    !planActive
                      ? (profile?.enrichment_credits ?? 0) > 0
                        ? 'bg-amber-500'
                        : 'bg-[#D90036]'
                      : profile?.is_unlimited
                        ? 'bg-emerald-600'
                        : (profile?.enrichment_credits ?? 0) <= 15
                          ? 'bg-[#D90036]'
                          : 'bg-stone-900'
                  }`}
                  style={{
                    width: !planActive
                      ? `${Math.min(100, Math.round(((profile?.enrichment_credits ?? 0) / 2) * 100))}%`
                      : profile?.is_unlimited
                        ? `${Math.min(100, Math.round((Math.max(0, (profile.daily_enrichment_cap || 150) - todayEnriched) / (profile.daily_enrichment_cap || 150)) * 100))}%`
                        : `${Math.min(100, Math.round(((profile?.enrichment_credits ?? 0) / 100) * 100))}%`,
                  }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                <span>
                  {!planActive
                    ? (profile?.enrichment_credits ?? 0) > 0
                      ? 'Try enriching up to 2 decision-makers free! Activate Starter ($39) or Unlimited Pro ($50) for full access + PDF.'
                      : 'You used both free trial credits — activate Starter ($39 · 100 credits) or Unlimited Pro ($50 · 150/day).'
                    : profile?.is_unlimited
                      ? `Used ${todayEnriched} today · Resets daily at 00:00 UTC (~4,500/mo capacity).`
                      : `Each unlocked decision-maker uses 1 credit.`}
                </span>
                {(!planActive || !profile?.is_unlimited) && (
                  <button
                    type="button"
                    onClick={() => {
                      setWisePlan('unlimited_50');
                      setWiseRef(`SIG-${Math.floor(1000 + Math.random() * 9000)}`);
                      setWiseModalOpen(true);
                    }}
                    className="font-semibold text-[#D90036] hover:underline"
                  >
                    {planActive ? 'Upgrade to Unlimited ($50) →' : 'Activate via Wise QR →'}
                  </button>
                )}
              </div>
            </div>

            {/* Gmail Alerts Counter */}
            <div className="flex flex-col justify-between rounded-xl border border-stone-100 bg-stone-50 px-3.5 py-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
                <span>Gmail Alerts</span>
                <span className="tabular-nums text-stone-900">
                  {watchers.filter((w) => w.is_active).length} / {planConfig.maxWatchers}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-stone-500">
                {planActive
                  ? profile?.is_unlimited
                    ? 'Daily priority digest · Up to 5 industries/alert'
                    : 'Every 48 hrs · Up to 2 industries/alert'
                  : 'Locked on Free Preview'}
              </div>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-4">
            {[
              { id: 'search' as const, label: 'Find Job Signals', icon: Search },
              { id: 'alerts' as const, label: `My Gmail Alerts (${watchers.length})`, icon: Bell },
              { id: 'leads' as const, label: `Saved Leads & CSV (${leads.length})`, icon: Users },
              {
                id: 'playbook' as const,
                label: profile?.playbook_unlocked ? 'AI Prompts PDF (Unlocked)' : 'AI Prompts PDF (Preview)',
                icon: FileText,
              },
              {
                id: 'interview' as const,
                label: 'Nightmare Interview Prep',
                icon: Mic,
              },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold transition ${
                    tab === t.id ? 'bg-stone-900 text-white' : 'bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {banner && (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-sm font-medium ${
                banner.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              {banner.text}
            </div>
          )}

          {/* TAB 1: SEARCH */}
          {tab === 'search' && (
            <div className="mt-5 space-y-5">
              <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="text-base font-bold text-stone-900">Enter the exact job role you prefer</h1>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVaProfileOpen((o) => !o)}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
                        hasVaProfile(vaProfile)
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {hasVaProfile(vaProfile) ? 'VA Profile Active (Fit Score On)' : 'Set VA Profile for Fit Score'}
                    </button>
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
                </div>

                {vaProfileOpen && (
                  <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-stone-900">
                        My VA Profile (Saved Locally · Powers Instant Fit Score &amp; Tailor CV Prompt)
                      </div>
                      <button type="button" onClick={() => setVaProfileOpen(false)} className="text-xs text-stone-500 hover:text-stone-900">
                        Close
                      </button>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        value={vaProfile.fullName}
                        onChange={(e) => setVaProfile({ ...vaProfile, fullName: e.target.value })}
                        placeholder="Your Name (e.g. Maria Santos)"
                        className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs"
                      />
                      <input
                        type="text"
                        value={vaProfile.headline}
                        onChange={(e) => setVaProfile({ ...vaProfile, headline: e.target.value })}
                        placeholder="Your Niche (e.g. Executive Assistant & CRM Specialist)"
                        className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs"
                      />
                      <input
                        type="text"
                        value={vaProfile.skillsCsv}
                        onChange={(e) => setVaProfile({ ...vaProfile, skillsCsv: e.target.value })}
                        placeholder="Core Skills (comma-separated: Bookkeeper, Inbox Triage, Calendar...)"
                        className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs"
                      />
                      <input
                        type="text"
                        value={vaProfile.toolsCsv}
                        onChange={(e) => setVaProfile({ ...vaProfile, toolsCsv: e.target.value })}
                        placeholder="Tools You Know (GoHighLevel, Xero, HubSpot, Zapier, Shopify...)"
                        className="h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={vaProfile.keyWins}
                      onChange={(e) => setVaProfile({ ...vaProfile, keyWins: e.target.value })}
                      placeholder="1-2 real client wins or metrics (used honestly in your Tailor CV Prompt)..."
                      className="mt-3 w-full rounded-lg border border-stone-300 bg-white p-2.5 text-xs"
                    />
                    <div className="mt-2.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          saveVaProfile(vaProfile);
                          setVaProfileOpen(false);
                          setBanner({ kind: 'ok', text: 'VA Profile saved locally! Fit Scores & Tailor CV Prompts are now personalized to your skills.' });
                        }}
                        className="h-8 rounded-full bg-stone-900 px-4 text-xs font-semibold text-white hover:bg-stone-800"
                      >
                        Save VA Profile
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {mode === 'role' ? (
                    <div>
                      <label className="block text-xs font-semibold text-stone-700">
                        Manual Job Role Entry (comma-separated)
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
                            className="rounded-full border border-stone-200 bg-stone-50 px-2.5 py-0.5 text-[11px] font-medium text-stone-600 hover:border-stone-400"
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-semibold text-stone-700">
                        Tools / Skills inside Job Description
                      </label>
                      <input
                        type="text"
                        value={descriptionQuery}
                        onChange={(e) => setDescriptionQuery(e.target.value)}
                        placeholder="e.g. GoHighLevel, Klaviyo, QuickBooks, HubSpot"
                        className="mt-1.5 h-10 w-full rounded-xl border border-stone-300 px-3 text-sm outline-none focus:border-stone-900"
                      />
                    </div>
                  )}

                  {/* 441 LinkedIn Industry Multi-Select */}
                  <div className="relative">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-stone-700">
                        LinkedIn Industries (up to {planConfig.maxIndustriesPerWatcher})
                      </label>
                      {industries.length > 0 && (
                        <button type="button" onClick={() => setIndustries([])} className="text-xs text-stone-500 hover:text-stone-900">
                          Clear
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIndOpen((o) => !o)}
                      className="mt-1.5 flex min-h-10 w-full items-center justify-between gap-2 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-left text-sm"
                    >
                      <div className="flex flex-wrap gap-1">
                        {industries.length === 0 ? (
                          <span className="text-stone-400">All 441 LinkedIn industries</span>
                        ) : (
                          industries.map((ind) => (
                            <span key={ind} className="inline-flex items-center gap-1 rounded-full bg-stone-900 px-2.5 py-0.5 text-xs text-white">
                              {ind}
                              <X
                                className="h-3 w-3 cursor-pointer"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleIndustry(ind);
                                }}
                              />
                            </span>
                          ))
                        )}
                      </div>
                      <ChevronDown className="h-4 w-4 shrink-0 text-stone-400" />
                    </button>

                    {indOpen && (
                      <div className="absolute z-30 mt-2 w-full rounded-xl border border-stone-200 bg-white p-3 shadow-lg">
                        <input
                          type="text"
                          value={indSearch}
                          onChange={(e) => setIndSearch(e.target.value)}
                          placeholder="Search all 441 LinkedIn industries..."
                          className="h-9 w-full rounded-lg border border-stone-200 px-3 text-sm outline-none focus:border-stone-900"
                        />
                        {!indSearch.trim() && (
                          <div className="mt-2 flex flex-wrap gap-1 border-b border-stone-100 pb-2">
                            {POPULAR_FREELANCER_INDUSTRIES.map((ind) => (
                              <button
                                key={ind}
                                type="button"
                                onClick={() => toggleIndustry(ind)}
                                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                  industries.includes(ind)
                                    ? 'border-stone-900 bg-stone-900 text-white'
                                    : 'border-stone-200 bg-stone-50 text-stone-700'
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
                              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-stone-800 hover:bg-stone-100"
                            >
                              <span>{ind}</span>
                              {industries.includes(ind) && <Check className="h-3.5 w-3.5 text-emerald-700" />}
                            </button>
                          ))}
                        </div>
                        <div className="mt-2 flex justify-end border-t border-stone-100 pt-2">
                          <button type="button" onClick={() => setIndOpen(false)} className="rounded-full bg-stone-900 px-3 py-1 text-xs font-semibold text-white">
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-stone-100 pt-4">
                  <div className="flex items-center gap-1.5">
                    {COUNTRIES.map((code) => {
                      const on = countries.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setCountries(on ? countries.filter((x) => x !== code) : [...countries, code])}
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            on ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600'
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
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium"
                  >
                    <option value="any">Any Workplace</option>
                    <option value="remote">Remote Only</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="onsite">On-site</option>
                  </select>
                  <select
                    value={postedWithinDays}
                    onChange={(e) => setPostedWithinDays(Number(e.target.value))}
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-medium"
                  >
                    <option value={7}>Last 7 days</option>
                    <option value={14}>Last 14 days</option>
                    <option value={30}>Last 30 days</option>
                  </select>

                  <div className="ml-auto flex gap-2">
                    <button
                      type="button"
                      onClick={handleSaveAlert}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                    >
                      <Bell className="h-3.5 w-3.5 text-[#D90036]" />
                      Save Gmail Alert
                    </button>
                    <button
                      type="button"
                      onClick={handleSearch}
                      disabled={searching}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#D90036] px-5 text-xs font-semibold text-white hover:bg-[#B3002C] disabled:opacity-50"
                    >
                      <Search className="h-3.5 w-3.5" />
                      {searching ? 'Searching...' : 'Find Signals'}
                    </button>
                  </div>
                </div>
              </div>

              {companies.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-stone-700">
                      {companies.length} hiring companies ({selectedIds.length} selected)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedIds(selectedIds.length === companies.length ? [] : companies.map((c) => c.id))}
                        className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold"
                      >
                        {selectedIds.length === companies.length ? 'Clear' : 'Select All'}
                      </button>
                      <button
                        type="button"
                        disabled={!selectedIds.length || enriching}
                        onClick={handleEnrich}
                        className="rounded-full bg-stone-900 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                      >
                        {enriching ? 'Enriching...' : `Enrich Decision-Makers (${selectedIds.length})`}
                      </button>
                    </div>
                  </div>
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
                        onClick={() => setSelectedIds(checked ? selectedIds.filter((x) => x !== c.id) : [...selectedIds, c.id])}
                        className={`cursor-pointer rounded-xl border bg-white p-4 ${checked ? 'border-stone-900 ring-1 ring-stone-900' : 'border-stone-200'}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Building2 className="h-4 w-4 text-stone-400" />
                              <span className="font-bold text-stone-900">{c.companyName}</span>
                              {c.linkedinIndustry && (
                                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                                  {c.linkedinIndustry}
                                </span>
                              )}
                              {fit && (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                    fit.score >= 75
                                      ? 'bg-emerald-50 text-emerald-800'
                                      : fit.score >= 55
                                        ? 'bg-amber-50 text-amber-800'
                                        : 'bg-stone-100 text-stone-500'
                                  }`}
                                >
                                  {fit.score}% {fit.label}
                                </span>
                              )}
                            </div>
                            {top && <div className="mt-1 text-sm font-semibold text-[#D90036]">{top.title}</div>}
                            {top?.excerpts?.[0] && <p className="mt-1 text-xs text-stone-600">{top.excerpts[0]}</p>}
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            {top?.primaryUrl && (
                              <a
                                href={top.primaryUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 rounded-full border border-stone-200 px-3 py-1 text-xs text-stone-600"
                              >
                                Job <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                            {top && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!isPro) {
                                    setWisePlan('unlimited_50');
                                    setWiseRef(`SIG-${Math.floor(1000 + Math.random() * 9000)}`);
                                    setWiseModalOpen(true);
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
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                  isPro
                                    ? 'border-stone-300 bg-stone-50 text-stone-800 hover:bg-stone-100'
                                    : 'border-stone-200 bg-stone-50 text-stone-500 hover:border-stone-400'
                                }`}
                              >
                                {!isPro ? (
                                  <>
                                    <Lock className="h-3 w-3 text-[#D90036]" /> Tailor CV ($50 Pro)
                                  </>
                                ) : copiedCvCoId === c.id ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-700" /> Copied CV Prompt!
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" /> Copy Tailor CV Prompt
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
              )}
            </div>
          )}

          {/* TAB 2: GMAIL ALERTS */}
          {tab === 'alerts' && (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4">
                <div className="flex-1 min-w-[240px]">
                  <label className="block text-xs font-semibold text-stone-700">Notification Gmail</label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="email"
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                      className="h-9 flex-1 rounded-lg border border-stone-300 px-3 text-sm"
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
                      className="h-9 rounded-full bg-stone-900 px-4 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                </div>
                <div className="text-xs text-stone-500">
                  Active: <strong>{watchers.filter((w) => w.is_active).length}</strong> / {planConfig.maxWatchers}
                </div>
              </div>

              {watchers.map((w) => (
                <div key={w.id} className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4">
                  <div>
                    <div className="font-bold text-stone-900">{w.name}</div>
                    <div className="text-xs text-stone-500">
                      {w.frequency} · {(w.countries || []).join(', ')} · {w.workplace_type}
                      {w.industries?.length ? ` · ${w.industries.join(', ')}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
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
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-300 px-3 text-xs font-semibold"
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
                      className="p-2 text-stone-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: SAVED LEADS & CSV */}
          {tab === 'leads' && (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-stone-700">{leads.length} unlocked decision-makers</span>
                <button
                  type="button"
                  disabled={!leads.length}
                  onClick={exportCsv}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-stone-900 px-4 text-xs font-semibold text-white disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
                <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50 text-xs font-semibold text-stone-600">
                      <th className="px-4 py-3">Decision Maker</th>
                      <th className="px-4 py-3">Company</th>
                      <th className="px-4 py-3">Hiring Signal</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {leads.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{l.contact_name || '—'}</div>
                          <div className="text-xs text-stone-500">{l.contact_title}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{l.company_name}</div>
                          <div className="text-xs text-stone-500">{l.linkedin_industry}</div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#D90036]">{l.job_title}</td>
                        <td className="px-4 py-3 text-xs">
                          <div>{l.email}</div>
                          {l.linkedin_url && (
                            <a href={l.linkedin_url} target="_blank" rel="noreferrer" className="text-stone-500 underline">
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
                                className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-300 px-3 text-xs font-semibold"
                              >
                                {copiedLeadId === l.id ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                                {copiedLeadId === l.id ? 'Copied' : 'Copy for AI'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/signals/leads?id=${encodeURIComponent(l.id)}`, { method: 'DELETE' });
                                loadAll();
                              }}
                              className="p-1.5 text-stone-400 hover:text-rose-600"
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
            </div>
          )}
          {/* TAB 4: COLD OUTREACH AI PROMPTS PDF (LOCKED TEASER FOR FREE, DOWNLOAD FOR PAID) */}
          {tab === 'playbook' && (
            <div
              className="relative mt-5 space-y-5 select-none print:hidden"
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
                <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-stone-950/95 text-center text-white backdrop-blur-md">
                  <Lock className="h-8 w-8 text-[#FF0943]" />
                  <div className="mt-3 text-lg font-bold">Preview Protected</div>
                  <p className="mt-1 max-w-sm text-xs text-stone-300">
                    Screenshots, printing, and copying are disabled on the free preview. Click back into the window to continue or activate a plan to download the full PDF.
                  </p>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-stone-950 p-6 text-white">
                <div className="max-w-xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D90036] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                    <FileText className="h-3 w-3" />
                    {profile?.playbook_unlocked
                      ? profile.playbook_tier === 'complete'
                        ? 'Complete Playbook Unlocked ($50 Pro)'
                        : 'Core Playbook Unlocked ($39 Starter)'
                      : 'Locked Teaser Preview · Copy Disabled'}
                  </span>
                  <h2 className="mt-2.5 text-xl font-bold">
                    Cold Outreach Frameworks, Cold Calling Scripts &amp; AI Prompts PDF
                  </h2>
                  <p className="mt-1.5 text-sm text-stone-300">
                    Built for ChatGPT, Claude &amp; Gemini. Paste any enriched lead from your CSV and generate peer-to-peer cold emails, LinkedIn DMs, 20-second cold call scripts, and objection rebuttals in 10 seconds.
                  </p>
                </div>

                {profile?.playbook_unlocked ? (
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-[#D90036] px-6 text-sm font-semibold text-white hover:bg-[#B3002C]"
                  >
                    <Download className="h-4 w-4" />
                    Download Your PDF Now
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setWisePlan('unlimited_50');
                      setWiseRef(`SIG-${Math.floor(1000 + Math.random() * 9000)}`);
                      setWiseModalOpen(true);
                    }}
                    className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-[#D90036] px-6 text-sm font-semibold text-white hover:bg-[#B3002C]"
                  >
                    <Lock className="h-4 w-4" />
                    Unlock PDF ($39 or $50)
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
                  <div key={item.title} className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
                    <span className="inline-flex rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-700">
                      {item.badge}
                    </span>
                    <h3 className="mt-2.5 text-base font-bold text-stone-900">{item.title}</h3>
                    <p className="mt-1.5 text-xs leading-5 text-stone-600">{item.visible}</p>
                    <div className="relative mt-3 overflow-hidden rounded-lg bg-stone-900 p-3">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#FF0943]">
                        AI Prompt Preview
                      </div>
                      <p
                        className={`mt-1 font-mono text-xs leading-5 text-stone-200 ${
                          profile?.playbook_unlocked ? '' : 'blur-[5px] pointer-events-none'
                        }`}
                      >
                        {item.blurred}
                      </p>
                      {!profile?.playbook_unlocked && (
                        <div className="absolute inset-0 flex items-center justify-center bg-stone-950/45">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-[11px] font-bold text-stone-900 shadow-xs">
                            <Lock className="h-3 w-3 text-[#D90036]" />
                            Subscribe ($39 or $50) to unlock &amp; download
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
            <NightmareInterviewSimulator
              allUnlocked={Boolean(planActive && profile?.is_unlimited)}
              onUpgradeClick={() => {
                setWisePlan('unlimited_50');
                setWiseRef(`SIG-${Math.floor(1000 + Math.random() * 9000)}`);
                setWiseModalOpen(true);
              }}
            />
          )}
        </main>
      </div>

      {/* ==================================================================== */}
      {/* Locked Feature Demo Video + Calendly Modal                           */}
      {/* ==================================================================== */}
      {lockedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                  <Lock className="h-3 w-3" /> {lockedModal.group} · Product Demo
                </span>
                <h3 className="mt-2 text-xl font-bold text-stone-900">Unlock {lockedModal.label}</h3>
              </div>
              <button type="button" onClick={() => setLockedModal(null)} className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Product Demo Video Player */}
            <div className="mt-4 overflow-hidden rounded-xl border border-stone-200 bg-stone-950">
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

            <p className="mt-4 text-sm leading-6 text-stone-600">{lockedModal.pitch}</p>
            <ul className="mt-3 grid gap-2 border-t border-stone-100 pt-3 text-sm text-stone-700 sm:grid-cols-2">
              {lockedModal.bullets.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#D90036]" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <a
                href={process.env.NEXT_PUBLIC_CALENDLY_URL || 'https://calendly.com/bpogtm/30min'}
                target="_blank"
                rel="noreferrer"
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[#D90036] px-5 text-sm font-semibold text-white hover:bg-[#B3002C]"
              >
                <Calendar className="h-4 w-4" />
                Schedule a Meeting on Calendly
              </a>
              <button
                type="button"
                onClick={() => setLockedModal(null)}
                className="h-11 rounded-full border border-stone-300 px-5 text-sm font-semibold text-stone-700 hover:bg-stone-100"
              >
                Back to Job Signals
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* Wise QR Checkout Modal ($39 vs $50)                                  */}
      {/* ==================================================================== */}
      {wiseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-stone-900">Activate Job Signals via Wise QR</h2>
                <p className="mt-1 text-sm text-stone-600">Pick $39 Starter or $50 Unlimited Pro, scan Wise QR, and upload your screenshot.</p>
              </div>
              <button type="button" onClick={() => setWiseModalOpen(false)} className="rounded-full p-2 text-stone-500 hover:bg-stone-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setWisePlan('starter_39')}
                className={`rounded-xl border p-3.5 text-left ${wisePlan === 'starter_39' ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900' : 'border-stone-200'}`}
              >
                <div className="text-sm font-bold">Starter — $39</div>
                <div className="mt-0.5 text-xs text-stone-600">100 credits · 2 Gmail alerts (48h) · Core PDF</div>
              </button>
              <button
                type="button"
                onClick={() => setWisePlan('unlimited_50')}
                className={`rounded-xl border p-3.5 text-left ${wisePlan === 'unlimited_50' ? 'border-[#D90036] bg-rose-50/50 ring-1 ring-[#D90036]' : 'border-stone-200'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">Unlimited Pro — $50</span>
                  <span className="rounded-full bg-[#D90036] px-2 py-0.5 text-[10px] font-bold text-white">Most Popular</span>
                </div>
                <div className="mt-0.5 text-xs text-stone-700">150/day Unlimited* · 8 daily alerts · Copy for AI · Complete PDF</div>
              </button>
            </div>

            {wiseDone ? (
              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
                <CheckCircle2 className="mb-2 h-5 w-5 text-emerald-700" />
                <strong>Receipt submitted ({wiseRef})!</strong> Once verified in Wise, your Job Signals plan and AI Prompts PDF unlock automatically.
              </div>
            ) : (
              <div className="mt-5 grid gap-5 sm:grid-cols-[190px_1fr]">
                <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-stone-50 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/wise-qr.png" alt="Wise QR" className="h-40 w-40 rounded-lg bg-white object-contain p-1.5" />
                  <div className="mt-2 text-xs font-bold">Send ${STANDALONE_PLANS[wisePlan].priceUsd}.00 USD</div>
                </div>
                <form onSubmit={handleWiseSubmit} className="space-y-3">
                  <div className="flex items-center justify-between rounded-lg border border-stone-200 bg-stone-50 p-2.5">
                    <div>
                      <div className="text-[11px] text-stone-500">Wise Reference Code:</div>
                      <code className="text-base font-bold">{wiseRef}</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(wiseRef);
                        setWiseCopied(true);
                        setTimeout(() => setWiseCopied(false), 1800);
                      }}
                      className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold"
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
                    className="h-10 w-full rounded-lg border border-stone-300 px-3 text-sm"
                  />
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      value={transferId}
                      onChange={(e) => setTransferId(e.target.value)}
                      placeholder="Transfer ID (optional)"
                      className="h-10 rounded-lg border border-stone-300 px-3 text-sm"
                    />
                    <label className="flex h-10 cursor-pointer items-center gap-2 truncate rounded-lg border border-dashed border-stone-300 bg-stone-50 px-3 text-xs font-medium">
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
                  {wiseErr && <p className="text-xs text-red-600">{wiseErr}</p>}
                  <button
                    type="submit"
                    disabled={wiseSubmitting}
                    className="h-10 w-full rounded-full bg-[#D90036] text-sm font-semibold text-white hover:bg-[#B3002C] disabled:opacity-50"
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

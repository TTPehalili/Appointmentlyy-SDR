'use client';

import { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  Inbox,
  Kanban,
  Lock,
  Mic,
  Pause,
  Phone,
  Play,
  Radio,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { GETLEADS_INDUSTRIES } from '@/lib/server/leadData/getleadsValues';
import { POPULAR_FREELANCER_INDUSTRIES } from '@/lib/standalonePlans';
import {
  DEMO_COMPANIES,
  INITIAL_DEMO_LEADS,
  INITIAL_DEMO_WATCHERS,
  type DemoCompany,
} from '@/lib/signalsDemoData';
import { NightmareInterviewSimulator } from '@/components/signals/NightmareInterviewSimulator';
import {
  buildDrafterReviewerCvPrompt,
  computeInstantFitScore,
  DEFAULT_DEMO_VA_PROFILE,
} from '@/lib/zeroCostCareerKit';
import type { BdmProfile } from '@/lib/bdmDemoRoster';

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
    bullets: ['Sub-second live objection cards', 'Auto-log call dispositions & callbacks', 'Direct click-to-dial from enriched leads'],
  },
  {
    id: 'outreach',
    label: 'Cold Email & LinkedIn',
    group: 'Sales Floor',
    icon: Send,
    pitch: 'Turn enriched Job Signal leads into automated multi-channel email & LinkedIn sequences.',
    bullets: ['Built-in Josh Braun, Will Allred & Chris Voss AI writer', 'Automated Day 3, 7 & 14 follow-ups', 'Zero manual copy-pasting'],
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
    bullets: ['Drag-and-drop deal stages', 'Follow-up reminders', 'Monthly retainer revenue tracking'],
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

export function DemoSignalsWorkspace({ bdm }: { bdm?: BdmProfile }) {
  const bookingUrl = bdm?.calendarUrl || process.env.NEXT_PUBLIC_CALENDLY_URL || 'https://calendly.com/bpogtm/30min';
  const bookingLabel = bdm ? `Schedule with ${bdm.fullName}` : 'Schedule a Meeting on Calendly';
  const [tab, setTab] = useState<'search' | 'alerts' | 'leads' | 'playbook' | 'interview'>('search');
  const [lockedModal, setLockedModal] = useState<LockedTool | null>(null);
  const [wiseModalOpen, setWiseModalOpen] = useState(false);

  // Search filters (mock-only)
  const [mode, setMode] = useState<'role' | 'description'>('role');
  const [roleQuery, setRoleQuery] = useState('Executive Assistant');
  const [descriptionQuery, setDescriptionQuery] = useState('');
  const [industries, setIndustries] = useState<string[]>([]);
  const [indOpen, setIndOpen] = useState(false);
  const [indSearch, setIndSearch] = useState('');
  const [countries, setCountries] = useState<string[]>(['US', 'AU']);
  const [workplaceType, setWorkplaceType] = useState<'any' | 'remote' | 'hybrid' | 'onsite'>('any');

  const [companies, setCompanies] = useState<DemoCompany[]>(DEMO_COMPANIES);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [todayEnriched, setTodayEnriched] = useState(INITIAL_DEMO_LEADS.length);
  const [banner, setBanner] = useState<string | null>(null);

  const [watchers, setWatchers] = useState(INITIAL_DEMO_WATCHERS);
  const [leads, setLeads] = useState(INITIAL_DEMO_LEADS);
  const [notifyEmail, setNotifyEmail] = useState('demo-va@gmail.com');
  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);
  const [copiedCvCoId, setCopiedCvCoId] = useState<string | null>(null);

  const filteredIndustries = useMemo(() => {
    const q = indSearch.trim().toLowerCase();
    if (!q) return GETLEADS_INDUSTRIES.slice(0, 60);
    return GETLEADS_INDUSTRIES.filter((x) => x.toLowerCase().includes(q)).slice(0, 60);
  }, [indSearch]);

  const toggleIndustry = (label: string) => {
    if (industries.includes(label)) setIndustries(industries.filter((x) => x !== label));
    else if (industries.length < 5) setIndustries([...industries, label]);
  };

  const handleMockSearch = () => {
    setSearching(true);
    setBanner(null);
    setSelectedIds([]);
    setTimeout(() => {
      const q = (mode === 'role' ? roleQuery : descriptionQuery).trim().toLowerCase();
      let matched = DEMO_COMPANIES.filter((c) => {
        const textOk =
          !q ||
          c.jobTitle.toLowerCase().includes(q) ||
          c.excerpt.toLowerCase().includes(q) ||
          c.matchedTerms.some((t) => t.toLowerCase().includes(q));
        const indOk = !industries.length || industries.includes(c.linkedinIndustry);
        const coOk = !countries.length || countries.includes(c.country);
        const wpOk = workplaceType === 'any' || c.workplace === workplaceType;
        return textOk && indOk && coOk && wpOk;
      });
      // In demo mode, if a BDM types a super-niche custom role, tailor the mock results so the demo never looks empty
      if (!matched.length) {
        const label = (mode === 'role' ? roleQuery : descriptionQuery).trim() || 'Remote Specialist';
        matched = DEMO_COMPANIES.slice(0, 4).map((c, idx) => ({
          ...c,
          id: `demo_custom_${idx}_${Date.now()}`,
          jobTitle: `${label} (${c.linkedinIndustry})`,
          matchedTerms: [label, ...c.matchedTerms.slice(0, 1)],
          excerpt: `Hiring immediately for a ${label} to support ${c.companyName}'s ${c.linkedinIndustry} team. Looking for someone ready to start this week...`,
        }));
      }
      setCompanies(matched);
      setSearching(false);
    }, 350);
  };

  const handleMockSaveAlert = () => {
    const label = (roleQuery || descriptionQuery || 'Custom Signal').trim();
    setWatchers((prev) => [
      {
        id: `demo_w_${Date.now()}`,
        name: label,
        industries: [...industries],
        countries: countries.length ? [...countries] : ['US'],
        workplace_type: workplaceType,
        frequency: 'daily',
        is_active: true,
      },
      ...prev,
    ]);
    setBanner(`Demo Gmail Alert saved for "${label}" — daily digest will notify ${notifyEmail}.`);
  };

  const handleMockEnrich = () => {
    const chosen = companies.filter((c) => selectedIds.includes(c.id));
    if (!chosen.length) return;
    setEnriching(true);
    setBanner(null);
    setTimeout(() => {
      const added = chosen.flatMap((c) =>
        c.decisionMakers.map((dm, idx) => ({
          id: `demo_lead_${Date.now()}_${c.id}_${idx}`,
          company_name: c.companyName,
          company_domain: c.companyDomain,
          linkedin_industry: c.linkedinIndustry,
          job_title: c.jobTitle,
          job_url: c.jobUrl,
          matched_terms: c.matchedTerms,
          job_excerpt: c.excerpt,
          contact_name: dm.name,
          contact_title: dm.title,
          email: dm.email,
          phone: dm.phone,
          linkedin_url: dm.linkedinUrl,
        })),
      );
      setLeads((prev) => [...added, ...prev]);
      setTodayEnriched((n) => n + added.length);
      setSelectedIds([]);
      setEnriching(false);
      setBanner(`Demo enriched ${added.length} decision-maker(s) and added them to Saved Leads & CSV!`);
    }, 550);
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
    a.download = `appointmentlyy-job-signals-demo.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyForAi = (l: (typeof INITIAL_DEMO_LEADS)[number]) => {
    const block = [
      `Decision Maker: ${l.contact_name} (${l.contact_title})`,
      `Company: ${l.company_name} (${l.linkedin_industry})`,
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

  return (
    <div className="flex min-h-screen bg-[#FAF9F5] text-stone-900">
      {/* Appointmentlyy Sidebar — Only Lead Finder > Job Signals is active */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-stone-200 bg-white lg:flex">
        <div className="border-b border-stone-200 px-5 py-4">
          <div className="text-base font-bold tracking-tight text-stone-900">Appointmentlyy</div>
          <div className="mt-0.5 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
            {bdm ? `Demo · ${bdm.fullName}` : 'BDM Live Demo · Mock Data'}
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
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

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-5 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-stone-900">Lead Finder / Job Signals</span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
              DEMO MODE · Mock Data Only
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
              Unlimited Pro ($50) · {Math.max(0, 150 - todayEnriched)}/150 left today
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {bdm && (
              <a
                href={bookingUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-stone-900 px-3.5 text-xs font-semibold text-white hover:bg-stone-800"
              >
                <Calendar className="h-3.5 w-3.5" />
                Book with {bdm.firstName}
              </a>
            )}
            <a
              href="/playbooks/cold-outreach-ai-prompts-complete.pdf"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-3.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
            >
              <FileText className="h-3.5 w-3.5 text-[#D90036]" />
              Open Complete PDF
            </a>
            <button
              type="button"
              onClick={() => setWiseModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#D90036] px-4 text-xs font-semibold text-white hover:bg-[#B3002C]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Show Wise QR ($39 / $50)
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
          {/* Credits Counter Bar */}
          <div className="mb-5 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-stone-600">Unlimited Pro ($50 Demo) — Daily Fair-Use Allowance</span>
                <span className="tabular-nums text-stone-900">{Math.max(0, 150 - todayEnriched)} / 150 left today</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all"
                  style={{ width: `${Math.min(100, Math.round((Math.max(0, 150 - todayEnriched) / 150) * 100))}%` }}
                />
              </div>
              <div className="mt-1.5 text-[11px] text-stone-500">
                Simulated demo environment — 0 live GetLeads credits consumed. Safe for all 4 BDMs to demo simultaneously.
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-xl border border-stone-100 bg-stone-50 px-3.5 py-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
                <span>Gmail Alerts</span>
                <span className="tabular-nums text-stone-900">
                  {watchers.filter((w) => w.is_active).length} / 8
                </span>
              </div>
              <div className="mt-1 text-[11px] text-stone-500">Daily priority digest · Up to 5 industries/alert</div>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-4">
            {[
              { id: 'search' as const, label: 'Find Job Signals', icon: Search },
              { id: 'alerts' as const, label: `My Gmail Alerts (${watchers.length})`, icon: Bell },
              { id: 'leads' as const, label: `Saved Leads & CSV (${leads.length})`, icon: Users },
              { id: 'playbook' as const, label: 'AI Prompts PDFs (Unlocked)', icon: FileText },
              { id: 'interview' as const, label: 'Nightmare Interview Prep', icon: Mic },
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
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
              {banner}
            </div>
          )}

          {/* TAB 1: MOCK SEARCH */}
          {tab === 'search' && (
            <div className="mt-5 space-y-5">
              <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h1 className="text-base font-bold text-stone-900">Enter the exact job role you prefer</h1>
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
                      <label className="block text-xs font-semibold text-stone-700">Manual Job Role Entry</label>
                      <input
                        type="text"
                        value={roleQuery}
                        onChange={(e) => setRoleQuery(e.target.value)}
                        placeholder="e.g. Executive Assistant, Bookkeeper, GoHighLevel"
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
                      <label className="block text-xs font-semibold text-stone-700">Tools / Skills in Job Description</label>
                      <input
                        type="text"
                        value={descriptionQuery}
                        onChange={(e) => setDescriptionQuery(e.target.value)}
                        placeholder="e.g. GoHighLevel, Klaviyo, QuickBooks, HubSpot"
                        className="mt-1.5 h-10 w-full rounded-xl border border-stone-300 px-3 text-sm outline-none focus:border-stone-900"
                      />
                    </div>
                  )}

                  {/* 441 LinkedIn Industries */}
                  <div className="relative">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-stone-700">LinkedIn Industries (up to 5)</label>
                      {industries.length > 0 && (
                        <button type="button" onClick={() => setIndustries([])} className="text-xs text-stone-500">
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

                  <div className="ml-auto flex gap-2">
                    <button
                      type="button"
                      onClick={handleMockSaveAlert}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                    >
                      <Bell className="h-3.5 w-3.5 text-[#D90036]" />
                      Save Gmail Alert
                    </button>
                    <button
                      type="button"
                      onClick={handleMockSearch}
                      disabled={searching}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#D90036] px-5 text-xs font-semibold text-white hover:bg-[#B3002C]"
                    >
                      <Search className="h-3.5 w-3.5" />
                      {searching ? 'Searching...' : 'Find Signals'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-stone-700">
                    {companies.length} sample hiring companies ({selectedIds.length} selected)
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
                      onClick={handleMockEnrich}
                      className="rounded-full bg-stone-900 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      {enriching ? 'Enriching...' : `Enrich Decision-Makers (${selectedIds.length})`}
                    </button>
                  </div>
                </div>

                {companies.map((c) => {
                  const checked = selectedIds.includes(c.id);
                  const fit = computeInstantFitScore(DEFAULT_DEMO_VA_PROFILE, {
                    jobTitle: c.jobTitle,
                    linkedinIndustry: c.linkedinIndustry,
                    matchedTerms: c.matchedTerms,
                    excerpt: c.excerpt,
                  });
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
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                              {c.linkedinIndustry}
                            </span>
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
                            <span className="text-xs text-stone-400">{c.location} · {c.postedAt}</span>
                          </div>
                          <div className="mt-1 text-sm font-semibold text-[#D90036]">{c.jobTitle}</div>
                          <p className="mt-1 text-xs text-stone-600">{c.excerpt}</p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 px-3 py-1 text-xs text-stone-600">
                            {c.decisionMakers.length} DM{c.decisionMakers.length === 1 ? '' : 's'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const prompt = buildDrafterReviewerCvPrompt(DEFAULT_DEMO_VA_PROFILE, {
                                companyName: c.companyName,
                                linkedinIndustry: c.linkedinIndustry,
                                jobTitle: c.jobTitle,
                                matchedTerms: c.matchedTerms,
                                excerpt: c.excerpt,
                              });
                              navigator.clipboard?.writeText(prompt);
                              setCopiedCvCoId(c.id);
                              setTimeout(() => setCopiedCvCoId(null), 2000);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-stone-50 px-2.5 py-1 text-[11px] font-semibold text-stone-800 hover:bg-stone-100"
                          >
                            {copiedCvCoId === c.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-700" /> Copied CV Prompt!
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy Tailor CV Prompt
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: MOCK GMAIL ALERTS */}
          {tab === 'alerts' && (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4">
                <div className="flex-1 min-w-[240px]">
                  <label className="block text-xs font-semibold text-stone-700">Notification Gmail (Demo)</label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="email"
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                      className="h-9 flex-1 rounded-lg border border-stone-300 px-3 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setBanner(`Demo notification Gmail updated to ${notifyEmail}.`)}
                      className="h-9 rounded-full bg-stone-900 px-4 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                </div>
                <div className="text-xs text-stone-500">
                  Active: <strong>{watchers.filter((w) => w.is_active).length}</strong> / 8
                </div>
              </div>

              {watchers.map((w) => (
                <div key={w.id} className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4">
                  <div>
                    <div className="font-bold text-stone-900">{w.name}</div>
                    <div className="text-xs text-stone-500">
                      Daily Gmail · {w.countries.join(', ')} · {w.workplace_type}
                      {w.industries.length ? ` · ${w.industries.join(', ')}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setWatchers((prev) => prev.map((x) => (x.id === w.id ? { ...x, is_active: !x.is_active } : x)))
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-300 px-3 text-xs font-semibold"
                    >
                      {w.is_active ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                      {w.is_active ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWatchers((prev) => prev.filter((x) => x.id !== w.id))}
                      className="p-2 text-stone-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: MOCK LEADS & CSV */}
          {tab === 'leads' && (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-stone-700">{leads.length} sample decision-makers</span>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-stone-900 px-4 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Export Sample CSV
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
                          <div className="font-semibold">{l.contact_name}</div>
                          <div className="text-xs text-stone-500">{l.contact_title}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{l.company_name}</div>
                          <div className="text-xs text-stone-500">{l.linkedin_industry}</div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#D90036]">{l.job_title}</td>
                        <td className="px-4 py-3 text-xs">
                          <div>{l.email}</div>
                          <div className="text-stone-500">{l.phone}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => copyForAi(l)}
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-300 px-3 text-xs font-semibold"
                          >
                            {copiedLeadId === l.id ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                            {copiedLeadId === l.id ? 'Copied' : 'Copy for AI'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: UNLOCKED PDF PLAYBOOKS FOR BDM DEMOS */}
          {tab === 'playbook' && (
            <div className="mt-5 space-y-5">
              <div className="rounded-2xl border border-stone-200 bg-stone-950 p-6 text-white">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
                  <FileText className="h-3 w-3" /> Demo Access · Both PDFs Unlocked
                </span>
                <h2 className="mt-2.5 text-xl font-bold">Cold Outreach Frameworks, Cold Calling Scripts &amp; AI Prompts PDFs</h2>
                <p className="mt-1.5 max-w-2xl text-sm text-stone-300">
                  Show prospects both downloadable PDFs live during your demo—ready to copy-paste into ChatGPT, Claude, or Gemini alongside any enriched CSV row.
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <a
                    href="/playbooks/cold-outreach-ai-prompts-complete.pdf"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-[#D90036] px-6 text-sm font-semibold text-white hover:bg-[#B3002C]"
                  >
                    <Download className="h-4 w-4" />
                    Open Complete Playbook PDF ($50 Pro)
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href="/playbooks/cold-outreach-ai-prompts-core.pdf"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-stone-600 px-5 text-sm font-semibold text-white hover:bg-stone-800"
                  >
                    <FileText className="h-4 w-4" />
                    Open Core Playbook PDF ($39 Starter)
                  </a>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
                <iframe
                  src="/playbooks/cold-outreach-ai-prompts-complete.pdf"
                  title="Complete Cold Outreach AI Prompts Playbook PDF"
                  className="h-[680px] w-full"
                />
              </div>
            </div>
          )}

          {/* TAB 5: NIGHTMARE INTERVIEW SIMULATOR (ALL 4 UNLOCKED FOR BDM DEMO) */}
          {tab === 'interview' && <NightmareInterviewSimulator allUnlocked={true} />}
        </main>
      </div>

      {/* Product Demo Video + Calendly Modal */}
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
            <div className="mt-6 flex flex-wrap gap-2.5">
              <a
                href={bookingUrl}
                target="_blank"
                rel="noreferrer"
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[#D90036] px-5 text-sm font-semibold text-white hover:bg-[#B3002C]"
              >
                <Calendar className="h-4 w-4" />
                {bookingLabel}
              </a>
              <button
                type="button"
                onClick={() => setLockedModal(null)}
                className="h-11 rounded-full border border-stone-300 px-5 text-sm font-semibold text-stone-700 hover:bg-stone-100"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wise QR Demo Modal */}
      {wiseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-xl">
            <div className="flex items-start justify-between">
              <h3 className="text-lg font-bold text-stone-900">Wise QR Activation ($39 / $50)</h3>
              <button type="button" onClick={() => setWiseModalOpen(false)} className="rounded-full p-1.5 text-stone-400 hover:bg-stone-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/wise-qr.png" alt="Wise QR" className="mx-auto mt-4 h-52 w-52 rounded-xl border border-stone-200 p-2" />
            <p className="mt-3 text-sm text-stone-600">
              Send prospects to <strong>app.appointmentlyy.com/signals</strong> to sign in with Gmail, test 2 free leads, and submit their Wise QR screenshot to activate.
            </p>
            <button
              type="button"
              onClick={() => setWiseModalOpen(false)}
              className="mt-5 h-10 w-full rounded-full bg-stone-900 text-sm font-semibold text-white"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

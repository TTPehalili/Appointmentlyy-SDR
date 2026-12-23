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
  Layers,
  Lock,
  Menu,
  Mic,
  Pause,
  Phone,
  Play,
  QrCode,
  Radio,
  Search,
  Send,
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
import { SignalsThemeToggle } from '@/components/signals/SignalsThemeProvider';
import { CurrencySwitcher, useCurrency } from '@/components/signals/CurrencyProvider';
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
  const { currency, formatPrice } = useCurrency();
  const starterPrice = formatPrice(39);
  const proPrice = formatPrice(50);
  const [wiseModalOpen, setWiseModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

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

  const openLockedTool = (tool: LockedTool) => {
    setMobileNavOpen(false);
    setLockedModal(tool);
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
      setBanner(`Demo enriched ${added.length} decision-maker(s) and added them to Saved Leads & CSV.`);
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

  const renderSidebarInner = (isMobile = false) => (
    <>
      <div className="flex items-center justify-between border-b border-stone-200/90 px-4 py-3.5 dark:border-white/10">
        <div className="min-w-0">
          <div className="text-sm font-semibold tracking-tight text-stone-900 dark:text-stone-100">
            Appointmentlyy
          </div>
          <div className="mt-0.5 truncate text-[11px] font-medium text-stone-500 dark:text-stone-400">
            {bdm ? `Demo · ${bdm.fullName}` : 'BDM Live Demo · Mock Data'}
          </div>
        </div>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200/90 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:border-white/10 dark:text-stone-400 dark:hover:bg-white/[0.06] dark:hover:text-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <div>
          <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
            Lead Finder
          </div>
          <div className="mt-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="flex w-full items-center justify-between rounded-lg bg-stone-900 px-2.5 py-2 text-left text-[13px] font-medium text-white dark:bg-white/[0.09] dark:text-stone-100"
            >
              <span className="flex items-center gap-2.5">
                <Search className="h-4 w-4 text-[#FF0943]" />
                Job Signals
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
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
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/[0.05] dark:hover:text-stone-200"
            >
              <span className="flex items-center gap-2.5">
                <Users className="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" />
                ICP Lead Finder
              </span>
              <Lock className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500" />
            </button>
          </div>
        </div>

        {(['Sales Floor', 'Training & AI', 'Automation'] as const).map((group) => (
          <div key={group}>
            <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-500">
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
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/[0.05] dark:hover:text-stone-200"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" />
                      <span className="truncate">{tool.label}</span>
                    </span>
                    <Lock className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-500" />
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-stone-200/90 p-3 dark:border-white/10">
        <div className="rounded-xl border border-stone-200/90 bg-stone-50 p-3.5 dark:border-white/10 dark:bg-[#18181C]">
          <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">Full GTM Suite</div>
          <p className="mt-1 text-[11px] leading-4 text-stone-600 dark:text-stone-400">
            Watch the product walkthrough &amp; unlock AI Dialer, Cold Email &amp; LinkedIn sequences.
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
            className="mt-2.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#D90036] text-xs font-semibold text-white transition hover:bg-[#B3002C]"
          >
            <Play className="h-3 w-3" />
            Unlock More Tools
          </button>
        </div>
      </div>
    </>
  );

  const remainingToday = Math.max(0, 150 - todayEnriched);

  return (
    <div className="flex min-h-screen bg-[#FAF9F5] text-stone-900 dark:bg-[#0B0B0D] dark:text-stone-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-stone-200/90 bg-white dark:border-white/10 dark:bg-[#111114] lg:flex">
        {renderSidebarInner(false)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-stone-200/90 bg-white shadow-xl dark:border-white/10 dark:bg-[#111114]">
            {renderSidebarInner(true)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2.5 border-b border-stone-200/90 bg-white/95 px-4 py-2.5 backdrop-blur dark:border-white/10 dark:bg-[#0B0B0D]/90 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stone-200/90 bg-white text-stone-700 hover:bg-stone-50 dark:border-white/10 dark:bg-[#141417] dark:text-stone-200 dark:hover:bg-white/[0.06] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-sm font-semibold tracking-tight text-stone-900 dark:text-stone-100">
                Job Signals
              </span>
              <span className="hidden rounded-md border border-stone-200/90 bg-stone-100/80 px-2 py-0.5 text-[11px] font-medium text-stone-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-stone-300 sm:inline-flex">
                Demo · Mock Data
              </span>
              <span className="hidden tabular-nums text-xs text-stone-500 dark:text-stone-400 xl:inline">
                {remainingToday}/150 left today
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <SignalsThemeToggle />
            {bdm && (
              <a
                href={bookingUrl}
                target="_blank"
                rel="noreferrer"
                className="hidden h-8 items-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-3 text-xs font-medium text-stone-800 transition hover:bg-stone-50 dark:border-white/10 dark:bg-[#141417] dark:text-stone-200 dark:hover:bg-white/[0.06] md:inline-flex"
              >
                <Calendar className="h-3.5 w-3.5 text-stone-500 dark:text-stone-400" />
                Book with {bdm.firstName}
              </a>
            )}
            <a
              href="/playbooks/cold-outreach-ai-prompts-complete.pdf"
              target="_blank"
              rel="noreferrer"
              className="hidden h-8 items-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-3 text-xs font-medium text-stone-800 transition hover:bg-stone-50 dark:border-white/10 dark:bg-[#141417] dark:text-stone-200 dark:hover:bg-white/[0.06] sm:inline-flex"
            >
              <FileText className="h-3.5 w-3.5 text-[#D90036]" />
              Complete PDF
            </a>
            <CurrencySwitcher compact />
            <button
              type="button"
              onClick={() => setWiseModalOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#D90036] px-3 text-xs font-semibold text-white transition hover:bg-[#B3002C]"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span className="sm:hidden">Wise QR</span>
              <span className="hidden sm:inline">Show Wise QR ({starterPrice} / {proPrice})</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-6">
          {/* Credits Counter Bar */}
          <div className="mb-5 grid gap-3 rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417] sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-stone-600 dark:text-stone-400">
                  Unlimited Pro ({proPrice} Demo) · Daily Fair-Use Allowance
                </span>
                <span className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                  {remainingToday} / 150 left today
                </span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all dark:bg-emerald-500"
                  style={{ width: `${Math.min(100, Math.round((remainingToday / 150) * 100))}%` }}
                />
              </div>
              <div className="mt-2 text-[11px] text-stone-500 dark:text-stone-400">
                Simulated demo environment — 0 live GetLeads credits consumed. Safe for all 4 BDMs to demo simultaneously.
              </div>
            </div>
            <div className="flex flex-col justify-between rounded-lg border border-stone-200/70 bg-stone-50/70 px-3.5 py-2.5 dark:border-white/10 dark:bg-[#0B0B0D]">
              <div className="flex items-center justify-between text-xs font-medium text-stone-600 dark:text-stone-400">
                <span>Gmail Alerts</span>
                <span className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                  {watchers.filter((w) => w.is_active).length} / 8
                </span>
              </div>
              <div className="mt-1 text-[11px] text-stone-500 dark:text-stone-400">
                Daily priority digest · Up to 5 industries/alert
              </div>
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="-mx-4 overflow-x-auto border-b border-stone-200/90 px-4 dark:border-white/10 sm:mx-0 sm:px-0">
            <div className="flex min-w-max items-center gap-1">
              {[
                { id: 'search' as const, label: 'Find Job Signals', icon: Search },
                { id: 'alerts' as const, label: `My Gmail Alerts (${watchers.length})`, icon: Bell },
                { id: 'leads' as const, label: `Saved Leads & CSV (${leads.length})`, icon: Users },
                { id: 'playbook' as const, label: 'AI Prompts PDFs', icon: FileText },
                { id: 'interview' as const, label: 'Nightmare Interview Prep', icon: Mic },
              ].map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-medium transition ${
                      active
                        ? 'border-stone-900 text-stone-900 dark:border-stone-100 dark:text-stone-100'
                        : 'border-transparent text-stone-500 hover:border-stone-300 hover:text-stone-800 dark:text-stone-400 dark:hover:border-white/20 dark:hover:text-stone-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {banner && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200/90 bg-emerald-50/80 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <span>{banner}</span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="shrink-0 text-emerald-700 hover:text-emerald-900 dark:text-emerald-400 dark:hover:text-emerald-200"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* TAB 1: MOCK SEARCH */}
          {tab === 'search' && (
            <div className="mt-5 space-y-5">
              <div className="rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417] sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <h1 className="text-sm font-semibold text-stone-900 dark:text-stone-100 sm:text-base">
                    Enter the exact job role you prefer
                  </h1>
                  <div className="inline-flex self-start rounded-lg border border-stone-200/80 bg-stone-100/80 p-0.5 text-xs font-medium dark:border-white/10 dark:bg-[#0B0B0D]">
                    <button
                      type="button"
                      onClick={() => setMode('role')}
                      className={`rounded-md px-2.5 py-1 transition ${
                        mode === 'role'
                          ? 'bg-white text-stone-900 shadow-xs dark:bg-[#1F1F24] dark:text-stone-100'
                          : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                      }`}
                    >
                      By Job Role
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('description')}
                      className={`rounded-md px-2.5 py-1 transition ${
                        mode === 'description'
                          ? 'bg-white text-stone-900 shadow-xs dark:bg-[#1F1F24] dark:text-stone-100'
                          : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                      }`}
                    >
                      By Tool / Skill in JD
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {mode === 'role' ? (
                    <div className="min-w-0">
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        Manual Job Role Entry
                      </label>
                      <input
                        type="text"
                        value={roleQuery}
                        onChange={(e) => setRoleQuery(e.target.value)}
                        placeholder="e.g. Executive Assistant, Bookkeeper, GoHighLevel"
                        className="mt-1.5 h-9 w-full rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-stone-900 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-100 dark:placeholder:text-stone-500 dark:focus:border-stone-400"
                      />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {QUICK_ROLES.map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRoleQuery(r)}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                              roleQuery === r
                                ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-200 dark:bg-stone-100 dark:text-stone-900'
                                : 'border-stone-200/90 bg-stone-50/80 text-stone-600 hover:border-stone-300 hover:text-stone-900 dark:border-white/10 dark:bg-white/[0.03] dark:text-stone-400 dark:hover:border-white/20 dark:hover:text-stone-200'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        Tools / Skills in Job Description
                      </label>
                      <input
                        type="text"
                        value={descriptionQuery}
                        onChange={(e) => setDescriptionQuery(e.target.value)}
                        placeholder="e.g. GoHighLevel, Klaviyo, QuickBooks, HubSpot"
                        className="mt-1.5 h-9 w-full rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-stone-900 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-100 dark:placeholder:text-stone-500 dark:focus:border-stone-400"
                      />
                    </div>
                  )}

                  {/* 441 LinkedIn Industries */}
                  <div className="relative min-w-0">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        LinkedIn Industries (up to 5)
                      </label>
                      {industries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setIndustries([])}
                          className="text-xs font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIndOpen((o) => !o)}
                      className="mt-1.5 flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border border-stone-200/90 bg-white px-3 py-1.5 text-left text-sm transition hover:border-stone-300 dark:border-white/15 dark:bg-[#0B0B0D] dark:hover:border-white/25"
                    >
                      <div className="flex min-w-0 flex-wrap gap-1">
                        {industries.length === 0 ? (
                          <span className="truncate text-stone-400 dark:text-stone-500">All 441 LinkedIn industries</span>
                        ) : (
                          industries.map((ind) => (
                            <span
                              key={ind}
                              className="inline-flex items-center gap-1 rounded-md bg-stone-900 px-2 py-0.5 text-xs font-medium text-white dark:bg-white/15 dark:text-stone-100"
                            >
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
                      <ChevronDown className="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" />
                    </button>

                    {indOpen && (
                      <div className="absolute left-0 right-0 z-30 mt-2 rounded-xl border border-stone-200/90 bg-white p-3 shadow-lg dark:border-white/15 dark:bg-[#141417]">
                        <input
                          type="text"
                          value={indSearch}
                          onChange={(e) => setIndSearch(e.target.value)}
                          placeholder="Search all 441 LinkedIn industries..."
                          className="h-9 w-full rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-900 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-stone-400"
                        />
                        {!indSearch.trim() && (
                          <div className="mt-2 flex flex-wrap gap-1 border-b border-stone-100 pb-2 dark:border-white/10">
                            {POPULAR_FREELANCER_INDUSTRIES.map((ind) => (
                              <button
                                key={ind}
                                type="button"
                                onClick={() => toggleIndustry(ind)}
                                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                                  industries.includes(ind)
                                    ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-200 dark:bg-stone-100 dark:text-stone-900'
                                    : 'border-stone-200/90 bg-stone-50 text-stone-700 hover:border-stone-300 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300'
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
                              <span>{ind}</span>
                              {industries.includes(ind) && (
                                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              )}
                            </button>
                          ))}
                        </div>
                        <div className="mt-2 flex justify-end border-t border-stone-100 pt-2 dark:border-white/10">
                          <button
                            type="button"
                            onClick={() => setIndOpen(false)}
                            className="rounded-md bg-stone-900 px-3 py-1 text-xs font-semibold text-white dark:bg-stone-100 dark:text-stone-900"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t border-stone-100 pt-4 dark:border-white/10 sm:flex-row sm:flex-wrap sm:items-center">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      {COUNTRIES.map((code) => {
                        const on = countries.includes(code);
                        return (
                          <button
                            key={code}
                            type="button"
                            onClick={() => setCountries(on ? countries.filter((x) => x !== code) : [...countries, code])}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                              on
                                ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-200 dark:bg-stone-100 dark:text-stone-900'
                                : 'border-stone-200/90 bg-white text-stone-600 hover:bg-stone-50 dark:border-white/10 dark:bg-[#0B0B0D] dark:text-stone-400 dark:hover:bg-white/[0.05]'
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
                      className="h-8 rounded-lg border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-700 outline-none focus:border-stone-900 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-200"
                    >
                      <option value="any">Any Workplace</option>
                      <option value="remote">Remote Only</option>
                      <option value="hybrid">Hybrid</option>
                      <option value="onsite">On-site</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-2 sm:ml-auto sm:flex-row">
                    <button
                      type="button"
                      onClick={handleMockSaveAlert}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-3.5 text-xs font-medium text-stone-800 transition hover:bg-stone-50 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-200 dark:hover:bg-white/[0.05]"
                    >
                      <Bell className="h-3.5 w-3.5 text-[#D90036]" />
                      Save Gmail Alert
                    </button>
                    <button
                      type="button"
                      onClick={handleMockSearch}
                      disabled={searching}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#D90036] px-4 text-xs font-semibold text-white transition hover:bg-[#B3002C] disabled:opacity-50"
                    >
                      <Search className="h-3.5 w-3.5" />
                      {searching ? 'Searching...' : 'Find Signals'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Search Results */}
              <div className="space-y-2.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
                    <strong className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                      {companies.length}
                    </strong>{' '}
                    sample hiring companies ({selectedIds.length} selected)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds(selectedIds.length === companies.length ? [] : companies.map((c) => c.id))
                      }
                      className="h-8 rounded-lg border border-stone-200/90 bg-white px-3 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/15 dark:bg-[#141417] dark:text-stone-300 dark:hover:bg-white/[0.06]"
                    >
                      {selectedIds.length === companies.length ? 'Clear' : 'Select All'}
                    </button>
                    <button
                      type="button"
                      disabled={!selectedIds.length || enriching}
                      onClick={handleMockEnrich}
                      className="h-8 flex-1 rounded-lg bg-stone-900 px-3.5 text-xs font-semibold text-white transition hover:bg-stone-800 disabled:opacity-40 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 sm:flex-initial"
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
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Building2 className="h-4 w-4 shrink-0 text-stone-400 dark:text-stone-500" />
                            <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                              {c.companyName}
                            </span>
                            <span className="rounded-md border border-stone-200/80 bg-stone-50 px-1.5 py-0.5 text-[11px] font-medium text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-400">
                              {c.linkedinIndustry}
                            </span>
                            {fit && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                                  fit.score >= 75
                                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-400'
                                    : fit.score >= 55
                                      ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-400'
                                      : 'bg-stone-100 text-stone-600 dark:bg-white/[0.06] dark:text-stone-400'
                                }`}
                              >
                                {fit.score}% {fit.label}
                              </span>
                            )}
                            <span className="text-xs text-stone-400 dark:text-stone-500">
                              {c.location} · {c.postedAt}
                            </span>
                          </div>
                          <div className="mt-1.5 text-sm font-medium text-[#D90036] dark:text-rose-400">
                            {c.jobTitle}
                          </div>
                          <p className="mt-1 text-xs leading-5 text-stone-600 dark:text-stone-400">{c.excerpt}</p>
                        </div>

                        <div className="flex shrink-0 flex-row items-center justify-between gap-2 border-t border-stone-100 pt-2.5 dark:border-white/5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                          <span className="inline-flex items-center rounded-md border border-stone-200/90 bg-stone-50/70 px-2 py-0.5 text-xs font-medium tabular-nums text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-400">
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
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-2.5 text-[11px] font-medium text-stone-800 transition hover:bg-stone-50 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-200 dark:hover:bg-white/[0.06]"
                          >
                            {copiedCvCoId === c.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" /> Copied CV Prompt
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
              <div className="flex flex-col gap-3 rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417] sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0 flex-1">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Notification Gmail (Demo)
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      type="email"
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                      className="h-9 min-w-0 flex-1 rounded-lg border border-stone-200/90 bg-white px-3 text-sm text-stone-900 outline-none focus:border-stone-900 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-100 dark:focus:border-stone-400"
                    />
                    <button
                      type="button"
                      onClick={() => setBanner(`Demo notification Gmail updated to ${notifyEmail}.`)}
                      className="h-9 shrink-0 rounded-lg bg-stone-900 px-4 text-xs font-semibold text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
                    >
                      Save
                    </button>
                  </div>
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400">
                  Active:{' '}
                  <strong className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {watchers.filter((w) => w.is_active).length}
                  </strong>{' '}
                  / 8
                </div>
              </div>

              <div className="space-y-2.5">
                {watchers.map((w) => (
                  <div
                    key={w.id}
                    className="flex flex-col gap-3 rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            w.is_active ? 'bg-emerald-500' : 'bg-stone-300 dark:bg-stone-600'
                          }`}
                        />
                        <div className="truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {w.name}
                        </div>
                      </div>
                      <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                        Daily Gmail · {w.countries.join(', ')} · {w.workplace_type}
                        {w.industries.length ? ` · ${w.industries.join(', ')}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setWatchers((prev) =>
                            prev.map((x) => (x.id === w.id ? { ...x, is_active: !x.is_active } : x)),
                          )
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-3 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-300 dark:hover:bg-white/[0.06]"
                      >
                        {w.is_active ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        {w.is_active ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setWatchers((prev) => prev.filter((x) => x.id !== w.id))}
                        aria-label={`Delete alert ${w.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-stone-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:text-stone-500 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: MOCK LEADS & CSV */}
          {tab === 'leads' && (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
                  <strong className="font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {leads.length}
                  </strong>{' '}
                  sample decision-makers
                </span>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-stone-900 px-3.5 text-xs font-semibold text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
                >
                  <Download className="h-3.5 w-3.5" /> Export Sample CSV
                </button>
              </div>

              {/* Mobile Card View (<md) — Zero horizontal overflow on 375px */}
              <div className="space-y-2.5 md:hidden">
                {leads.map((l) => (
                  <div
                    key={l.id}
                    className="rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {l.contact_name}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-stone-400">{l.contact_title}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyForAi(l)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-800 hover:bg-stone-50 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-200"
                      >
                        {copiedLeadId === l.id ? (
                          <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedLeadId === l.id ? 'Copied' : 'Copy for AI'}
                      </button>
                    </div>
                    <div className="mt-2.5 border-t border-stone-100 pt-2.5 text-xs dark:border-white/5">
                      <div className="font-medium text-stone-900 dark:text-stone-200">
                        {l.company_name}{' '}
                        <span className="font-normal text-stone-500 dark:text-stone-400">· {l.linkedin_industry}</span>
                      </div>
                      <div className="mt-1 font-medium text-[#D90036] dark:text-rose-400">{l.job_title}</div>
                      <div className="mt-1.5 space-y-0.5 text-stone-600 dark:text-stone-400">
                        <div className="break-all">{l.email}</div>
                        <div className="tabular-nums">{l.phone}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View (md+) */}
              <div className="hidden overflow-x-auto rounded-xl border border-stone-200/90 bg-white dark:border-white/10 dark:bg-[#141417] md:block">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200/90 bg-stone-50/80 text-xs font-medium text-stone-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-stone-400">
                      <th className="px-4 py-2.5 font-medium">Decision Maker</th>
                      <th className="px-4 py-2.5 font-medium">Company</th>
                      <th className="px-4 py-2.5 font-medium">Hiring Signal</th>
                      <th className="px-4 py-2.5 font-medium">Contact</th>
                      <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-white/5">
                    {leads.map((l) => (
                      <tr key={l.id} className="transition hover:bg-stone-50/60 dark:hover:bg-white/[0.02]">
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900 dark:text-stone-100">{l.contact_name}</div>
                          <div className="text-xs text-stone-500 dark:text-stone-400">{l.contact_title}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900 dark:text-stone-100">{l.company_name}</div>
                          <div className="text-xs text-stone-500 dark:text-stone-400">{l.linkedin_industry}</div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#D90036] dark:text-rose-400">
                          {l.job_title}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="text-stone-800 dark:text-stone-200">{l.email}</div>
                          <div className="tabular-nums text-stone-500 dark:text-stone-400">{l.phone}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => copyForAi(l)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-2.5 text-xs font-medium text-stone-800 transition hover:bg-stone-50 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-200 dark:hover:bg-white/[0.06]"
                          >
                            {copiedLeadId === l.id ? (
                              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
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
              <div className="rounded-xl border border-stone-200/90 bg-white p-5 dark:border-white/10 dark:bg-[#141417] sm:p-6">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <FileText className="h-3.5 w-3.5" />
                  <span>Demo Access · Both PDFs Unlocked</span>
                </div>
                <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-stone-900 dark:text-stone-100 sm:text-xl">
                  Cold Outreach Frameworks, Cold Calling Scripts &amp; AI Prompts PDFs
                </h2>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-stone-600 dark:text-stone-400">
                  Show prospects both downloadable PDFs live during your demo—ready to copy-paste into ChatGPT, Claude, or Gemini alongside any enriched CSV row.
                </p>
                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                  <a
                    href="/playbooks/cold-outreach-ai-prompts-complete.pdf"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#D90036] px-4 text-xs font-semibold text-white transition hover:bg-[#B3002C]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Open Complete Playbook PDF ({proPrice} Pro)
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <a
                    href="/playbooks/cold-outreach-ai-prompts-core.pdf"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-stone-200/90 bg-white px-4 text-xs font-medium text-stone-800 transition hover:bg-stone-50 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-200 dark:hover:bg-white/[0.06]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Open Core Playbook PDF ({starterPrice} Starter)
                  </a>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-stone-200/90 bg-white dark:border-white/10 dark:bg-[#141417]">
                <iframe
                  src="/playbooks/cold-outreach-ai-prompts-complete.pdf"
                  title="Complete Cold Outreach AI Prompts Playbook PDF"
                  className="h-[520px] w-full sm:h-[680px]"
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setLockedModal(null)}
        >
          <div
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-stone-200/90 bg-white p-5 shadow-xl dark:border-white/10 dark:bg-[#141417] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  <Lock className="h-3 w-3 shrink-0" />
                  <span>{lockedModal.group} · Product Demo</span>
                </div>
                <h3 className="mt-1 text-lg font-semibold text-stone-900 dark:text-stone-100">
                  Unlock {lockedModal.label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLockedModal(null)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-white/[0.06] dark:hover:text-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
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
            <p className="mt-4 text-sm leading-6 text-stone-600 dark:text-stone-400">{lockedModal.pitch}</p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <a
                href={bookingUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-[#D90036] px-4 text-xs font-semibold text-white transition hover:bg-[#B3002C]"
              >
                <Calendar className="h-4 w-4" />
                {bookingLabel}
              </a>
              <button
                type="button"
                onClick={() => setLockedModal(null)}
                className="h-10 rounded-lg border border-stone-200/90 bg-white px-5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/15 dark:bg-[#0B0B0D] dark:text-stone-300 dark:hover:bg-white/[0.06]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wise QR Demo Modal */}
      {wiseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setWiseModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-stone-200/90 bg-white p-5 text-center shadow-xl dark:border-white/10 dark:bg-[#141417] sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                Wise QR Activation ({starterPrice} / {proPrice})
              </h3>
              <button
                type="button"
                onClick={() => setWiseModalOpen(false)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-white/[0.06] dark:hover:text-stone-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {currency !== 'USD' && (
              <p className="mt-1.5 text-[11px] text-stone-500 dark:text-stone-400">
                Approx. {starterPrice} / {proPrice} {currency} — billed in USD ($39 / $50) via Wise.
              </p>
            )}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/wise-qr.png"
              alt="Wise QR"
              className="mx-auto mt-4 h-52 w-52 rounded-lg border border-stone-200 bg-white p-2"
            />
            <p className="mt-3 text-sm leading-6 text-stone-600 dark:text-stone-400">
              Send prospects to{' '}
              <strong className="font-semibold text-stone-900 dark:text-stone-200">
                app.appointmentlyy.com/signals
              </strong>{' '}
              to sign in with Gmail, test 2 free leads, and submit their Wise QR screenshot to activate.
            </p>
            <button
              type="button"
              onClick={() => setWiseModalOpen(false)}
              className="mt-5 h-9 w-full rounded-lg bg-stone-900 text-xs font-semibold text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Global Contacts, ICP Folder Manager & Lead Footprint Store
 * 
 * Provides centralized storage, note-taking, ICP folder organization,
 * equal round-robin rep distribution, and historical communication
 * tracking (footprints) for leads across Calling Floor, Email Studio, and Admin.
 * Enforces strict Admin-only CSV export and Rep-level row isolation.
 */

import { getStoredSession, normalizeUserRole, canUserReassignLeads, formatRepNameFromEmail } from './session';
import { isDemoWorkspace } from '@/lib/demoMode';
import { DEMO_UI } from '@/lib/demoDeployment';

/** Demo deployment: which server seed this browser's sample data came from (Reset changes it). */
export const DEMO_SEED_ID_KEY = 'appy_demo_seed_id';
/** Demo deployment: fired after the seeded sample data reached this browser (screens that read it once reload). */
export const DEMO_SEEDED_EVENT = 'appy-demo-seeded';

/** Demo deployment: make sure this browser has the seeded sample data (no-op elsewhere). */
export function ensureDemoBrowserSeed(): void {
  if (!DEMO_UI || typeof window === 'undefined') return;
  const contacts = getStoredContacts(); // fetches the seed when this browser has no contacts yet
  let inbox: string | null = null;
  try {
    inbox = localStorage.getItem('sdr_unified_inbox_emails');
  } catch {}
  // Contacts already here but no inbox threads (e.g. an older visit): fetch the seed once more for the threads.
  if (contacts.length > 0 && (!inbox || inbox.trim() === '[]')) {
    demoBulkRequested = false;
    loadDemoBulkContacts();
  }
}
import { cleanDemoPlaybookKeys, cleanStoredDemoText } from '@/lib/demoTextCleanup';
import { emitActivityEvent, emitContactsCreated, eventContact } from '@/lib/activityEvents';
import { csvCell } from '@/lib/csv';

export interface LeadFootprintItem {
  id: string;
  timestamp: string; // e.g. "Oct 29, 2026 • 10:42 AM"
  isoDate: string;
  type: 'call' | 'email' | 'linkedin' | 'note' | 'status';
  title: string;     // e.g. "Call Note #1", "Email #1 Sent", "Meeting Booked", "Manual Lead Note"
  summary: string;   // detailed text, qualification audit, or pitch note
  repName: string;
  disposition?: string;
  /** Set only on entries ticked on the lead's activity checklist (see lib/leadActivityChecklist). */
  activityKey?: string;
}

export interface ContactRecord {
  id: string;
  name: string;
  company: string;
  title: string;
  department: string;
  email: string;
  phone: string;
  headcount: string;
  website: string;
  linkedinUrl: string;
  assignedRep: string;
  tenantId: string;
  folderId?: string;
  folderName?: string;
  industry?: string;
  location?: string;
  /** Buying-committee role from a Lead Finder committee pull (Decision maker / Champion / Influencer). */
  committeeRole?: string;
  status: string; // 'New Lead' | 'In Cadence' | 'Meeting Booked' | 'Call Back Later' | 'Left Voicemail' | 'Disqualified'
  dealValue?: number; // Deal value in USD (unset: the demo estimate in the demo workspace, else 0)
  cadenceDay: number;
  touchNumber: number;
  leadNotes: string; // Direct notes on the lead for non-CRM users
  footprint: LeadFootprintItem[];
  /** The last call outcome a rep picked in the Dialer (the raw disposition name) and when. */
  lastDisposition?: string;
  lastDispositionAt?: string;
  /** Who logged that outcome (rep display name). A rep's Pipeline includes leads they worked. */
  lastDispositionBy?: string;
}

export interface IcpFolderRepSlice {
  repName: string;
  leadCount: number;
}

export interface IcpFolder {
  id: string;
  name: string;
  tenantCode: string;
  tenantName: string;
  createdBy: string;
  createdAt: string;
  filtersSummary: {
    titles?: string;
    seniority?: string;
    industry?: string;
    headcount?: string;
    location?: string;
    technologies?: string;
  };
  totalLeads: number;
  distributedReps: IcpFolderRepSlice[];
}

export interface PipelineStageConfig {
  id: string;
  statusValue: string;
  label: string;
  subtitle: string;
  dotColor: string;
  badgeStyle: string;
  dealProbability: number; // 0 to 1 (e.g., 0.25 = 25% weight)
}

const CONTACTS_STORAGE_KEY = 'appointmentlyy_sdr_global_contacts_v4';
const FOLDERS_STORAGE_KEY = 'appointmentlyy_sdr_icp_folders_v4';
const PIPELINE_STAGES_STORAGE_KEY = 'appointmentlyy_sdr_pipeline_stages_v1';
const CONTACTS_BROADCAST = 'appointmentlyy_contacts_sync';

export const STAGE_COLOR_PALETTE: {
  name: string;
  dotColor: string;
  badgeStyle: string;
}[] = [
  {
    name: 'Zinc (Neutral)',
    dotColor: 'bg-zinc-400',
    badgeStyle: 'bg-zinc-100 text-zinc-800 border-zinc-200',
  },
  {
    name: 'Sky (Active)',
    dotColor: 'bg-sky-500',
    badgeStyle: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    name: 'Amber (Follow-Up)',
    dotColor: 'bg-amber-500',
    badgeStyle: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    name: 'Violet (Warm)',
    dotColor: 'bg-violet-500',
    badgeStyle: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  {
    name: 'Indigo (Proposal)',
    dotColor: 'bg-indigo-500',
    badgeStyle: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  {
    name: 'Emerald (Won / Booked)',
    dotColor: 'bg-emerald-500',
    badgeStyle: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    name: 'Rose (At Risk / Closed)',
    dotColor: 'bg-rose-500',
    badgeStyle: 'bg-rose-50 text-rose-800 border-rose-200',
  },
];

export const DEFAULT_PIPELINE_STAGES: PipelineStageConfig[] = [
  {
    id: 'col_new',
    statusValue: 'New Lead',
    label: 'New Lead',
    subtitle: 'Pulled from ICP Cloud • Awaiting Touch #1',
    dotColor: 'bg-zinc-400',
    badgeStyle: 'bg-zinc-100 text-zinc-800 border-zinc-200',
    dealProbability: 0.1,
  },
  {
    id: 'col_cadence',
    statusValue: 'In Cadence',
    label: 'In Cadence',
    subtitle: 'Active multi-channel outbound sequence',
    dotColor: 'bg-sky-500',
    badgeStyle: 'bg-sky-50 text-sky-800 border-sky-200',
    dealProbability: 0.25,
  },
  {
    id: 'col_voicemail',
    statusValue: 'Left Voicemail',
    label: 'Left Voicemail',
    subtitle: 'Voicemail dropped • Follow-up queued',
    dotColor: 'bg-amber-500',
    badgeStyle: 'bg-amber-50 text-amber-800 border-amber-200',
    dealProbability: 0.3,
  },
  {
    id: 'col_callback',
    statusValue: 'Call Back Later',
    label: 'Call Back Later',
    subtitle: 'Warm connect • Scheduled callback window',
    dotColor: 'bg-violet-500',
    badgeStyle: 'bg-violet-50 text-violet-800 border-violet-200',
    dealProbability: 0.55,
  },
  {
    id: 'col_booked',
    statusValue: 'Meeting Booked',
    label: 'Meeting Booked',
    subtitle: 'Qualified calendar invite confirmed',
    dotColor: 'bg-emerald-500',
    badgeStyle: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dealProbability: 1.0,
  },
  {
    id: 'col_disqualified',
    statusValue: 'Disqualified',
    label: 'Disqualified / Nurture',
    subtitle: 'Not a fit right now or paused',
    dotColor: 'bg-zinc-300',
    badgeStyle: 'bg-zinc-100 text-zinc-500 border-zinc-200',
    dealProbability: 0,
  },
];

/**
 * Security Guardrail: Strictly Super Admin and Admin roles can export CSVs.
 * SDR Reps (and non-Admin roles) are 100% blocked from downloading lists.
 */
export function canUserExportCsv(roleInput?: string): boolean {
  const activeRole = roleInput
    ? normalizeUserRole(roleInput)
    : getStoredSession().role;
  return activeRole === 'Super Admin' || activeRole === 'Admin';
}

const DEMO_INITIAL_DEFAULT_FOLDERS: IcpFolder[] = [
  {
    id: 'folder_oa_bpo_va_live',
    name: 'BPO & VA Agency Leaders (1,000 Live)',
    tenantCode: 'APEX-GLOBAL',
    tenantName: 'Apex Global BPO',
    createdBy: 'Emil Halili',
    createdAt: '2026-11-03T07:00:00.000Z',
    filtersSummary: {
      titles: 'CEO, Founder, Co-Founder, COO, Managing Director, VP Sales, Chief Growth Officer, Director',
      seniority: 'C-Suite, VP, Director, Owner, Partner',
      industry: 'BPO & Virtual Assistant Agencies',
      headcount: '51-5,000 employees',
      location: 'US, PH, AU, GB, CA',
      technologies: 'Cloudstaff, Staff Domain, KMC, TaskUs, Athena, Wing, MicroSourcing',
    },
    totalLeads: 1000,
    distributedReps: [
      { repName: 'Emil Halili', leadCount: 250 },
      { repName: 'Julian Vance', leadCount: 250 },
      { repName: 'Marcus Brody', leadCount: 250 },
      { repName: 'Elena Rostova', leadCount: 250 },
    ],
  },
  {
    id: 'folder_apex_bpo_q4',
    name: 'US & APAC Enterprise Outbound Ops Directors',
    tenantCode: 'APEX-GLOBAL',
    tenantName: 'Apex Global BPO',
    createdBy: 'Julian Vance',
    createdAt: '2026-10-28T09:00:00.000Z',
    filtersSummary: {
      titles: 'Director of Outbound, VP Contact Center, CRO, Managing Director',
      seniority: 'C-Suite, VP, Director',
      industry: 'BPO, Telecommunications & Solar Sales',
      headcount: '45-120 seats',
      location: 'United States',
    },
    totalLeads: 4,
    distributedReps: [
      { repName: 'Emil Halili', leadCount: 2 },
      { repName: 'Julian Vance', leadCount: 2 },
    ],
  },
];

// Demo starter contacts. The 1,000 live-pulled BPO & Virtual Assistant agency
// leaders are not bundled: staff-only /api/demo/contacts serves them to the demo workspace.
const DEMO_INITIAL_DEFAULT_CONTACTS: ContactRecord[] = [
  {
    id: 'lead_fresh_d2',
    name: 'Julian Vance',
    company: 'Apex Global BPO',
    title: 'Director of Outbound Operations',
    department: 'Outbound Appointment Setting Floor',
    email: 'julian@apexglobalbpo.com',
    phone: '+1 (415) 890-2341',
    headcount: '65 seats',
    website: 'https://apexglobalbpo.ph',
    linkedinUrl: 'https://www.linkedin.com/in/julian-vance-bpo',
    assignedRep: 'Emil Halili',
    tenantId: 'APEX-GLOBAL',
    folderId: 'folder_apex_bpo_q4',
    folderName: 'US & APAC Enterprise Outbound Ops Directors',
    industry: 'Outsourcing / Offshoring',
    location: 'San Francisco, CA',
    status: 'In Cadence',
    cadenceDay: 2,
    touchNumber: 3,
    leadNotes: 'Director is scaling outbound Manila floor by 15 seats. Bottleneck is lead quality and pipeline health: stale contacts, bounced emails and wrong numbers burn rep dials, and the pipeline is thin and hard to forecast. Requested demo on Thursday.',
    footprint: [
      {
        id: 'fp_1',
        timestamp: 'Oct 28, 2026 • 09:15 AM',
        isoDate: '2026-10-28T01:15:00.000Z',
        type: 'email',
        title: 'Email #1 Dispatched',
        summary: 'Subject: "quick question on Apex Global BPO lead data". Highlighted dials wasted on stale contacts and a thin, unpredictable pipeline.',
        repName: 'Emil Halili'
      },
      {
        id: 'fp_2',
        timestamp: 'Oct 28, 2026 • 02:40 PM',
        isoDate: '2026-10-28T06:40:00.000Z',
        type: 'linkedin',
        title: 'LinkedIn #1 Connection',
        summary: 'Sent zero-pitch peer connection note referencing outbound seat economics in Manila & Cebu.',
        repName: 'Emil Halili'
      },
      {
        id: 'fp_3',
        timestamp: 'Oct 29, 2026 • 10:15 AM',
        isoDate: '2026-10-29T02:15:00.000Z',
        type: 'call',
        title: 'Call Notes #1',
        summary: 'Role verified. Prospect confirmed bounced emails, wrong numbers and deals stalling after the first meeting. Pitched verified lists and 150ms objection cues.',
        repName: 'Emil Halili',
        disposition: 'Meeting Booked'
      }
    ]
  },
  {
    id: 'lead_carryover_d9',
    name: 'Marcus Brody',
    company: 'Nexus Call Solutions',
    title: 'VP of Contact Center Ops',
    department: 'Enterprise Lead Gen',
    email: 'mbrody@nexuscall.com',
    phone: '+1 (312) 555-0198',
    headcount: '120 seats',
    website: 'https://nexuscallsolutions.com',
    linkedinUrl: 'https://www.linkedin.com/in/marcus-brody-cx',
    assignedRep: 'Emil Halili',
    tenantId: 'APEX-GLOBAL',
    folderId: 'folder_apex_bpo_q4',
    folderName: 'US & APAC Enterprise Outbound Ops Directors',
    industry: 'Telecommunications',
    location: 'Chicago, IL',
    status: 'Call Back Later',
    cadenceDay: 9,
    touchNumber: 8,
    leadNotes: 'Migrating legacy VICIdial to Twilio SIP. Needs live coaching to shorten onboarding from 6 weeks to 10 days.',
    footprint: [
      {
        id: 'fp_4',
        timestamp: 'Oct 24, 2026 • 11:30 AM',
        isoDate: '2026-10-24T03:30:00.000Z',
        type: 'email',
        title: 'Email #1 Dispatched',
        summary: 'Subject: "rookie lead burn on shared campaigns".',
        repName: 'Emil Halili'
      },
      {
        id: 'fp_5',
        timestamp: 'Oct 26, 2026 • 03:00 PM',
        isoDate: '2026-10-26T07:00:00.000Z',
        type: 'email',
        title: 'Email #2 Dispatched',
        summary: 'Subject: "72-hour floor ramp / tried you just now". Referenced 150ms objection sparring.',
        repName: 'Emil Halili'
      },
      {
        id: 'fp_6',
        timestamp: 'Oct 28, 2026 • 04:15 PM',
        isoDate: '2026-10-28T08:15:00.000Z',
        type: 'call',
        title: 'Call Notes #1',
        summary: 'Gatekeeper connect. Marcus was in operational review. Requested callback Friday at 10:00 AM.',
        repName: 'Emil Halili',
        disposition: 'Call Back Later'
      }
    ]
  },
  {
    id: 'lead_carryover_d15',
    name: 'Elena Rostova',
    company: 'ClearDial Telephony',
    title: 'Chief Revenue Officer',
    department: 'Sales & Client Retention',
    email: 'elena@cleardial.io',
    phone: '+1 (646) 772-9102',
    headcount: '45 seats',
    website: 'https://cleardial.io',
    linkedinUrl: 'https://www.linkedin.com/in/elena-rostova-sales',
    assignedRep: 'Julian Vance',
    tenantId: 'APEX-GLOBAL',
    folderId: 'folder_apex_bpo_q4',
    folderName: 'US & APAC Enterprise Outbound Ops Directors',
    industry: 'Computer Software',
    location: 'New York, NY',
    status: 'In Cadence',
    cadenceDay: 15,
    touchNumber: 10,
    leadNotes: 'Actively evaluating AI voice sparring. Budget allocated for Q4 tool enablement.',
    footprint: [
      {
        id: 'fp_7',
        timestamp: 'Oct 20, 2026 • 08:45 AM',
        isoDate: '2026-10-20T00:45:00.000Z',
        type: 'email',
        title: 'Email #1 Dispatched',
        summary: 'Subject: "quick question on ClearDial Telephony ramp time".',
        repName: 'Emil Halili'
      },
      {
        id: 'fp_8',
        timestamp: 'Oct 25, 2026 • 01:20 PM',
        isoDate: '2026-10-25T05:20:00.000Z',
        type: 'call',
        title: 'Call Notes #1',
        summary: 'Left Voicemail Drop #1 (15s problem-solving script).',
        repName: 'Emil Halili',
        disposition: 'Left Voicemail'
      }
    ]
  },
  {
    id: 'lead_new_d1',
    name: 'Carlos Mendoza',
    company: 'Solaria Energy Sales',
    title: 'Managing Director',
    department: 'Solar Appointment Setting',
    email: 'carlos@solariaenergy.com',
    phone: '+1 (602) 441-9981',
    headcount: '80 seats',
    website: 'https://solariaenergy.com',
    linkedinUrl: 'https://www.linkedin.com/in/carlos-mendoza-solar',
    assignedRep: 'Julian Vance',
    tenantId: 'APEX-GLOBAL',
    folderId: 'folder_apex_bpo_q4',
    folderName: 'US & APAC Enterprise Outbound Ops Directors',
    industry: 'Renewables & Environment',
    location: 'Phoenix, AZ',
    status: 'New Lead',
    cadenceDay: 1,
    touchNumber: 1,
    leadNotes: 'Inbound list intake. BPO runs commercial solar appointment setting for B2B installers.',
    footprint: [
      {
        id: 'fp_9',
        timestamp: 'Oct 29, 2026 • 08:30 AM',
        isoDate: '2026-10-29T00:30:00.000Z',
        type: 'status',
        title: 'Lead Enrolled in Cadence',
        summary: 'Enrolled into 19-Day Outbound BPO Socratic Cadence.',
        repName: 'System'
      }
    ]
  },
  // Fictional B2B SaaS buyers for the BPO (AI + Human-in-the-Loop) script pack.
  {
    id: 'lead_saas_priya_d1',
    name: 'Priya Raman',
    company: 'LedgerLoop',
    title: 'VP of Operations',
    department: 'Support & Operations',
    email: 'priya@ledgerloop.example',
    phone: '+1 (512) 555-0143',
    headcount: '120 employees',
    website: 'https://ledgerloop.example',
    linkedinUrl: '',
    assignedRep: 'Emil Halili',
    tenantId: 'APEX-GLOBAL',
    folderId: 'folder_apex_bpo_q4',
    folderName: 'US & APAC Enterprise Outbound Ops Directors',
    industry: 'Computer Software',
    location: 'Austin, TX',
    status: 'New Lead',
    cadenceDay: 1,
    touchNumber: 1,
    leadNotes: 'B2B SaaS (billing and reconciliation). Leans hard on an AI support chatbot and automation to keep headcount flat; escalations pile up on two support leads. Tried offshore support before and pulled it back in-house.',
    footprint: [
      {
        id: 'fp_10',
        timestamp: 'Nov 12, 2026 • 09:00 AM',
        isoDate: '2026-11-12T01:00:00.000Z',
        type: 'status',
        title: 'Lead Enrolled in Cadence',
        summary: 'Enrolled into the AI + Human-in-the-Loop outbound cadence.',
        repName: 'System'
      }
    ]
  },
  {
    id: 'lead_saas_kestrel_d1',
    name: 'Daniel Okafor',
    company: 'KestrelCart',
    title: 'Chief Operating Officer',
    department: 'Operations',
    email: 'daniel.okafor@kestrelcart.example',
    phone: '+1 (720) 555-0176',
    headcount: '90 employees',
    website: 'https://kestrelcart.example',
    linkedinUrl: '',
    assignedRep: 'Emil Halili',
    tenantId: 'APEX-GLOBAL',
    folderId: 'folder_apex_bpo_q4',
    folderName: 'US & APAC Enterprise Outbound Ops Directors',
    industry: 'E-commerce Software',
    location: 'Denver, CO',
    status: 'New Lead',
    cadenceDay: 1,
    touchNumber: 1,
    leadNotes: 'E-commerce SaaS platform for B2B merchants. AI handles tier-one tickets and order routing; complex merchant escalations and data entry backlog land on a small ops team.',
    footprint: [
      {
        id: 'fp_11',
        timestamp: 'Nov 12, 2026 • 09:05 AM',
        isoDate: '2026-11-12T01:05:00.000Z',
        type: 'status',
        title: 'Lead Enrolled in Cadence',
        summary: 'Enrolled into the AI + Human-in-the-Loop outbound cadence.',
        repName: 'System'
      }
    ]
  }
];

/** Sample leads added after demo browsers were seeded: merged into stored demo contacts once. */
const DEMO_SEED_MERGE_KEY = 'appy_demo_seed_merge_v2';
const DEMO_SEED_MERGE_IDS = ['lead_saas_priya_d1', 'lead_saas_kestrel_d1'];

/**
 * Demo workspace only, once per browser: add the newer sample leads a stored demo list is missing,
 * right after the sample leads it already holds. Existing records are never changed or removed.
 * Returns the same array when nothing was added.
 */
function mergeMissingDemoSeeds(stored: ContactRecord[]): ContactRecord[] {
  try {
    if (localStorage.getItem(DEMO_SEED_MERGE_KEY) === '1') return stored;
    const ids = new Set(stored.map((c) => c.id));
    const emails = new Set(stored.map((c) => (c.email || '').toLowerCase()).filter(Boolean));
    const missing = DEMO_INITIAL_DEFAULT_CONTACTS.filter(
      (c) => DEMO_SEED_MERGE_IDS.includes(c.id) && !ids.has(c.id) && !emails.has(c.email.toLowerCase())
    );
    localStorage.setItem(DEMO_SEED_MERGE_KEY, '1');
    if (missing.length === 0) return stored;
    let lastSeed = -1;
    stored.forEach((c, i) => {
      if (DEMO_SEED_IDS.has(c.id)) lastSeed = i;
    });
    const at = lastSeed >= 0 ? lastSeed + 1 : stored.length;
    const merged = [...stored.slice(0, at), ...missing, ...stored.slice(at)];
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return stored;
  }
}

/**
 * Get all stored contacts (with automatic fallback to initial demo contacts)
 */
export function getStoredContacts(): ContactRecord[] {
  if (typeof window === 'undefined') {
    return initialDefaultContacts();
  }

  try {
    const raw = localStorage.getItem(CONTACTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.length > 0) {
      if (isDemoWorkspace() && !DEMO_UI) {
        cleanDemoPlaybookKeys();
        const cleaned = mergeMissingDemoSeeds(
          cleanStoredDemoText(CONTACTS_STORAGE_KEY, parsed, DEMO_INITIAL_DEFAULT_CONTACTS)
        );
        if (cleaned !== parsed) {
          localStorage.setItem('sdr_active_csv_leads', JSON.stringify(cleaned));
          return cleaned;
        }
      }
      // Demo: the sample-lead fetch can be cut short by navigating away right after the seed was
      // written. While the store still holds only seed leads, fetch them again.
      if (
        isDemoWorkspace() &&
        !demoBulkRequested &&
        parsed.length <= DEMO_INITIAL_DEFAULT_CONTACTS.length &&
        parsed.every((c: ContactRecord) => DEMO_SEED_IDS.has(c.id))
      ) {
        loadDemoBulkContacts();
      }
      return parsed;
    }
    const seed = initialDefaultContacts();
    if (isDemoWorkspace()) {
      localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(seed));
      localStorage.setItem(DEMO_SEED_MERGE_KEY, '1');
      loadDemoBulkContacts();
    }
    return seed;
  } catch (err) {
    console.warn('[LeadStore] Failed to read contacts:', err);
    return initialDefaultContacts();
  }
}

let demoBulkRequested = false;
const DEMO_SEED_IDS = new Set(DEMO_INITIAL_DEFAULT_CONTACTS.map((c) => c.id));

/**
 * Demo workspace only: fetch the 1,000 sample contacts from the staff-only API (they're kept out
 * of the client bundle), merge them into the store and broadcast the usual update event.
 */
function loadDemoBulkContacts(): void {
  if (demoBulkRequested || typeof window === 'undefined') return;
  demoBulkRequested = true;
  fetch('/api/demo/contacts', { cache: 'no-store', credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : null))
    .then((data: { contacts?: ContactRecord[]; folders?: IcpFolder[]; seedId?: string; inbox?: unknown[] } | null) => {
      const bulk = Array.isArray(data?.contacts) ? data.contacts : [];
      // Demo deployment: the seed's lists come with its contacts (and its id, so a reset is noticed).
      if (DEMO_UI && data) {
        try {
          if (data.seedId) localStorage.setItem(DEMO_SEED_ID_KEY, data.seedId);
          if (Array.isArray(data.folders) && data.folders.length) {
            const have = (() => {
              try {
                const f = JSON.parse(localStorage.getItem(FOLDERS_STORAGE_KEY) || '[]');
                return Array.isArray(f) ? f : [];
              } catch {
                return [];
              }
            })();
            if (have.length === 0) saveStoredFolders(data.folders);
          }
          const inbox = localStorage.getItem('sdr_unified_inbox_emails');
          if (Array.isArray(data.inbox) && data.inbox.length && (!inbox || inbox.trim() === '[]')) {
            localStorage.setItem('sdr_unified_inbox_emails', JSON.stringify(data.inbox));
          }
        } catch {
          // storage full or unavailable: contacts still load below
        }
      }
      // The workspace may have changed while the request was in flight.
      if (bulk.length === 0 || !isDemoWorkspace()) return;
      let current: ContactRecord[] = [];
      try {
        const parsed = JSON.parse(localStorage.getItem(CONTACTS_STORAGE_KEY) || '[]');
        if (Array.isArray(parsed)) current = parsed;
      } catch {
        // unreadable store: start from the bulk set
      }
      const known = new Set(current.map((c) => c.id));
      // Fictional sample leads stay first (they're what demos open on); the bulk list follows.
      saveStoredContacts([...current, ...bulk.filter((c) => !known.has(c.id))]);
      if (DEMO_UI) window.dispatchEvent(new Event(DEMO_SEEDED_EVENT));
    })
    .catch((err) => {
      demoBulkRequested = false;
      console.warn('[LeadStore] Could not load demo contacts:', err);
    });
}

/**
 * Persist contacts and broadcast change event
 */
export function saveStoredContacts(contacts: ContactRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(contacts));
    // Also sync with active CSV leads for Calling Floor compatibility
    localStorage.setItem('sdr_active_csv_leads', JSON.stringify(contacts));

    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CONTACTS_BROADCAST);
      ch.postMessage({ type: 'CONTACTS_UPDATED', contacts });
      ch.close();
    }
  } catch (err) {
    console.warn('[LeadStore] Failed to save contacts:', err);
  }
}

/**
 * Get all stored ICP Folders
 */
export function getStoredFolders(): IcpFolder[] {
  if (typeof window === 'undefined') {
    return initialDefaultFolders();
  }
  try {
    const raw = localStorage.getItem(FOLDERS_STORAGE_KEY);
    if (!raw) {
      const seed = initialDefaultFolders();
      if (isDemoWorkspace()) localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0 && isDemoWorkspace() && !DEMO_UI) {
      return cleanStoredDemoText(FOLDERS_STORAGE_KEY, parsed, DEMO_INITIAL_DEFAULT_FOLDERS);
    }
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : initialDefaultFolders();
  } catch {
    return initialDefaultFolders();
  }
}

/**
 * Save ICP Folders and broadcast update
 */
export function saveStoredFolders(folders: IcpFolder[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(folders));
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CONTACTS_BROADCAST);
      ch.postMessage({ type: 'FOLDERS_UPDATED', folders });
      ch.close();
    }
  } catch (err) {
    console.warn('[LeadStore] Failed to save folders:', err);
  }
}

/**
 * Get all stored Pipeline Kanban Stages
 */
export function getStoredPipelineStages(): PipelineStageConfig[] {
  if (typeof window === 'undefined') {
    return DEFAULT_PIPELINE_STAGES;
  }
  try {
    const raw = localStorage.getItem(PIPELINE_STAGES_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(
        PIPELINE_STAGES_STORAGE_KEY,
        JSON.stringify(DEFAULT_PIPELINE_STAGES)
      );
      return DEFAULT_PIPELINE_STAGES;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : DEFAULT_PIPELINE_STAGES;
  } catch {
    return DEFAULT_PIPELINE_STAGES;
  }
}

let stagesSnapshotRaw: string | null | undefined;
let stagesSnapshot: PipelineStageConfig[] = DEFAULT_PIPELINE_STAGES;

/**
 * Read-only, referentially stable view of the pipeline stages for useSyncExternalStore
 * (pair with subscribeToPipelineStages). Never writes to storage.
 */
export function getPipelineStagesSnapshot(): PipelineStageConfig[] {
  if (typeof window === 'undefined') return DEFAULT_PIPELINE_STAGES;
  try {
    const raw = localStorage.getItem(PIPELINE_STAGES_STORAGE_KEY);
    if (raw === stagesSnapshotRaw) return stagesSnapshot;
    stagesSnapshotRaw = raw;
    const parsed = raw ? JSON.parse(raw) : null;
    stagesSnapshot = Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_PIPELINE_STAGES;
  } catch {
    stagesSnapshot = DEFAULT_PIPELINE_STAGES;
  }
  return stagesSnapshot;
}

/** Server snapshot for useSyncExternalStore. */
export function getServerPipelineStagesSnapshot(): PipelineStageConfig[] {
  return DEFAULT_PIPELINE_STAGES;
}

const STAGES_LOCAL_EVENT = 'appointmentlyy_pipeline_stages_changed';

/** Subscribe to pipeline stage edits (this tab, other tabs and other windows). */
export function subscribeToPipelineStages(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === PIPELINE_STAGES_STORAGE_KEY) callback();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(STAGES_LOCAL_EVENT, callback);
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CONTACTS_BROADCAST);
    channel.onmessage = (event) => {
      if (event.data?.type === 'STAGES_UPDATED') callback();
    };
  }
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(STAGES_LOCAL_EVENT, callback);
    if (channel) channel.close();
  };
}

/**
 * Save Pipeline Kanban Stages and broadcast update
 */
export function saveStoredPipelineStages(stages: PipelineStageConfig[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PIPELINE_STAGES_STORAGE_KEY, JSON.stringify(stages));
    window.dispatchEvent(new Event(STAGES_LOCAL_EVENT));
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CONTACTS_BROADCAST);
      ch.postMessage({ type: 'STAGES_UPDATED', stages });
      ch.close();
    }
  } catch (err) {
    console.warn('[LeadStore] Failed to save pipeline stages:', err);
  }
}

/**
 * Rename/update an existing Pipeline Kanban Stage and migrate contacts currently in that stage
 */
export function updatePipelineStageConfig(
  stageId: string,
  updates: {
    label: string;
    subtitle?: string;
    dotColor?: string;
    badgeStyle?: string;
    dealProbability?: number;
  }
): PipelineStageConfig[] {
  const stages = getStoredPipelineStages();
  const idx = stages.findIndex((s) => s.id === stageId);
  if (idx === -1) return stages;

  const oldStage = stages[idx];
  const cleanLabel = updates.label.trim() || oldStage.label;
  const newStatusValue = cleanLabel;

  const updatedStage: PipelineStageConfig = {
    ...oldStage,
    label: cleanLabel,
    statusValue: newStatusValue,
    subtitle:
      updates.subtitle !== undefined ? updates.subtitle : oldStage.subtitle,
    dotColor: updates.dotColor || oldStage.dotColor,
    badgeStyle: updates.badgeStyle || oldStage.badgeStyle,
    dealProbability:
      updates.dealProbability !== undefined
        ? updates.dealProbability
        : oldStage.dealProbability,
  };

  stages[idx] = updatedStage;
  saveStoredPipelineStages(stages);

  // If the stage label/statusValue changed, migrate all contacts that were on the old statusValue
  if (oldStage.statusValue !== newStatusValue) {
    const contacts = getStoredContacts();
    let changed = false;
    const migrated = contacts.map((c) => {
      if (
        (c.status || '').toLowerCase() === oldStage.statusValue.toLowerCase() ||
        (c.status || '').toLowerCase() === oldStage.label.toLowerCase()
      ) {
        changed = true;
        return { ...c, status: newStatusValue };
      }
      return c;
    });
    if (changed) {
      saveStoredContacts(migrated);
    }
  }

  return stages;
}

/**
 * Add a brand new Pipeline Kanban Stage at a specific position (or before Disqualified)
 */
export function addCustomPipelineStage(params: {
  label: string;
  subtitle?: string;
  dotColor?: string;
  badgeStyle?: string;
  dealProbability?: number;
}): PipelineStageConfig[] {
  const stages = getStoredPipelineStages();
  const cleanLabel = params.label.trim();
  if (!cleanLabel) return stages;

  const newStage: PipelineStageConfig = {
    id: `col_custom_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
    statusValue: cleanLabel,
    label: cleanLabel,
    subtitle: params.subtitle?.trim() || 'Custom outbound pipeline stage',
    dotColor: params.dotColor || 'bg-indigo-500',
    badgeStyle:
      params.badgeStyle || 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dealProbability:
      params.dealProbability !== undefined ? params.dealProbability : 0.5,
  };

  // Insert right before 'Disqualified' if present, else append
  const disqIdx = stages.findIndex((s) =>
    s.statusValue.toLowerCase().includes('disqual')
  );
  const nextStages = [...stages];
  if (disqIdx !== -1) {
    nextStages.splice(disqIdx, 0, newStage);
  } else {
    nextStages.push(newStage);
  }

  saveStoredPipelineStages(nextStages);
  return nextStages;
}

/**
 * Reorder a Pipeline Kanban Stage left (-1) or right (+1)
 */
export function movePipelineStageOrder(
  stageId: string,
  direction: 'left' | 'right'
): PipelineStageConfig[] {
  const stages = [...getStoredPipelineStages()];
  const idx = stages.findIndex((s) => s.id === stageId);
  if (idx === -1) return stages;

  const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= stages.length) return stages;

  const temp = stages[idx];
  stages[idx] = stages[targetIdx];
  stages[targetIdx] = temp;

  saveStoredPipelineStages(stages);
  return stages;
}

/**
 * Delete a Pipeline Kanban Stage and move any contacts in it to the first stage
 */
export function deletePipelineStage(stageId: string): PipelineStageConfig[] {
  const stages = getStoredPipelineStages();
  if (stages.length <= 2) return stages; // Keep at least 2 columns

  const target = stages.find((s) => s.id === stageId);
  const remaining = stages.filter((s) => s.id !== stageId);
  saveStoredPipelineStages(remaining);

  if (target && remaining.length > 0) {
    const fallbackStatus = remaining[0].statusValue;
    const contacts = getStoredContacts();
    let changed = false;
    const migrated = contacts.map((c) => {
      if (
        (c.status || '').toLowerCase() === target.statusValue.toLowerCase() ||
        (c.status || '').toLowerCase() === target.label.toLowerCase()
      ) {
        changed = true;
        return { ...c, status: fallbackStatus };
      }
      return c;
    });
    if (changed) {
      saveStoredContacts(migrated);
    }
  }

  return remaining;
}

/**
 * Reset Pipeline Kanban Stages back to default
 */
export function resetPipelineStagesToDefault(): PipelineStageConfig[] {
  saveStoredPipelineStages(DEFAULT_PIPELINE_STAGES);
  return DEFAULT_PIPELINE_STAGES;
}

/**
 * Create a new ICP Folder, equally distribute its pulled leads across selected reps (if provided),
 * and persist both the Folder and the Contacts into Global Contacts & Calling Floor.
 */
export function createIcpFolderWithLeads(params: {
  folderName: string;
  tenantCode: string;
  tenantName: string;
  createdBy: string;
  filtersSummary: IcpFolder['filtersSummary'];
  newLeads: Omit<ContactRecord, 'folderId' | 'folderName' | 'assignedRep'>[];
  selectedReps: string[];
  /**
   * Buying-committee lists: keep each company's people with one rep (the rep with the fewest
   * leads so far gets the next company), so one rep works the whole committee.
   */
  keepCompaniesTogether?: boolean;
  /**
   * Where the leads came from, when it was not a Lead Finder pull (e.g. leads a teammate assigned):
   * the first history line on each lead and the activity event source. Unset = Lead Finder pull.
   */
  origin?: { footprintTitle: string; source: string };
}): { folder: IcpFolder; addedContacts: ContactRecord[]; skippedDuplicates: number } {
  const folderId = `folder_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const cleanReps = params.selectedReps.filter(Boolean);
  const repCounts: Record<string, number> = {};
  cleanReps.forEach((r) => (repCounts[r] = 0));
  const companyRep = new Map<string, string>();
  const plannedCounts: Record<string, number> = Object.fromEntries(cleanReps.map((r) => [r, 0]));
  const repFor = (lead: { company?: string; website?: string }, idx: number): string => {
    if (!params.keepCompaniesTogether || !cleanReps.length) return cleanReps[idx % cleanReps.length];
    const key = (lead.website || lead.company || `#${idx}`).toLowerCase();
    let rep = companyRep.get(key);
    if (!rep) {
      rep = cleanReps.reduce((best, r) => (plannedCounts[r] < plannedCounts[best] ? r : best), cleanReps[0]);
      companyRep.set(key, rep);
    }
    plannedCounts[rep] += 1;
    return rep;
  };

  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const formattedTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const timestampStr = `${formattedDate} • ${formattedTime}`;

  const stampedLeads: ContactRecord[] = params.newLeads.map((lead, idx) => {
    const assignedRep =
      cleanReps.length > 0
        ? repFor(lead, idx)
        : params.createdBy || 'Unassigned';

    if (cleanReps.length > 0) {
      repCounts[assignedRep] = (repCounts[assignedRep] || 0) + 1;
    }

    return {
      ...lead,
      tenantId: params.tenantCode,
      folderId,
      folderName: params.folderName.trim(),
      assignedRep,
      footprint: [
        {
          id: `fp_${Date.now()}_${idx}`,
          timestamp: timestampStr,
          isoDate: now.toISOString(),
          type: 'status',
          title: params.origin?.footprintTitle || 'Pulled via Appointmentlyy ICP Cloud',
          summary: `Saved into folder "${params.folderName.trim()}" and assigned to ${assignedRep}.`,
          repName: params.createdBy,
        },
        ...(lead.footprint || []),
      ],
    };
  });

  const existingContacts = getStoredContacts();
  // De-duplicate by ID within the same tenant before finalizing folder counts
  const existingIds = new Set(existingContacts.map((c) => `${c.tenantId}:${c.id}`));
  const uniqueNew = stampedLeads.filter((c) => !existingIds.has(`${c.tenantId}:${c.id}`));
  const skippedDuplicates = stampedLeads.length - uniqueNew.length;

  const actualRepCounts: Record<string, number> = {};
  cleanReps.forEach((r) => (actualRepCounts[r] = 0));
  uniqueNew.forEach((c) => {
    if (c.assignedRep) actualRepCounts[c.assignedRep] = (actualRepCounts[c.assignedRep] || 0) + 1;
  });

  const distributedReps: IcpFolderRepSlice[] =
    cleanReps.length > 0
      ? cleanReps.map((repName) => ({ repName, leadCount: actualRepCounts[repName] || 0 }))
      : [{ repName: params.createdBy || 'Unassigned', leadCount: uniqueNew.length }];

  const newFolder: IcpFolder = {
    id: folderId,
    name: params.folderName.trim(),
    tenantCode: params.tenantCode,
    tenantName: params.tenantName,
    createdBy: params.createdBy,
    createdAt: now.toISOString(),
    filtersSummary: params.filtersSummary,
    totalLeads: uniqueNew.length,
    distributedReps,
  };

  const existingFolders = getStoredFolders();
  saveStoredFolders([newFolder, ...existingFolders]);

  saveStoredContacts([...uniqueNew, ...existingContacts]);
  emitContactsCreated(uniqueNew, { source: params.origin?.source || 'Lead Finder pull' });

  return { folder: newFolder, addedContacts: uniqueNew, skippedDuplicates };
}

/**
 * Equally re-distribute all leads inside a specific ICP Folder across X selected SDR Reps (Round-Robin)
 */
export function distributeFolderEquallyToReps(
  folderId: string,
  selectedReps: string[],
  actorName: string = 'Admin'
): { updatedFolder: IcpFolder | null; updatedCount: number } {
  const cleanReps = selectedReps.map((r) => r.trim()).filter(Boolean);
  if (!folderId || cleanReps.length === 0) {
    return { updatedFolder: null, updatedCount: 0 };
  }

  const allContacts = getStoredContacts();
  const repCounts: Record<string, number> = {};
  cleanReps.forEach((r) => (repCounts[r] = 0));

  let folderMatchIndex = 0;
  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const formattedTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const timestampStr = `${formattedDate} • ${formattedTime}`;

  const updatedContacts = allContacts.map((contact) => {
    if (contact.folderId !== folderId) return contact;
    const assignedRep = cleanReps[folderMatchIndex % cleanReps.length];
    folderMatchIndex++;
    repCounts[assignedRep] = (repCounts[assignedRep] || 0) + 1;

    return {
      ...contact,
      assignedRep,
      footprint: [
        {
          id: `fp_dist_${Date.now()}_${folderMatchIndex}`,
          timestamp: timestampStr,
          isoDate: now.toISOString(),
          type: 'status' as const,
          title: 'Equal Round-Robin Rep Distribution',
          summary: `Distributed equally across ${cleanReps.length} reps by ${actorName}. Assigned to ${assignedRep}.`,
          repName: actorName,
        },
        ...(contact.footprint || []),
      ],
    };
  });

  saveStoredContacts(updatedContacts);

  const folders = getStoredFolders();
  const fIdx = folders.findIndex((f) => f.id === folderId);
  if (fIdx === -1) {
    return { updatedFolder: null, updatedCount: folderMatchIndex };
  }

  const updatedFolder: IcpFolder = {
    ...folders[fIdx],
    totalLeads: folderMatchIndex || folders[fIdx].totalLeads,
    distributedReps: cleanReps.map((repName) => ({
      repName,
      leadCount: repCounts[repName] || 0,
    })),
  };

  folders[fIdx] = updatedFolder;
  saveStoredFolders(folders);

  return { updatedFolder, updatedCount: folderMatchIndex };
}

/**
 * Add a direct note to a lead (essential for clients without CRM)
 */
export function addContactNote(
  contactId: string, 
  noteText: string, 
  repName: string = 'Emil Halili'
): ContactRecord | null {
  if (!contactId || !noteText.trim()) return null;

  const contacts = getStoredContacts();
  const index = contacts.findIndex(c => c.id === contactId || c.email.toLowerCase() === contactId.toLowerCase());
  if (index === -1) return null;

  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const formattedTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const timestampStr = `${formattedDate} • ${formattedTime}`;

  const newFootprint: LeadFootprintItem = {
    id: `fp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: timestampStr,
    isoDate: now.toISOString(),
    type: 'note',
    title: 'Manual Lead Note Added',
    summary: noteText.trim(),
    repName
  };

  const updatedContact: ContactRecord = {
    ...contacts[index],
    leadNotes: contacts[index].leadNotes 
      ? `${noteText.trim()}\n\n---\n${contacts[index].leadNotes}`
      : noteText.trim(),
    footprint: [newFootprint, ...(contacts[index].footprint || [])]
  };

  contacts[index] = updatedContact;
  saveStoredContacts(contacts);
  return updatedContact;
}

/**
 * Record a communication touch (call, email, linkedin, disposition) into lead footprint
 */
export function recordContactTouch(
  contactIdOrEmail: string,
  touch: {
    type: 'call' | 'email' | 'linkedin' | 'note' | 'status';
    title: string;
    summary: string;
    repName?: string;
    disposition?: string;
    activityKey?: string;
  }
): ContactRecord | null {
  if (!contactIdOrEmail) return null;

  const contacts = getStoredContacts();
  const index = contacts.findIndex(
    c => c.id === contactIdOrEmail || c.email.toLowerCase() === contactIdOrEmail.toLowerCase()
  );
  if (index === -1) return null;

  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const formattedTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  const timestampStr = `${formattedDate} • ${formattedTime}`;

  const newFootprint: LeadFootprintItem = {
    id: `fp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: timestampStr,
    isoDate: now.toISOString(),
    type: touch.type,
    title: touch.title,
    summary: touch.summary,
    repName: touch.repName || 'Rep',
    disposition: touch.disposition,
    ...(touch.activityKey ? { activityKey: touch.activityKey } : {})
  };

  const nextStatus = touch.disposition || contacts[index].status;

  const updatedContact: ContactRecord = {
    ...contacts[index],
    status: nextStatus,
    footprint: [newFootprint, ...(contacts[index].footprint || [])]
  };

  contacts[index] = updatedContact;
  saveStoredContacts(contacts);
  return updatedContact;
}

/**
 * Undo activity checklist ticks: remove the given timeline entries from a lead. Only entries that
 * were ticked on the checklist (they carry an activityKey) can be removed; other history is kept.
 */
export function removeContactActivityTicks(
  contactId: string,
  footprintIds: string[]
): ContactRecord | null {
  if (!contactId || footprintIds.length === 0) return null;

  const contacts = getStoredContacts();
  const index = contacts.findIndex(c => c.id === contactId);
  if (index === -1) return null;

  const updatedContact: ContactRecord = {
    ...contacts[index],
    footprint: (contacts[index].footprint || []).filter(
      fp => !(fp.activityKey && footprintIds.includes(fp.id))
    )
  };

  contacts[index] = updatedContact;
  saveStoredContacts(contacts);
  return updatedContact;
}

/**
 * Move a contact to a new Pipeline Kanban stage and log the stage change in the lead's footprint
 */
export function updateContactPipelineStage(
  contactId: string,
  newStatus: string,
  actorName: string = 'Emil Halili'
): ContactRecord | null {
  if (!contactId || !newStatus) return null;

  const contacts = getStoredContacts();
  const index = contacts.findIndex((c) => c.id === contactId);
  if (index === -1) return null;

  const prevStatus = contacts[index].status;
  if (prevStatus === newStatus) return contacts[index];

  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const timestampStr = `${formattedDate} • ${formattedTime}`;

  const stageFootprint: LeadFootprintItem = {
    id: `fp_pipe_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: timestampStr,
    isoDate: now.toISOString(),
    type: 'status',
    title: `Pipeline Stage → ${newStatus}`,
    summary: `Moved from "${prevStatus}" to "${newStatus}" on the Pipeline Kanban Board.`,
    repName: actorName,
    disposition: newStatus,
  };

  const updatedContact: ContactRecord = {
    ...contacts[index],
    status: newStatus,
    touchNumber: (contacts[index].touchNumber || 0) + 1,
    footprint: [stageFootprint, ...(contacts[index].footprint || [])],
  };

  contacts[index] = updatedContact;
  saveStoredContacts(contacts);
  emitActivityEvent({
    type: 'pipeline.stage_changed',
    contact: eventContact(updatedContact),
    stage: { from: pipelineStageLabel(prevStatus), to: pipelineStageLabel(newStatus) },
  });
  return updatedContact;
}

/** A lead status as its Pipeline stage label (stages are user-editable), for integrations. */
function pipelineStageLabel(status: string | undefined): string {
  const s = (status || '').trim();
  if (!s) return '';
  try {
    const stage = getStoredPipelineStages().find((st) => st.statusValue === s || st.label.toLowerCase() === s.toLowerCase());
    return stage?.label || s;
  } catch {
    return s;
  }
}

// ------------------------------------------------------------------ Rep ownership

/** Comparable form of a rep name or email: lower case, letters and digits only. */
function repKey(value?: string | null): string {
  return (value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const UNASSIGNED_KEYS = new Set(['', 'unassigned', 'none', 'rep']);

/** True when a lead has no real owner yet. */
export function isContactUnassigned(contact: Pick<ContactRecord, 'assignedRep'>): boolean {
  return UNASSIGNED_KEYS.has(repKey(contact.assignedRep));
}

/**
 * The ways one person can appear in ContactRecord.assignedRep: their display name, their email,
 * the email's local part and the name derived from it ("julian.vance@x.com" → "Julian Vance").
 * Compared case- and punctuation-insensitively.
 */
export function getRepIdentityKeys(user: { repName?: string | null; email?: string | null }): Set<string> {
  const keys = new Set<string>();
  const add = (v?: string | null) => {
    const k = repKey(v);
    if (k && !UNASSIGNED_KEYS.has(k)) keys.add(k);
  };
  add(user.repName);
  const email = (user.email || '').trim();
  if (email) {
    add(email);
    if (email.includes('@')) {
      add(email.split('@')[0]);
      add(formatRepNameFromEmail(email));
    }
  }
  return keys;
}

/** Whether a lead is assigned to this person (by name or email, case-insensitive). */
export function isContactAssignedTo(
  contact: Pick<ContactRecord, 'assignedRep'>,
  user: { repName?: string | null; email?: string | null } | Set<string>
): boolean {
  const k = repKey(contact.assignedRep);
  if (!k || UNASSIGNED_KEYS.has(k)) return false;
  const keys = user instanceof Set ? user : getRepIdentityKeys(user);
  return keys.has(k);
}

/** Whether two rep labels name the same person (case- and punctuation-insensitive). */
export function isSameRep(a?: string | null, b?: string | null): boolean {
  const ka = repKey(a);
  return !!ka && ka === repKey(b);
}

// ------------------------------------------------------------------ Dialer call outcomes

function footprintTimestamp(now: Date): string {
  const formattedDate = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const formattedTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  return `${formattedDate} • ${formattedTime}`;
}

function findContactIndex(contacts: ContactRecord[], idOrEmail: string): number {
  const needle = idOrEmail.trim().toLowerCase();
  if (!needle) return -1;
  const byId = contacts.findIndex((c) => c.id === idOrEmail);
  if (byId !== -1) return byId;
  return contacts.findIndex((c) => !!c.email && c.email.trim().toLowerCase() === needle);
}

/** Lead fields the Dialer knows about, used to add a lead that isn't in Contacts yet. */
export interface DialerLeadSnapshot {
  id?: string;
  name: string;
  company?: string;
  title?: string;
  department?: string;
  email?: string;
  phone?: string;
  headcount?: string;
  website?: string;
  linkedinUrl?: string;
  cadenceDay?: number;
  touchNumber?: number;
}

/**
 * Log a Dialer call outcome on a lead and move it to the outcome's pipeline stage, in one save so
 * the Pipeline updates at once (same broadcast as every contact change).
 *
 * - `stageStatus`: the target stage's statusValue, or null to keep the lead's current stage.
 * - A lead without an owner becomes the caller's, so it shows in their Pipeline.
 * - A lead that only exists in the Dialer queue (e.g. an old cached CSV) is added to Contacts,
 *   owned by the caller, when `lead` is given.
 */
export function recordCallOutcome(params: {
  contactIdOrEmail: string;
  disposition: string;
  stageStatus: string | null;
  title: string;
  summary: string;
  repName: string;
  tenantId?: string;
  lead?: DialerLeadSnapshot;
}): ContactRecord | null {
  if (typeof window === 'undefined' || !params.contactIdOrEmail) return null;

  const contacts = [...getStoredContacts()];
  let index = findContactIndex(contacts, params.contactIdOrEmail);
  let createdNow: ContactRecord | null = null;
  const now = new Date();
  const timestamp = footprintTimestamp(now);
  const rep = (params.repName || '').trim();

  if (index === -1) {
    const lead = params.lead;
    if (!lead || !lead.name?.trim()) return null;
    const created: ContactRecord = {
      id: lead.id || `contact_${now.getTime()}_${Math.random().toString(36).substring(2, 6)}`,
      name: lead.name.trim(),
      company: lead.company || '',
      title: lead.title || '',
      department: lead.department || '',
      email: lead.email || '',
      phone: lead.phone || '',
      headcount: lead.headcount || '',
      website: lead.website || '',
      linkedinUrl: lead.linkedinUrl || '',
      assignedRep: rep || 'Unassigned',
      tenantId: params.tenantId || '',
      status: 'New Lead',
      // 0 = not in a cadence. Nothing here enrols a lead, so no default "Day 1".
      cadenceDay: lead.cadenceDay || 0,
      touchNumber: lead.touchNumber || 0,
      leadNotes: '',
      footprint: [
        {
          id: `fp_added_${now.getTime()}`,
          timestamp,
          isoDate: now.toISOString(),
          type: 'status',
          title: 'Added from the Dialer',
          summary: `Called from the Dialer queue and added to Contacts, owned by ${rep || 'Unassigned'}.`,
          repName: rep || 'System',
        },
      ],
    };
    contacts.unshift(created);
    index = 0;
    createdNow = created;
  }

  const current = contacts[index];
  const callFootprint: LeadFootprintItem = {
    id: `fp_${now.getTime()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp,
    isoDate: now.toISOString(),
    type: 'call',
    title: params.title,
    summary: params.summary,
    repName: rep || 'System',
    disposition: params.disposition,
  };

  const updated: ContactRecord = {
    ...current,
    assignedRep: isContactUnassigned(current) && rep ? rep : current.assignedRep,
    status: params.stageStatus || current.status || 'New Lead',
    lastDisposition: params.disposition,
    lastDispositionAt: now.toISOString(),
    lastDispositionBy: rep || current.lastDispositionBy,
    footprint: [callFootprint, ...(current.footprint || [])],
  };

  contacts[index] = updated;
  saveStoredContacts(contacts);
  // Integrations: a lead new to Contacts, then its stage move (the Dialer sends call.logged itself).
  if (createdNow) emitContactsCreated([createdNow], { source: 'Dialer' });
  if (updated.status !== current.status) {
    emitActivityEvent({
      type: 'pipeline.stage_changed',
      contact: eventContact(updated),
      stage: { from: pipelineStageLabel(current.status), to: pipelineStageLabel(updated.status) },
    });
  }
  return updated;
}

// ------------------------------------------------------------------ Batch import with owner

/** A lead from a CSV or campaign import, before it becomes a ContactRecord. */
export interface ImportedLeadInput {
  id?: string;
  name: string;
  company?: string;
  title?: string;
  department?: string;
  email?: string;
  phone?: string;
  headcount?: string;
  website?: string;
  linkedinUrl?: string;
  industry?: string;
  location?: string;
  cadenceDay?: number;
  leadNotes?: string;
}

/**
 * Add imported leads to Contacts, owned by `assignedRep`, so they show in that rep's Pipeline
 * (New Lead stage) and Dialer. A lead already in Contacts (same id, or same email in the same
 * workspace) is reassigned to the rep instead of duplicated; its stage is kept.
 */
export function importLeadsIntoContacts(
  leads: ImportedLeadInput[],
  opts: { assignedRep: string; tenantId: string; actorName: string; source: string; folderId?: string; folderName?: string }
): { added: ContactRecord[]; reassigned: number } {
  if (typeof window === 'undefined' || leads.length === 0) return { added: [], reassigned: 0 };
  const rep = (opts.assignedRep || '').trim() || 'Unassigned';
  const tenantKey = (opts.tenantId || '').trim().toLowerCase();
  const now = new Date();
  const timestamp = footprintTimestamp(now);
  const contacts = [...getStoredContacts()];
  const added: ContactRecord[] = [];
  let reassigned = 0;

  leads.forEach((lead, idx) => {
    const email = (lead.email || '').trim();
    const existingIdx = contacts.findIndex(
      (c) =>
        (!!lead.id && c.id === lead.id) ||
        (!!email &&
          !!c.email &&
          c.email.trim().toLowerCase() === email.toLowerCase() &&
          (c.tenantId || '').trim().toLowerCase() === tenantKey)
    );
    const footprint: LeadFootprintItem = {
      id: `fp_import_${now.getTime()}_${idx}`,
      timestamp,
      isoDate: now.toISOString(),
      type: 'status',
      title: `Imported via ${opts.source}`,
      summary: `Imported via ${opts.source} by ${opts.actorName || 'System'} and assigned to ${rep}.`,
      repName: opts.actorName || 'System',
    };
    if (existingIdx !== -1) {
      const cur = contacts[existingIdx];
      if (!isSameRep(cur.assignedRep, rep)) reassigned++;
      contacts[existingIdx] = {
        ...cur,
        assignedRep: rep,
        footprint: [footprint, ...(cur.footprint || [])],
      };
      return;
    }
    const record: ContactRecord = {
      id: lead.id || `contact_import_${now.getTime()}_${idx}_${Math.random().toString(36).substring(2, 5)}`,
      name: lead.name.trim() || 'Prospect',
      company: lead.company || '',
      title: lead.title || '',
      department: lead.department || '',
      email,
      phone: lead.phone || '',
      headcount: lead.headcount || '',
      website: lead.website || '',
      linkedinUrl: lead.linkedinUrl || '',
      industry: lead.industry,
      location: lead.location,
      assignedRep: rep,
      tenantId: opts.tenantId,
      folderId: opts.folderId,
      folderName: opts.folderName,
      status: 'New Lead',
      // 0 = not in a cadence. Nothing here enrols a lead, so no default "Day 1".
      cadenceDay: lead.cadenceDay || 0,
      touchNumber: 0,
      leadNotes: lead.leadNotes || '',
      footprint: [footprint],
    };
    added.push(record);
  });

  saveStoredContacts([...added, ...contacts]);
  if (reassigned > 0) syncFolderRepCounts([...added, ...contacts]);
  emitContactsCreated(added, { source: opts.source });
  return { added, reassigned };
}

/** Sample deal value the demo workspace assumes for leads without one. */
const DEMO_LEAD_DEAL_VALUE_USD = 3500;

/** Deal value used when a lead has none set: the demo estimate, or 0 in real workspaces. */
export function getDefaultLeadDealValue(): number {
  return isDemoWorkspace() ? DEMO_LEAD_DEAL_VALUE_USD : 0;
}

export function getContactDealValue(contact: ContactRecord): number {
  if (typeof contact.dealValue === 'number' && !isNaN(contact.dealValue)) {
    return Math.max(0, contact.dealValue);
  }
  return getDefaultLeadDealValue();
}

/**
 * Manually update a lead's Deal Value (USD) and log the change in the lead's footprint.
 * Available to all administrative users (Super Admin, Admin / Client Admin, Manager, Supervisor) and assigned reps.
 */
export function updateContactDealValue(
  contactId: string,
  newDealValue: number,
  actorName: string = 'Admin'
): ContactRecord | null {
  if (!contactId || isNaN(newDealValue) || newDealValue < 0) return null;

  const contacts = getStoredContacts();
  const index = contacts.findIndex((c) => c.id === contactId);
  if (index === -1) return null;

  const cleanValue = Math.round(newDealValue);
  const prevValue = getContactDealValue(contacts[index]);
  if (prevValue === cleanValue && contacts[index].dealValue !== undefined) {
    return contacts[index];
  }

  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const timestampStr = `${formattedDate} • ${formattedTime}`;

  const valueFootprint: LeadFootprintItem = {
    id: `fp_val_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: timestampStr,
    isoDate: now.toISOString(),
    type: 'note',
    title: `Deal Value Updated → $${cleanValue.toLocaleString()}`,
    summary: `Deal value updated from $${prevValue.toLocaleString()} to $${cleanValue.toLocaleString()} by ${actorName}.`,
    repName: actorName,
  };

  const updatedContact: ContactRecord = {
    ...contacts[index],
    dealValue: cleanValue,
    footprint: [valueFootprint, ...(contacts[index].footprint || [])],
  };

  contacts[index] = updatedContact;
  saveStoredContacts(contacts);
  return updatedContact;
}

/**
 * Reassign a single lead to another SDR Rep / Agent.
 * Strictly gated to Super Admin, Admin (Client Admin), Manager, and Supervisor roles.
 */
export function reassignContactToRep(
  contactId: string,
  newRepName: string,
  actorName: string = 'Admin',
  actorRole?: string
): ContactRecord | null {
  if (!canUserReassignLeads(actorRole)) {
    console.warn(
      '[Security Policy] Lead reassignment requires Supervisor, Manager, Admin, or Super Admin clearance.'
    );
    return null;
  }
  const cleanRep = (newRepName || '').trim();
  if (!contactId || !cleanRep) return null;

  const contacts = getStoredContacts();
  const index = contacts.findIndex((c) => c.id === contactId);
  if (index === -1) return null;

  const prevRep = contacts[index].assignedRep || 'Unassigned';
  if (prevRep === cleanRep) return contacts[index];

  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const timestampStr = `${formattedDate} • ${formattedTime}`;

  const assignFootprint: LeadFootprintItem = {
    id: `fp_assign_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: timestampStr,
    isoDate: now.toISOString(),
    type: 'status',
    title: `Lead Reassigned → ${cleanRep}`,
    summary: `Reassigned from ${prevRep} to ${cleanRep} by ${actorName}.`,
    repName: actorName,
  };

  const updatedContact: ContactRecord = {
    ...contacts[index],
    assignedRep: cleanRep,
    footprint: [assignFootprint, ...(contacts[index].footprint || [])],
  };

  contacts[index] = updatedContact;
  saveStoredContacts(contacts);
  syncFolderRepCounts(contacts);
  return updatedContact;
}

/**
 * Bulk reassign multiple selected leads to a single target Rep OR split equally across multiple target Reps.
 * Strictly gated to Super Admin, Admin (Client Admin), Manager, and Supervisor roles.
 */
export function bulkReassignContactsToReps(
  contactIds: string[],
  targetReps: string[],
  actorName: string = 'Admin',
  actorRole?: string
): number {
  if (!canUserReassignLeads(actorRole)) {
    console.warn(
      '[Security Policy] Bulk lead reassignment requires Supervisor, Manager, Admin, or Super Admin clearance.'
    );
    return 0;
  }
  const cleanReps = targetReps.map((r) => r.trim()).filter(Boolean);
  if (!contactIds || contactIds.length === 0 || cleanReps.length === 0) return 0;

  const idSet = new Set(contactIds);
  const contacts = getStoredContacts();
  let updatedCount = 0;

  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const timestampStr = `${formattedDate} • ${formattedTime}`;

  const updatedContacts = contacts.map((contact) => {
    if (!idSet.has(contact.id)) return contact;
    const prevRep = contact.assignedRep || 'Unassigned';
    const nextRep = cleanReps[updatedCount % cleanReps.length];
    updatedCount++;

    if (prevRep === nextRep) return contact;

    const assignFootprint: LeadFootprintItem = {
      id: `fp_bassign_${Date.now()}_${updatedCount}`,
      timestamp: timestampStr,
      isoDate: now.toISOString(),
      type: 'status',
      title: `Lead Reassigned → ${nextRep}`,
      summary: `Reassigned from ${prevRep} to ${nextRep} by ${actorName}.`,
      repName: actorName,
    };

    return {
      ...contact,
      assignedRep: nextRep,
      footprint: [assignFootprint, ...(contact.footprint || [])],
    };
  });

  if (updatedCount > 0) {
    saveStoredContacts(updatedContacts);
    syncFolderRepCounts(updatedContacts);
  }
  return updatedCount;
}

/**
 * Recalculate distributedReps counts on all stored folders so folder cards always reflect live reassignments
 */
function syncFolderRepCounts(allContacts: ContactRecord[]): void {
  const folders = getStoredFolders();
  let changed = false;

  const updatedFolders = folders.map((folder) => {
    const folderLeads = allContacts.filter((c) => c.folderId === folder.id);
    if (folderLeads.length === 0) return folder;

    const counts: Record<string, number> = {};
    folderLeads.forEach((c) => {
      const r = c.assignedRep || 'Unassigned';
      counts[r] = (counts[r] || 0) + 1;
    });

    changed = true;
    return {
      ...folder,
      totalLeads: folderLeads.length,
      distributedReps: Object.entries(counts).map(([repName, leadCount]) => ({
        repName,
        leadCount,
      })),
    };
  });

  if (changed) {
    saveStoredFolders(updatedFolders);
  }
}

/**
 * Export contacts to a standard RFC 4180 CSV file (Strictly Locked to Super Admin & Admin)
 */
export function exportContactsToCsv(contacts: ContactRecord[], customFilenamePrefix?: string): boolean {
  if (typeof window === 'undefined' || !contacts || contacts.length === 0) return false;

  // Hard Anti-Leak Security Check: Block Reps & non-Admins at the function level
  if (!canUserExportCsv()) {
    console.warn('[Security Guardrail] Blocked unauthorized CSV export attempt by role:', getStoredSession().role);
    alert('Security Policy: Downloading or exporting CSV lead lists is strictly restricted to Account Administrators.');
    return false;
  }

  const headers = [
    'Lead ID',
    'Folder Name',
    'Contact Name',
    'Company',
    'Title',
    'Department',
    'Email',
    'Phone',
    'Headcount',
    'Industry',
    'Location',
    'Website',
    'LinkedIn URL',
    'Assigned Rep',
    'Deal Value (USD)',
    'Status',
    'Cadence Day',
    'Direct Lead Notes',
    'Total Touches',
    'Latest Touch Date',
    'Latest Footprint Summary'
  ];

  // Quoted, and formula-safe: lead data can't run as a spreadsheet formula (see lib/csv).
  const escapeCsv = csvCell;

  const rows = contacts.map(c => {
    const latestTouch = c.footprint && c.footprint.length > 0 ? c.footprint[0] : null;
    return [
      escapeCsv(c.id),
      escapeCsv(c.folderName || 'General Directory'),
      escapeCsv(c.name),
      escapeCsv(c.company),
      escapeCsv(c.title),
      escapeCsv(c.department),
      escapeCsv(c.email),
      escapeCsv(c.phone),
      escapeCsv(c.headcount),
      escapeCsv(c.industry || ''),
      escapeCsv(c.location || ''),
      escapeCsv(c.website),
      escapeCsv(c.linkedinUrl),
      escapeCsv(c.assignedRep),
      escapeCsv(`$${getContactDealValue(c).toLocaleString()}`),
      escapeCsv(c.status),
      escapeCsv(c.cadenceDay),
      escapeCsv(c.leadNotes),
      escapeCsv(c.footprint ? c.footprint.length : 0),
      escapeCsv(latestTouch ? latestTouch.timestamp : 'None'),
      escapeCsv(latestTouch ? `${latestTouch.title}: ${latestTouch.summary}` : 'None')
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const nowStr = new Date().toISOString().split('T')[0];
  const prefix = customFilenamePrefix
    ? customFilenamePrefix.toLowerCase().replace(/[^a-z0-9]+/g, '_')
    : 'appointmentlyy_contacts_export';
  link.setAttribute('href', url);
  link.setAttribute('download', `${prefix}_${nowStr}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

/**
 * Subscribe to real-time contacts & folder updates
 */
export function subscribeToContacts(callback: (contacts: ContactRecord[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (e: StorageEvent) => {
    if (
      e.key === CONTACTS_STORAGE_KEY ||
      e.key === FOLDERS_STORAGE_KEY ||
      e.key === PIPELINE_STAGES_STORAGE_KEY
    ) {
      callback(getStoredContacts());
    }
  };

  window.addEventListener('storage', handleStorage);

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(CONTACTS_BROADCAST);
    channel.onmessage = (event) => {
      if (
        event.data?.type === 'CONTACTS_UPDATED' ||
        event.data?.type === 'FOLDERS_UPDATED' ||
        event.data?.type === 'STAGES_UPDATED'
      ) {
        callback(event.data.contacts || getStoredContacts());
      }
    };
  }

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (channel) channel.close();
  };
}

// Sample data is for demo builds only: real workspaces start empty.
// Demo deployment: no bundled samples; the seeded, fictional contacts and lists come from /api/demo/contacts.
function initialDefaultFolders(): IcpFolder[] {
  return isDemoWorkspace() && !DEMO_UI ? DEMO_INITIAL_DEFAULT_FOLDERS : [];
}
function initialDefaultContacts(): ContactRecord[] {
  return isDemoWorkspace() && !DEMO_UI ? DEMO_INITIAL_DEFAULT_CONTACTS : [];
}

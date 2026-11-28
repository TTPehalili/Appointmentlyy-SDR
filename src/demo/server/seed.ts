/**
 * Demo deployment seed (DEMO_MODE=1, server-only). On first boot, when TENANCY_DATA_DIR holds no demo seed yet, one
 * demo workspace is created from the content files: the sample BPO and its team (workspace.json), Team chat
 * (team-chat.json), and contacts, pipeline, meetings and call outcomes generated from lead-finder.json so every screen
 * tells the same story. Seeding is idempotent (a marker file plus existence checks); "Reset demo data" wipes the
 * data directory and seeds again with a new seed id, which tells every browser to drop its local copy.
 *
 * Supabase is never used here (every store refuses it in demo mode).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DEMO_TENANT_CODE, isDemoMode } from '@/lib/demoDeployment';
import { CLIENT_ROLES, parseRole, type Role } from '@/lib/roles';
import { DEFAULT_MODULES } from '@/lib/server/tenancy';
import { getTenantStore, nowIso, type Member } from '@/lib/server/tenantStore';
import { clearSessionMemo } from '@/lib/server/sessionMemo';
import { chatChannelId } from '@/lib/server/chatStore';
import { getMeetingPlanStore, type MeetingPlanSeed } from '@/lib/server/meetingPlanStore';
import { demoLeadFinder, demoTeamChat, demoWorkspace, checkDemoContent } from '@/demo/content';
import type { LfCompany, LfContact, TeamMemberSeed, WorkspaceContent } from '@/demo/contentSchema';
import type { ContactRecord, IcpFolder } from '@/lib/leadStore';
import type { ActionPlan, OnePagerCopy, ResearchSummary } from '@/lib/meetingPlan';
import type { ChatChannel, ChatMessage } from '@/lib/chat';

export const SEED_MARKER = 'demo_seed.json';
export const CONTACTS_FILE = 'demo_contacts.json';
const SEED_VERSION = 1;

export interface DemoSeedInfo {
  seedId: string;
  version: number;
  at: string;
  tenantCode: string;
  managerEmail: string;
  repEmail: string;
}

export function demoDataDir(): string {
  const dir = (process.env.TENANCY_DATA_DIR || '').trim();
  if (!dir) throw new Error('[demo] TENANCY_DATA_DIR is required in demo mode (the Railway volume).');
  return dir;
}

export function readSeedInfo(): DemoSeedInfo | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(demoDataDir(), SEED_MARKER), 'utf8')) as DemoSeedInfo;
  } catch {
    return null;
  }
}

const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');

/** Team members with their sign-in emails (fictional, on the sample company's .example domain). */
export function demoTeam(ws: WorkspaceContent = demoWorkspace()): (TeamMemberSeed & { email: string; appRole: Role })[] {
  return ws.team.map((m) => {
    const parsed = parseRole(m.role);
    const appRole: Role = parsed && CLIENT_ROLES.includes(parsed) ? parsed : 'Rep';
    return { ...m, appRole, email: (m.email || `${slug(m.name)}@${ws.company.domain}`).toLowerCase() };
  });
}

/** The two people a visitor can be: the first Manager (default) and the first Rep. */
export function demoIdentities(ws: WorkspaceContent = demoWorkspace()) {
  const team = demoTeam(ws);
  const manager = team.find((m) => m.appRole === 'Manager') ?? team.find((m) => m.appRole === 'Supervisor' || m.appRole === 'Admin') ?? team[0];
  const rep = team.find((m) => m.appRole === 'Rep') ?? team.find((m) => m !== manager) ?? team[0];
  return { manager, rep, team };
}

// ------------------------------------------------------------------ generated, consistent data

const STATUSES = ['In Cadence', 'Meeting Booked', 'New Lead', 'Call Back Later', 'In Cadence', 'Left Voicemail', 'New Lead', 'Meeting Booked', 'In Cadence', 'Disqualified'];
const DISPOSITION_FOR: Record<string, string> = {
  'Meeting Booked': 'Meeting Booked',
  'Call Back Later': 'Call Back Later',
  'Left Voicemail': 'Left Voicemail',
  Disqualified: 'Not Interested',
  'In Cadence': 'No Answer',
};

function department(title: string): string {
  const t = title.toLowerCase();
  if (/sales|revenue|business development/.test(t)) return 'Sales';
  if (/operation|delivery|service|practice/.test(t)) return 'Operations';
  if (/finance|cfo/.test(t)) return 'Finance';
  return 'Executive Leadership';
}

const isoDaysAgo = (days: number, hour = 10) => {
  const d = new Date(Date.now() - days * 86_400_000);
  d.setUTCHours(hour, 15, 0, 0);
  return d.toISOString();
};
const stamp = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).replace(', ', ' ').replace(/, (\d)/, ' • $1');

/** Lead Finder people -> workspace contacts (statuses, reps, notes and history spread evenly). */
export function buildDemoContacts(ws: WorkspaceContent = demoWorkspace()): { contacts: ContactRecord[]; folders: IcpFolder[] } {
  const lf = demoLeadFinder();
  const companies = new Map(lf.companies.map((c) => [c.id, c]));
  const reps = demoTeam(ws).filter((m) => m.appRole === 'Rep');
  const repNames = reps.length ? reps.map((r) => r.name) : [demoIdentities(ws).rep.name];
  const folderOf = new Map<string, { id: string; name: string; summary: IcpFolder['filtersSummary'] }>();
  lf.searches.forEach((s, i) => {
    const f = { id: `demo_folder_${i + 1}`, name: s.prompt, summary: { industry: (s.filters.industries ?? []).join(', '), location: (s.filters.countries ?? []).join(', '), seniority: (s.filters.seniority ?? []).join(', ') } };
    for (const id of s.contactIds) if (!folderOf.has(id)) folderOf.set(id, f);
  });
  const general = { id: 'demo_folder_all', name: `${ws.company.name} target accounts`, summary: {} };

  const contacts = lf.contacts.flatMap((p: LfContact, i): ContactRecord[] => {
    const c: LfCompany | undefined = companies.get(p.companyId);
    if (!c) return [];
    const status = STATUSES[i % STATUSES.length];
    const rep = repNames[i % repNames.length];
    const folder = folderOf.get(p.id) ?? general;
    const worked = status !== 'New Lead';
    const day = 1 + (i % 9);
    const footprint: ContactRecord['footprint'] = [];
    if (worked) {
      const emailAt = isoDaysAgo(day + 2, 9);
      footprint.push({ id: `fp_${p.id}_1`, timestamp: stamp(emailAt), isoDate: emailAt, type: 'email', title: 'Email #1 Sent', summary: `Intro email to ${p.fullName.split(' ')[0]} about freeing up admin hours at ${c.name}.`, repName: rep });
      const callAt = isoDaysAgo(day, 14);
      footprint.push({ id: `fp_${p.id}_2`, timestamp: stamp(callAt), isoDate: callAt, type: 'call', title: 'Call Note #1', summary: status === 'Meeting Booked' ? `Connected. ${p.fullName.split(' ')[0]} agreed to a 15 minute call with our account executive.` : status === 'Call Back Later' ? 'Connected briefly; asked for a call back next week.' : status === 'Disqualified' ? 'Not a fit right now: no outsourcing plans this year.' : 'No answer. Left no message.', repName: rep, disposition: DISPOSITION_FOR[status] });
    }
    return [{
      id: `demo_${p.id}`,
      name: p.fullName,
      company: c.name,
      title: p.title,
      department: department(p.title),
      email: p.email,
      phone: p.directPhone,
      headcount: `${c.employees} employees`,
      website: `https://${c.domain}`,
      linkedinUrl: p.linkedinUrl,
      assignedRep: rep,
      tenantId: DEMO_TENANT_CODE,
      folderId: folder.id,
      folderName: folder.name,
      industry: c.industry,
      location: [c.city, c.country].filter(Boolean).join(', '),
      status,
      dealValue: Math.round((2400 + c.employees * 40) / 100) * 100,
      cadenceDay: worked ? day : 0,
      touchNumber: worked ? footprint.length : 0,
      leadNotes: worked ? `${c.about} ${status === 'Meeting Booked' ? 'Meeting booked; see Meetings for the plan.' : ''}`.trim() : '',
      footprint,
      ...(worked && DISPOSITION_FOR[status] ? { lastDisposition: DISPOSITION_FOR[status], lastDispositionAt: footprint[footprint.length - 1]?.isoDate, lastDispositionBy: rep } : {}),
    }];
  });

  const byFolder = new Map<string, ContactRecord[]>();
  for (const c of contacts) byFolder.set(c.folderId!, [...(byFolder.get(c.folderId!) ?? []), c]);
  const folders: IcpFolder[] = [...byFolder.entries()].map(([id, list]) => {
    const meta = [...folderOf.values(), general].find((f) => f.id === id) ?? general;
    const counts = new Map<string, number>();
    for (const c of list) counts.set(c.assignedRep, (counts.get(c.assignedRep) ?? 0) + 1);
    return {
      id,
      name: meta.name,
      tenantCode: DEMO_TENANT_CODE,
      tenantName: ws.company.name,
      createdBy: demoIdentities(ws).manager.name,
      createdAt: isoDaysAgo(12),
      filtersSummary: meta.summary,
      totalLeads: list.length,
      distributedReps: [...counts.entries()].map(([repName, leadCount]) => ({ repName, leadCount })),
    };
  });
  return { contacts, folders };
}

/** A Meeting Action Plan for a booked contact, built from the same company facts the Lead Finder shows. */
function meetingSeed(contact: ContactRecord, company: LfCompany, ws: WorkspaceContent, booker: string, bookerName: string, ae: { email: string; name: string }, index: number): MeetingPlanSeed {
  const first = contact.name.split(' ')[0];
  const services = ws.company.services.length ? ws.company.services : ['Appointment setting', 'Customer support', 'Back office admin'];
  const research: ResearchSummary = {
    overview: `${company.name} (${company.city}, ${company.country}). ${company.about} About ${company.employees} people.`,
    whatTheyDo: company.about,
    sizeAndSegment: `${company.industry}, about ${company.employees} staff, ${company.country}`,
    recentSignals: company.hiring ? ['Hiring for several roles this quarter'] : ['No recent hiring signals found'],
    likelyPriorities: ['Freeing senior people from admin and follow ups', 'Growing without adding local headcount'],
    painHypotheses: ['Quotes, scheduling and follow ups may be slipping at busy times', 'Hiring locally may be slow and costly for support roles'],
    sources: [],
    websiteRead: false,
    searched: false,
    limitations: 'Sample plan for the demo.',
  };
  const plan: ActionPlan = {
    callSummary: {
      recap: `${first} leads ${contact.title.toLowerCase()} work at ${company.name}. The team is busy and senior people spend part of each day on admin and follow ups. ${first} wants to see how an offshore team from ${ws.company.name} would take that work on and what the first month would look like.`,
      keyPoints: [`About ${company.employees} people in ${company.city}`, 'Follow ups and scheduling slip at busy times', `${first} decides with the owner on new partners`],
      prospectQuotes: ['My best people spend half the afternoon on follow ups.', 'Show me how the first month would work.'],
      agreedNextStep: `A 30 minute call with ${ae.name} to walk through a pilot for ${company.name}.`,
    },
    researchSummary: `${company.name} is a ${company.industry.toLowerCase()} business in ${company.city} with about ${company.employees} staff. ${company.hiring ? 'They are hiring, which suggests growth pressure on the team.' : 'No hiring signals, so the case is efficiency rather than growth.'} Sample plan for the demo.`,
    meetingGoal: `Agree the tasks and hours for a two week pilot and who signs off at ${company.name}.`,
    agenda: [
      { topic: 'Open: confirm goals for today', minutes: 3, whyItMatters: `${first} asked to see how the first month would work.`, questions: ['What would make this call worth it for you?'], mapsTo: 'Discovery only' },
      { topic: 'Where the hours go today', minutes: 10, whyItMatters: 'Quantify the admin load in their own numbers.', questions: ['Which tasks eat most of the afternoon?', 'How many hours a week is that across the team?'], mapsTo: services[0] },
      { topic: 'What a pilot would cover', minutes: 10, whyItMatters: 'A small, low-risk start is the easiest yes.', questions: ['Which two tasks would you hand over first?', 'What would success look like after two weeks?'], mapsTo: services[1] ?? services[0] },
      { topic: 'Agree next steps', minutes: 5, whyItMatters: 'Leave with a dated decision call.', questions: ['Who else needs to be in the next call?'], mapsTo: 'Pilot scoping' },
    ],
    discoveryQuestions: [
      { question: 'Walk me through a normal Monday for your team.', purpose: 'Situation: where the time goes.' },
      { question: 'What happens when follow ups slip?', purpose: 'Impact: the cost of the problem.' },
      { question: 'Have you tried outsourcing before? What happened?', purpose: 'History: objections to expect.' },
      { question: 'Who else weighs in on a decision like this?', purpose: 'Decision process.' },
    ],
    likelyObjections: [
      { objection: 'We tried offshore before and the quality was poor.', response: 'That is why every team starts with a two week pilot and weekly call reviews, so you see the quality first.' },
      { objection: 'What does it cost?', response: 'It depends on the hours and tasks, so I would rather price it on a real scope. Which tasks matter most?' },
    ],
    risks: ['Budget owner not yet in the conversation', 'Exact task list still unknown'],
    proposedNextSteps: [`${ws.company.name}: send a one page pilot outline within 2 business days`, `${company.name}: share the task list and current hours`, 'Both: decision call next week'],
  };
  const onePager: OnePagerCopy = {
    headline: `Giving ${company.name} its afternoons back`,
    subheadline: `A short recap of our call, ${first}.`,
    whatWeHeard: ['Senior people spend hours each week on admin and follow ups.', 'Follow ups slip at the busiest times.'],
    whyItMatters: ['Every hour back goes to customers and growth.', 'A pilot shows the quality before any commitment.'],
    nextSteps: [{ step: 'Agree the pilot tasks and hours' }, { step: 'Decision call', when: 'Next week' }],
    howWeHelp: services.slice(0, 3).map((s) => ({ title: s, detail: `A trained ${ws.company.name} team member handles ${s.toLowerCase()} on your process.` })),
    cta: "If anything here is off, reply and we'll adjust before we meet.",
  };
  return {
    seedKey: `demo-meeting-${contact.id}`,
    lead: { name: contact.name, email: contact.email, company: company.name, title: contact.title, phone: contact.phone, website: company.domain, industry: company.industry, location: contact.location, headcount: contact.headcount, contactId: contact.id, personLinkedinUrl: contact.linkedinUrl },
    call: { outcome: 'Meeting Booked', meetingAt: index === 0 ? 'Wednesday, 10:00 AM' : 'Thursday, 2:00 PM', notes: plan.callSummary.recap, transcript: `Rep: How is the team coping with follow ups?\nProspect: ${plan.callSummary.prospectQuotes[0]}\nRep: Would a short call next week be a bad idea?\nProspect: Not a bad idea.` },
    research,
    plan,
    onePager,
    status: index % 2 === 0 ? 'ready' : 'sent',
    daysAgo: 1 + index,
    bookedBy: booker,
    bookedByName: bookerName,
    assignedAe: ae.email,
    assignedAeName: ae.name,
  };
}

function writeJson(dir: string, name: string, data: unknown) {
  const file = path.join(dir, name);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, file);
}

/** Team chat history (team-chat.json) written straight into the chat file store, back-dated as in the file. */
function seedChat(dir: string, ws: WorkspaceContent) {
  const team = demoTeam(ws);
  const emailOf = (name: string) => team.find((m) => m.name.toLowerCase() === name.toLowerCase())?.email ?? `${slug(name)}@${ws.company.domain}`;
  const created = isoDaysAgo(30);
  const channels: ChatChannel[] = (['floor', 'managers'] as const).map((kind) => ({ id: chatChannelId(DEMO_TENANT_CODE, kind), tenantCode: DEMO_TENANT_CODE, kind, name: kind, memberEmails: [], pinnedMessageId: null, createdAt: created }));
  const messages: ChatMessage[] = [];
  for (const ch of demoTeamChat().channels) {
    const kind = /manager|lead/.test(ch.name) ? 'managers' : 'floor';
    for (const m of ch.messages) {
      const at = new Date(Date.now() - m.minutesAgo * 60_000).toISOString();
      const win = ch.name === 'wins';
      messages.push({
        id: crypto.randomUUID(),
        tenantCode: DEMO_TENANT_CODE,
        channelId: chatChannelId(DEMO_TENANT_CODE, kind),
        senderEmail: emailOf(m.author),
        senderName: m.author,
        senderRole: m.role,
        kind: 'text',
        body: win ? `🎉 ${m.text}` : m.text,
        meta: {},
        createdAt: at,
        updatedAt: at,
        deletedAt: null,
      });
    }
  }
  messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  writeJson(dir, 'chat.json', { channels, messages, reads: [] });
  // The chat store keeps its file in memory: drop it so the next request reads the new file.
  delete (globalThis as { __appyChatStore?: unknown }).__appyChatStore;
}

let seeding: Promise<DemoSeedInfo> | null = null;

/** Seed once (idempotent). `force` (Reset) re-seeds a wiped directory with a new seed id. */
export function ensureDemoSeed(opts: { force?: boolean } = {}): Promise<DemoSeedInfo> {
  if (!isDemoMode()) return Promise.reject(new Error('[demo] not in demo mode'));
  if (!opts.force) {
    const existing = readSeedInfo();
    if (existing && existing.version === SEED_VERSION) return Promise.resolve(existing);
  }
  seeding ??= runSeed().finally(() => {
    seeding = null;
  });
  return seeding;
}

async function runSeed(): Promise<DemoSeedInfo> {
  const dir = demoDataDir();
  fs.mkdirSync(dir, { recursive: true });
  const problems = checkDemoContent();
  if (problems.length) throw new Error(`[demo] content files are invalid:\n${problems.join('\n')}`);
  const ws = demoWorkspace();
  const { manager, rep, team } = demoIdentities(ws);
  const store = getTenantStore();
  const now = nowIso();

  if (!(await store.getTenant(DEMO_TENANT_CODE))) {
    await store.insertTenant({
      code: DEMO_TENANT_CODE,
      name: ws.company.name,
      plan: 'Demo',
      seatLimit: 0,
      status: 'active',
      modules: { ...DEFAULT_MODULES },
      branding: { displayName: ws.company.name, logoInitials: ws.company.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() },
      createdBy: 'demo-seed',
      createdAt: now,
    });
  }
  const existing = await store.listMembers({ tenantCode: DEMO_TENANT_CODE });
  for (const m of team) {
    if (existing.some((e) => e.email === m.email)) continue;
    const member: Member = { id: crypto.randomUUID(), tenantCode: DEMO_TENANT_CODE, email: m.email, name: m.name, role: m.appRole, status: 'active', invitedBy: 'demo-seed', invitedAt: now, joinedAt: now, lastLoginAt: null, inviteNonce: null };
    await store.insertMember(member);
  }

  seedChat(dir, ws);

  const { contacts, folders } = buildDemoContacts(ws);
  const seedId = crypto.randomUUID();
  writeJson(dir, CONTACTS_FILE, { seedId, contacts, folders });

  const lf = demoLeadFinder();
  const companies = new Map(lf.companies.map((c) => [c.id, c]));
  const byName = new Map(lf.companies.map((c) => [c.name, c]));
  const ae = team.find((m) => m.appRole === 'Account Executive') ?? manager;
  const booked = contacts.filter((c) => c.status === 'Meeting Booked').slice(0, 4);
  const seeds = booked.flatMap((c, i) => {
    const company = byName.get(c.company) ?? companies.get(c.id.replace(/^demo_/, ''));
    const booker = team.find((m) => m.name === c.assignedRep) ?? rep;
    return company ? [meetingSeed(c, company, ws, booker.email, booker.name, { email: ae.email, name: ae.name }, i)] : [];
  });
  await getMeetingPlanStore().ensureSeeds(DEMO_TENANT_CODE, seeds);

  const info: DemoSeedInfo = { seedId, version: SEED_VERSION, at: now, tenantCode: DEMO_TENANT_CODE, managerEmail: manager.email, repEmail: rep.email };
  writeJson(dir, SEED_MARKER, info);
  clearSessionMemo();
  console.info(`[demo] seeded workspace ${DEMO_TENANT_CODE} (${team.length} people, ${contacts.length} contacts, ${seeds.length} meetings).`);
  return info;
}

/** Reset demo data: wipe the demo data directory (only if it is one) and seed again. */
export async function resetDemoData(): Promise<DemoSeedInfo> {
  const dir = demoDataDir();
  if (!readSeedInfo()) throw new Error('[demo] refusing to wipe a directory that has no demo seed marker');
  for (const entry of fs.readdirSync(dir)) {
    if (entry === 'lost+found' || entry === 'net_jail.log' || entry === 'mail_log.jsonl') continue;
    fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
  }
  delete (globalThis as { __appyChatStore?: unknown }).__appyChatStore;
  clearSessionMemo();
  return ensureDemoSeed({ force: true });
}

/** The seeded contacts and folders (served to browsers by /api/demo/contacts). */
export function readDemoContacts(): { seedId: string; contacts: ContactRecord[]; folders: IcpFolder[] } | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(demoDataDir(), CONTACTS_FILE), 'utf8'));
  } catch {
    return null;
  }
}

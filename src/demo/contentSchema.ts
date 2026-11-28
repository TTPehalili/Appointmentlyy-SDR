/**
 * Demo content: the shapes from appy-dev/demo-content/CONTENT_CONTRACT.md, and strict-but-forgiving parsers for them.
 * Pure (no imports, no I/O): the loaders (content.ts) and the unit tests both use these, so a file that breaks the
 * contract fails the tests instead of a live demo. Every parser throws ContentError naming the file and the field.
 */

export type DemoAccent = 'USA' | 'UK' | 'Australia';
export const DEMO_ACCENTS: DemoAccent[] = ['USA', 'UK', 'Australia'];

export interface ScriptTurn {
  speaker: 'buyer' | 'rep';
  text: string;
  textByAccent?: Partial<Record<DemoAccent, string>>;
  /** Rep turns only: a Copilot hint shown while the rep speaks. */
  copilot?: string;
}

export interface CallScore {
  overall: number;
  acknowledge: number;
  respond: number;
  move: number;
  summary: string;
}

export interface CallScript {
  personaId: string;
  title: string;
  scenario: string;
  turns: ScriptTurn[];
  outcome: 'booked' | 'callback' | 'not_now';
  score: CallScore;
}

export interface CopilotRebuttal {
  objection: string;
  keywords: string[];
  rebuttal: string;
  framework: string;
}

export interface LfCompany {
  id: string;
  name: string;
  domain: string;
  industry: string;
  country: string;
  city: string;
  employees: number;
  hiring: boolean;
  funding: string;
  about: string;
}

export interface LfContact {
  id: string;
  companyId: string;
  fullName: string;
  title: string;
  seniority: string;
  email: string;
  emailVerified: boolean;
  directPhone: string;
  linkedinUrl: string;
}

export interface LfFilters {
  countries?: string[];
  industries?: string[];
  seniority?: string[];
  titles?: string[];
  employeesMin?: number;
  employeesMax?: number;
}

export interface LfSearch {
  prompt: string;
  filters: LfFilters;
  contactIds: string[];
}

export interface LeadFinderContent {
  companies: LfCompany[];
  contacts: LfContact[];
  searches: LfSearch[];
}

export type MatchValue = string | number | boolean;
export interface MatchedItem {
  id: string;
  match: Record<string, MatchValue>;
}

export interface ColdEmailItem extends MatchedItem {
  subject: string;
  body: string;
}

export interface TextItem extends MatchedItem {
  text: string;
}

export interface LinkedInContent {
  posts: TextItem[];
  connectionNotes: TextItem[];
  dms: TextItem[];
  commentReplies: TextItem[];
}

export type InboxIntent = 'interested' | 'objection' | 'not_now' | 'referral' | 'opt_out';
export const INBOX_INTENTS: InboxIntent[] = ['interested', 'objection', 'not_now', 'referral', 'opt_out'];

export interface InboxReplyItem extends MatchedItem {
  incoming: string;
  reply: string;
}

export interface ChatMessageSeed {
  author: string;
  role: string;
  text: string;
  minutesAgo: number;
}

export interface TeamChatContent {
  channels: { name: string; messages: ChatMessageSeed[] }[];
}

export interface TeamMemberSeed {
  name: string;
  role: string;
  initials: string;
  email?: string;
  title?: string;
}

export interface WorkspaceKpis {
  calls: number;
  conversations: number;
  meetingsBooked: number;
  /** 0..1 */
  showRate: number;
  pipelineValue: number;
}

export interface WorkspaceContent {
  company: { name: string; tagline: string; about: string; city: string; country: string; domain: string; services: string[] };
  team: TeamMemberSeed[];
  kpis: WorkspaceKpis;
}

export class ContentError extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function fail(file: string, where: string, what: string): never {
  throw new ContentError(`[demo content] ${file}: ${where} ${what}`);
}

function str(file: string, where: string, v: unknown, opts: { optional?: boolean; max?: number } = {}): string {
  if (v === undefined || v === null || v === '') {
    if (opts.optional) return '';
    fail(file, where, 'is required (text)');
  }
  if (typeof v !== 'string') fail(file, where, 'must be text');
  const t = v.trim();
  if (opts.max && t.length > opts.max) fail(file, where, `is longer than ${opts.max} characters`);
  return t;
}

function num(file: string, where: string, v: unknown, opts: { optional?: boolean; min?: number; max?: number } = {}): number {
  if (v === undefined || v === null || v === '') {
    if (opts.optional) return NaN;
    fail(file, where, 'is required (number)');
  }
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) fail(file, where, 'must be a number');
  if (opts.min !== undefined && n < opts.min) fail(file, where, `must be at least ${opts.min}`);
  if (opts.max !== undefined && n > opts.max) fail(file, where, `must be at most ${opts.max}`);
  return n;
}

function arr(file: string, where: string, v: unknown, opts: { optional?: boolean } = {}): unknown[] {
  if (v === undefined || v === null) {
    if (opts.optional) return [];
    fail(file, where, 'is required (list)');
  }
  if (!Array.isArray(v)) fail(file, where, 'must be a list');
  return v;
}

function strList(file: string, where: string, v: unknown, optional = true): string[] {
  return arr(file, where, v, { optional }).map((x, i) => str(file, `${where}[${i}]`, x));
}

/** Fictional-data rules from the contract that a machine can check. */
const REAL_DOMAIN = /\b[a-z0-9-]+\.(?:com|net|org|io|ai|co|com\.au|co\.uk|ph)\b/i;
function fictionalEmail(file: string, where: string, v: string) {
  if (v && !/@[a-z0-9.-]+\.example$/i.test(v)) fail(file, where, `must use a .example domain (got "${v}")`);
}
function fictionalDomain(file: string, where: string, v: string) {
  if (v && !/\.example$/i.test(v)) fail(file, where, `must use the .example TLD (got "${v}")`);
}

function matchObj(file: string, where: string, v: unknown): Record<string, MatchValue> {
  if (v === undefined || v === null) return {};
  if (!isObj(v)) fail(file, where, 'must be an object');
  const out: Record<string, MatchValue> = {};
  for (const [k, x] of Object.entries(v)) {
    if (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean') out[k] = x;
    else if (Array.isArray(x)) out[k] = x.filter((y) => typeof y === 'string').join('|');
  }
  return out;
}

// ------------------------------------------------------------------ call scripts

export function parseCallScript(raw: unknown, file: string): CallScript {
  if (!isObj(raw)) fail(file, 'the file', 'must be a JSON object');
  const personaId = str(file, 'personaId', raw.personaId);
  const turns = arr(file, 'turns', raw.turns).map((t, i): ScriptTurn => {
    if (!isObj(t)) fail(file, `turns[${i}]`, 'must be an object');
    const speaker = t.speaker;
    if (speaker !== 'buyer' && speaker !== 'rep') fail(file, `turns[${i}].speaker`, 'must be "buyer" or "rep"');
    const turn: ScriptTurn = { speaker, text: str(file, `turns[${i}].text`, t.text, { max: 1200 }) };
    if (t.textByAccent !== undefined) {
      if (!isObj(t.textByAccent)) fail(file, `turns[${i}].textByAccent`, 'must be an object');
      const by: Partial<Record<DemoAccent, string>> = {};
      for (const [k, v] of Object.entries(t.textByAccent)) {
        const accent = DEMO_ACCENTS.find((a) => a.toLowerCase() === k.toLowerCase()) ?? (/^(us|usa)$/i.test(k) ? 'USA' : /^(au|aus)$/i.test(k) ? 'Australia' : undefined);
        if (!accent) fail(file, `turns[${i}].textByAccent.${k}`, 'must be USA, UK or Australia');
        by[accent] = str(file, `turns[${i}].textByAccent.${k}`, v);
      }
      turn.textByAccent = by;
    }
    const copilot = str(file, `turns[${i}].copilot`, t.copilot, { optional: true, max: 600 });
    if (copilot) turn.copilot = copilot;
    return turn;
  });
  if (turns.length < 2) fail(file, 'turns', 'needs at least one buyer and one rep turn');
  if (turns[0].speaker !== 'buyer') fail(file, 'turns[0]', 'must be a buyer turn (the pick-up line)');
  for (let i = 1; i < turns.length; i++) {
    if (turns[i].speaker === turns[i - 1].speaker) fail(file, `turns[${i}]`, 'must alternate buyer and rep');
  }
  const outcome = raw.outcome === 'callback' || raw.outcome === 'not_now' ? raw.outcome : 'booked';
  if (raw.outcome !== undefined && raw.outcome !== outcome) fail(file, 'outcome', 'must be booked, callback or not_now');
  if (!isObj(raw.score)) fail(file, 'score', 'is required');
  const sc = raw.score;
  const score: CallScore = {
    overall: num(file, 'score.overall', sc.overall, { min: 0, max: 100 }),
    acknowledge: num(file, 'score.acknowledge', sc.acknowledge, { min: 0, max: 100 }),
    respond: num(file, 'score.respond', sc.respond, { min: 0, max: 100 }),
    move: num(file, 'score.move', sc.move, { min: 0, max: 100 }),
    summary: str(file, 'score.summary', sc.summary, { max: 800 }),
  };
  return {
    personaId,
    title: str(file, 'title', raw.title, { optional: true }) || personaId,
    scenario: str(file, 'scenario', raw.scenario, { optional: true }),
    turns,
    outcome,
    score,
  };
}

/** The buyer line for an accent (textByAccent wins, else text). Audio tags are kept: the player hides them. */
export function turnText(turn: ScriptTurn, accent: DemoAccent): string {
  return turn.textByAccent?.[accent] || turn.text;
}

/** "[sighs] Fine." -> "Fine." for captions and speechSynthesis. */
export function stripAudioTags(text: string): string {
  return text.replace(/\[[a-z ]{2,24}\]\s*/gi, '').replace(/\s{2,}/g, ' ').trim();
}

// ------------------------------------------------------------------ copilot

export function parseRebuttals(raw: unknown, file = 'copilot-rebuttals.json'): CopilotRebuttal[] {
  const list = arr(file, 'the file', raw).map((r, i): CopilotRebuttal => {
    if (!isObj(r)) fail(file, `[${i}]`, 'must be an object');
    const keywords = strList(file, `[${i}].keywords`, r.keywords, false).map((k) => k.toLowerCase());
    if (!keywords.length) fail(file, `[${i}].keywords`, 'needs at least one keyword');
    return {
      objection: str(file, `[${i}].objection`, r.objection),
      keywords,
      rebuttal: str(file, `[${i}].rebuttal`, r.rebuttal, { max: 1500 }),
      framework: str(file, `[${i}].framework`, r.framework, { optional: true }) || 'ARM',
    };
  });
  if (!list.length) fail(file, 'the file', 'needs at least one rebuttal');
  return list;
}

// ------------------------------------------------------------------ lead finder

export function parseLeadFinder(raw: unknown, file = 'lead-finder.json'): LeadFinderContent {
  if (!isObj(raw)) fail(file, 'the file', 'must be a JSON object');
  const companies = arr(file, 'companies', raw.companies).map((c, i): LfCompany => {
    if (!isObj(c)) fail(file, `companies[${i}]`, 'must be an object');
    const domain = str(file, `companies[${i}].domain`, c.domain);
    fictionalDomain(file, `companies[${i}].domain`, domain);
    return {
      id: str(file, `companies[${i}].id`, c.id),
      name: str(file, `companies[${i}].name`, c.name),
      domain,
      industry: str(file, `companies[${i}].industry`, c.industry),
      country: str(file, `companies[${i}].country`, c.country).toUpperCase(),
      city: str(file, `companies[${i}].city`, c.city, { optional: true }),
      employees: num(file, `companies[${i}].employees`, c.employees, { min: 1 }),
      hiring: Boolean(c.hiring),
      funding: str(file, `companies[${i}].funding`, c.funding, { optional: true }) || 'Bootstrapped',
      about: str(file, `companies[${i}].about`, c.about, { optional: true }),
    };
  });
  const companyIds = new Set(companies.map((c) => c.id));
  if (companyIds.size !== companies.length) fail(file, 'companies', 'have duplicate ids');
  const contacts = arr(file, 'contacts', raw.contacts).map((p, i): LfContact => {
    if (!isObj(p)) fail(file, `contacts[${i}]`, 'must be an object');
    const companyId = str(file, `contacts[${i}].companyId`, p.companyId);
    if (!companyIds.has(companyId)) fail(file, `contacts[${i}].companyId`, `"${companyId}" is not a company id`);
    const email = str(file, `contacts[${i}].email`, p.email, { optional: true });
    fictionalEmail(file, `contacts[${i}].email`, email);
    const linkedinUrl = str(file, `contacts[${i}].linkedinUrl`, p.linkedinUrl, { optional: true });
    // Never linkedin.com (a demo-<name> slug there could still be a real person): the reserved .example host only.
    if (linkedinUrl && !/^https:\/\/linkedin\.example\/in\/[a-z0-9-]+\/?$/i.test(linkedinUrl)) fail(file, `contacts[${i}].linkedinUrl`, 'must be https://linkedin.example/in/<slug> (never linkedin.com)');
    return {
      id: str(file, `contacts[${i}].id`, p.id),
      companyId,
      fullName: str(file, `contacts[${i}].fullName`, p.fullName),
      title: str(file, `contacts[${i}].title`, p.title),
      seniority: (str(file, `contacts[${i}].seniority`, p.seniority, { optional: true }) || 'manager').toLowerCase(),
      email,
      emailVerified: Boolean(p.emailVerified),
      directPhone: str(file, `contacts[${i}].directPhone`, p.directPhone, { optional: true }),
      linkedinUrl,
    };
  });
  const contactIds = new Set(contacts.map((c) => c.id));
  if (contactIds.size !== contacts.length) fail(file, 'contacts', 'have duplicate ids');
  const searches = arr(file, 'searches', raw.searches, { optional: true }).map((s, i): LfSearch => {
    if (!isObj(s)) fail(file, `searches[${i}]`, 'must be an object');
    const f = isObj(s.filters) ? s.filters : {};
    const ids = strList(file, `searches[${i}].contactIds`, s.contactIds);
    for (const id of ids) if (!contactIds.has(id)) fail(file, `searches[${i}].contactIds`, `"${id}" is not a contact id`);
    const min = num(file, `searches[${i}].filters.employeesMin`, f.employeesMin, { optional: true });
    const max = num(file, `searches[${i}].filters.employeesMax`, f.employeesMax, { optional: true });
    return {
      prompt: str(file, `searches[${i}].prompt`, s.prompt),
      filters: {
        countries: strList(file, `searches[${i}].filters.countries`, f.countries).map((c) => c.toUpperCase()),
        industries: strList(file, `searches[${i}].filters.industries`, f.industries),
        seniority: strList(file, `searches[${i}].filters.seniority`, f.seniority).map((x) => x.toLowerCase()),
        titles: strList(file, `searches[${i}].filters.titles`, f.titles),
        ...(Number.isFinite(min) ? { employeesMin: min } : {}),
        ...(Number.isFinite(max) ? { employeesMax: max } : {}),
      },
      contactIds: ids,
    };
  });
  return { companies, contacts, searches };
}

// ------------------------------------------------------------------ writers

export function parseColdEmails(raw: unknown, file = 'cold-email.json'): ColdEmailItem[] {
  const list = arr(file, 'the file', raw).map((e, i): ColdEmailItem => {
    if (!isObj(e)) fail(file, `[${i}]`, 'must be an object');
    return {
      id: str(file, `[${i}].id`, e.id, { optional: true }) || `email-${i + 1}`,
      match: matchObj(file, `[${i}].match`, e.match),
      subject: str(file, `[${i}].subject`, e.subject, { max: 200 }),
      body: str(file, `[${i}].body`, e.body, { max: 3000 }),
    };
  });
  if (!list.length) fail(file, 'the file', 'needs at least one email');
  return list;
}

function textItems(file: string, where: string, v: unknown): TextItem[] {
  return arr(file, where, v, { optional: true }).map((x, i): TextItem => {
    if (!isObj(x)) fail(file, `${where}[${i}]`, 'must be an object');
    return {
      id: str(file, `${where}[${i}].id`, x.id, { optional: true }) || `${where}-${i + 1}`,
      match: matchObj(file, `${where}[${i}].match`, x.match),
      text: str(file, `${where}[${i}].text`, x.text, { max: 3000 }),
    };
  });
}

export function parseLinkedIn(raw: unknown, file = 'linkedin.json'): LinkedInContent {
  if (!isObj(raw)) fail(file, 'the file', 'must be a JSON object');
  const out = {
    posts: textItems(file, 'posts', raw.posts),
    connectionNotes: textItems(file, 'connectionNotes', raw.connectionNotes),
    dms: textItems(file, 'dms', raw.dms),
    commentReplies: textItems(file, 'commentReplies', raw.commentReplies),
  };
  if (!out.posts.length) fail(file, 'posts', 'needs at least one post');
  return out;
}

export function parseInboxReplies(raw: unknown, file = 'inbox-replies.json'): InboxReplyItem[] {
  const list = arr(file, 'the file', raw).map((r, i): InboxReplyItem => {
    if (!isObj(r)) fail(file, `[${i}]`, 'must be an object');
    const match = matchObj(file, `[${i}].match`, r.match);
    const intent = String(match.intent ?? '').toLowerCase().replace(/[\s-]+/g, '_');
    if (!INBOX_INTENTS.includes(intent as InboxIntent)) fail(file, `[${i}].match.intent`, `must be one of ${INBOX_INTENTS.join(', ')}`);
    return {
      id: str(file, `[${i}].id`, r.id, { optional: true }) || `reply-${i + 1}`,
      match: { ...match, intent },
      incoming: str(file, `[${i}].incoming`, r.incoming, { max: 3000 }),
      reply: str(file, `[${i}].reply`, r.reply, { max: 3000 }),
    };
  });
  if (!list.length) fail(file, 'the file', 'needs at least one reply');
  return list;
}

// ------------------------------------------------------------------ team chat + workspace

export function parseTeamChat(raw: unknown, file = 'team-chat.json'): TeamChatContent {
  if (!isObj(raw)) fail(file, 'the file', 'must be a JSON object');
  return {
    channels: arr(file, 'channels', raw.channels).map((c, i) => {
      if (!isObj(c)) fail(file, `channels[${i}]`, 'must be an object');
      return {
        name: str(file, `channels[${i}].name`, c.name).toLowerCase(),
        messages: arr(file, `channels[${i}].messages`, c.messages).map((m, j): ChatMessageSeed => {
          if (!isObj(m)) fail(file, `channels[${i}].messages[${j}]`, 'must be an object');
          return {
            author: str(file, `channels[${i}].messages[${j}].author`, m.author),
            role: str(file, `channels[${i}].messages[${j}].role`, m.role, { optional: true }) || 'Rep',
            text: str(file, `channels[${i}].messages[${j}].text`, m.text, { max: 2000 }),
            minutesAgo: Math.max(0, num(file, `channels[${i}].messages[${j}].minutesAgo`, m.minutesAgo ?? 30)),
          };
        }),
      };
    }),
  };
}

const pick = (o: Obj, ...keys: string[]): unknown => {
  for (const k of keys) if (o[k] !== undefined) return o[k];
  return undefined;
};

/**
 * workspace.json: the contract names the content but not every key, so common spellings are accepted
 * (company / companyProfile, team / teamMembers / members, kpis / kpis30d / last30Days, showRate as 0.78 or 78).
 */
export function parseWorkspace(raw: unknown, file = 'workspace.json'): WorkspaceContent {
  if (!isObj(raw)) fail(file, 'the file', 'must be a JSON object');
  const c = pick(raw, 'company', 'companyProfile', 'profile', 'sampleCompany');
  if (!isObj(c)) fail(file, 'company', 'is required');
  const domain = str(file, 'company.domain', pick(c, 'domain', 'website'), { optional: true }).replace(/^https?:\/\//, '').replace(/\/$/, '');
  fictionalDomain(file, 'company.domain', domain);
  const team = arr(file, 'team', pick(raw, 'team', 'teamMembers', 'members')).map((m, i): TeamMemberSeed => {
    if (!isObj(m)) fail(file, `team[${i}]`, 'must be an object');
    const name = str(file, `team[${i}].name`, pick(m, 'name', 'fullName'));
    const initials = str(file, `team[${i}].initials`, pick(m, 'initials', 'avatarInitials', 'avatar'), { optional: true }) ||
      name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    const email = str(file, `team[${i}].email`, m.email, { optional: true });
    fictionalEmail(file, `team[${i}].email`, email);
    return { name, role: str(file, `team[${i}].role`, m.role, { optional: true }) || 'Rep', initials, ...(email ? { email } : {}), ...(typeof m.title === 'string' ? { title: m.title } : {}) };
  });
  if (team.length < 2) fail(file, 'team', 'needs at least two people');
  const k0 = pick(raw, 'kpis', 'kpis30d', 'last30Days', 'metrics');
  if (!isObj(k0)) fail(file, 'kpis', 'is required');
  // Totals may sit under kpis.totals (with per-person and weekly breakdowns beside them).
  const k = isObj(k0.totals) ? k0.totals : k0;
  const show = num(file, 'kpis.showRate', pick(k, 'showRate', 'show_rate', 'showRatePct'), { min: 0, max: 100 });
  const kpis: WorkspaceKpis = {
    calls: num(file, 'kpis.calls', pick(k, 'calls', 'dials'), { min: 0 }),
    conversations: num(file, 'kpis.conversations', pick(k, 'conversations', 'connects'), { min: 0 }),
    meetingsBooked: num(file, 'kpis.meetingsBooked', pick(k, 'meetingsBooked', 'meetings', 'meetings_booked'), { min: 0 }),
    showRate: show > 1 ? show / 100 : show,
    pipelineValue: num(file, 'kpis.pipelineValue', pick(k, 'pipelineValue', 'pipeline', 'pipeline_value'), { min: 0 }),
  };
  const about = str(file, 'company.about', pick(c, 'about', 'description', 'summary'), { optional: true });
  if (REAL_DOMAIN.test(about)) fail(file, 'company.about', 'mentions a real-looking domain; use .example');
  return {
    company: {
      name: str(file, 'company.name', c.name),
      tagline: str(file, 'company.tagline', pick(c, 'tagline', 'headline'), { optional: true }),
      about,
      city: str(file, 'company.city', c.city, { optional: true }),
      country: str(file, 'company.country', c.country, { optional: true }),
      domain: domain || 'northwind-bpo.example',
      services: strList(file, 'company.services', pick(c, 'services', 'offer', 'offers')),
    },
    team,
    kpis,
  };
}

/** {{firstName}} / {{company}} / {{industry}} placeholders; unknown ones are left for the rep to fill. */
export function fillPlaceholders(text: string, values: Record<string, string | undefined>): string {
  return text.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (all, key: string) => {
    const v = values[key] ?? values[key.toLowerCase()];
    return v && v.trim() ? v.trim() : all;
  });
}

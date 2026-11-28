/**
 * Typed loaders for the demo content in src/demo/content/*.json (shapes: contentSchema.ts / CONTENT_CONTRACT.md).
 * Server-side use only (route handlers, seeding): the browser gets content through /api/demo/* so it never ships
 * in the client bundle. Each file is parsed once, on first use, and a broken file throws a ContentError naming the
 * field (the unit tests run the same parsers over the same files).
 */
import coldEmailRaw from './content/cold-email.json';
import rebuttalsRaw from './content/copilot-rebuttals.json';
import dialerRaw from './content/dialer-ai-call.json';
import inboxRaw from './content/inbox-replies.json';
import leadFinderRaw from './content/lead-finder.json';
import linkedinRaw from './content/linkedin.json';
import teamChatRaw from './content/team-chat.json';
import workspaceRaw from './content/workspace.json';
import s01 from './content/sparring/bpo-directory-buyer.json';
import s02 from './content/sparring/rushed-vp.json';
import s03 from './content/sparring/iron-gatekeeper.json';
import s04 from './content/sparring/incumbent-loyalist.json';
import s05 from './content/sparring/frugal-cfo.json';
import s06 from './content/sparring/burned-director.json';
import s07 from './content/sparring/polite-ghoster.json';
import s08 from './content/sparring/overwhelmed-ops.json';
import s09 from './content/sparring/technical-gatekeeper.json';
import s10 from './content/sparring/indecisive-manager.json';
import s11 from './content/sparring/aggressive-skeptic.json';
import {
  parseCallScript,
  parseColdEmails,
  parseInboxReplies,
  parseLeadFinder,
  parseLinkedIn,
  parseRebuttals,
  parseTeamChat,
  parseWorkspace,
  type CallScript,
  type ColdEmailItem,
  type CopilotRebuttal,
  type InboxReplyItem,
  type LeadFinderContent,
  type LinkedInContent,
  type TeamChatContent,
  type WorkspaceContent,
} from './contentSchema';

/** The 11 practice personas (src/lib/personas.ts SPARRING_PERSONAS) that have a sparring script. */
const SPARRING_RAW: Record<string, unknown> = {
  'bpo-directory-buyer': s01,
  'rushed-vp': s02,
  'iron-gatekeeper': s03,
  'incumbent-loyalist': s04,
  'frugal-cfo': s05,
  'burned-director': s06,
  'polite-ghoster': s07,
  'overwhelmed-ops': s08,
  'technical-gatekeeper': s09,
  'indecisive-manager': s10,
  'aggressive-skeptic': s11,
};

export const DEMO_SPARRING_IDS = Object.keys(SPARRING_RAW);

function once<T>(fn: () => T): () => T {
  let v: T | undefined;
  let done = false;
  return () => {
    if (!done) {
      v = fn();
      done = true;
    }
    return v as T;
  };
}

const sparring = once(() => {
  const out: Record<string, CallScript> = {};
  for (const [id, raw] of Object.entries(SPARRING_RAW)) out[id] = parseCallScript(raw, `sparring/${id}.json`);
  return out;
});

/** The sparring script for a persona; an unknown persona gets the first script (never a crash mid-demo). */
export function demoSparringScript(personaId: string): CallScript {
  const all = sparring();
  return all[personaId] ?? all[DEMO_SPARRING_IDS[0]];
}

export const demoDialerScript = once((): CallScript => parseCallScript(dialerRaw, 'dialer-ai-call.json'));
export const demoRebuttals = once((): CopilotRebuttal[] => parseRebuttals(rebuttalsRaw));
export const demoLeadFinder = once((): LeadFinderContent => parseLeadFinder(leadFinderRaw));
export const demoColdEmails = once((): ColdEmailItem[] => parseColdEmails(coldEmailRaw));
export const demoLinkedIn = once((): LinkedInContent => parseLinkedIn(linkedinRaw));
export const demoInboxReplies = once((): InboxReplyItem[] => parseInboxReplies(inboxRaw));
export const demoTeamChat = once((): TeamChatContent => parseTeamChat(teamChatRaw));
export const demoWorkspace = once((): WorkspaceContent => parseWorkspace(workspaceRaw));

/** Parse every file now (start-up check): returns the problems instead of throwing. */
export function checkDemoContent(): string[] {
  const problems: string[] = [];
  for (const load of [sparring, demoDialerScript, demoRebuttals, demoLeadFinder, demoColdEmails, demoLinkedIn, demoInboxReplies, demoTeamChat, demoWorkspace]) {
    try {
      load();
    } catch (err) {
      problems.push(err instanceof Error ? err.message : String(err));
    }
  }
  return problems;
}

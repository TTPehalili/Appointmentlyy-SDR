/**
 * Demo Meeting Action Plans (server-only): a complete, consistent plan and one-pager for a booked lead, written from
 * the lead's own details and the sample company's services (workspace.json). Used by the seed and, in demo mode, by
 * the meeting-plan job instead of the research reader and the model.
 */
import { demoWorkspace } from '@/demo/content';
import type { ActionPlan, CallContext, LeadSnapshot, OnePagerCopy, ResearchSummary } from '@/lib/meetingPlan';

export interface DemoPlan {
  research: ResearchSummary;
  plan: ActionPlan;
  onePager: OnePagerCopy;
}

export function demoResearch(lead: LeadSnapshot, about?: string, hiring?: boolean): ResearchSummary {
  const where = lead.location ? ` (${lead.location})` : '';
  const what = about || `${lead.company} works in ${lead.industry?.toLowerCase() || 'its market'}.`;
  return {
    overview: `${lead.company}${where}. ${what}${lead.headcount ? ` About ${lead.headcount.replace(/ employees?$/i, '')} people.` : ''}`,
    whatTheyDo: what,
    sizeAndSegment: [lead.industry, lead.headcount, lead.location].filter(Boolean).join(', ') || 'Unknown',
    recentSignals: hiring === false ? ['No recent hiring signals found'] : ['Hiring for several roles this quarter'],
    likelyPriorities: ['Freeing senior people from admin and follow ups', 'Growing without adding local headcount'],
    painHypotheses: ['Quotes, scheduling and follow ups may be slipping at busy times', 'Hiring locally may be slow and costly for support roles'],
    sources: [],
    websiteRead: false,
    searched: false,
    limitations: 'Sample plan for the demo.',
  };
}

export function demoPlanFor(input: { lead: LeadSnapshot; call?: CallContext; aeName: string; tenantName?: string; about?: string; hiring?: boolean }): DemoPlan {
  const ws = demoWorkspace();
  const { lead, aeName } = input;
  const seller = input.tenantName || ws.company.name;
  const first = (lead.name || '').split(' ')[0] || 'they';
  const services = ws.company.services.length ? ws.company.services : ['Appointment setting', 'Customer support', 'Back office admin'];
  const role = (lead.title || 'operations').toLowerCase();
  const research = demoResearch(lead, input.about, input.hiring);
  const plan: ActionPlan = {
    callSummary: {
      recap: `${first} leads ${role} work at ${lead.company}. The team is busy and senior people spend part of each day on admin and follow ups. ${first} wants to see how an offshore team from ${seller} would take that work on and what the first month would look like.`,
      keyPoints: [lead.headcount ? `About ${lead.headcount.replace(/ employees?$/i, '')} people${lead.location ? ` in ${lead.location}` : ''}` : `Based in ${lead.location || 'their home market'}`, 'Follow ups and scheduling slip at busy times', `${first} decides with the owner on new partners`],
      prospectQuotes: ['My best people spend half the afternoon on follow ups.', 'Show me how the first month would work.'],
      agreedNextStep: `A 30 minute call with ${aeName} to walk through a pilot for ${lead.company}.`,
    },
    researchSummary: `${research.overview} ${input.hiring === false ? 'No hiring signals, so the case is efficiency rather than growth.' : 'They are hiring, which suggests growth pressure on the team.'} Sample plan for the demo.`,
    meetingGoal: `Agree the tasks and hours for a two week pilot and who signs off at ${lead.company}.`,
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
    proposedNextSteps: [`${seller}: send a one page pilot outline within 2 business days`, `${lead.company}: share the task list and current hours`, 'Both: decision call next week'],
  };
  const onePager: OnePagerCopy = {
    headline: `Giving ${lead.company} its afternoons back`,
    subheadline: `A short recap of our call, ${first}.`,
    whatWeHeard: ['Senior people spend hours each week on admin and follow ups.', 'Follow ups slip at the busiest times.'],
    whyItMatters: ['Every hour back goes to customers and growth.', 'A pilot shows the quality before any commitment.'],
    nextSteps: [{ step: 'Agree the pilot tasks and hours' }, { step: 'Decision call', when: 'Next week' }],
    howWeHelp: services.slice(0, 3).map((s) => ({ title: s, detail: `A trained ${seller} team member handles ${s.toLowerCase()} on your process.` })),
    cta: "If anything here is off, reply and we'll adjust before we meet.",
  };
  return { research, plan, onePager };
}

export interface NightmareQuestion {
  id: string;
  number: number;
  badge: string;
  primaryMethod: 'ARM + STAR' | 'STAR + ARM';
  title: string;
  interviewerLabel: string;
  audioUrl: string;
  spokenTranscript: string;
  whatTheyMeant: string;
  trapToAvoid: string;
  arm: {
    acknowledge: string;
    respond: string;
    move: string;
  };
  star: {
    situation: string;
    task: string;
    action: string;
    result: string;
  };
  fullSampleAnswer: string;
}

export const NIGHTMARE_INTERVIEW_QUESTIONS: NightmareQuestion[] = [
  {
    id: 'q1-rate-squeeze',
    number: 1,
    badge: 'Nightmare #1 · Rate Pushback',
    primaryMethod: 'ARM + STAR',
    title: 'The "Half Your Rate" Squeeze',
    interviewerLabel: 'Eric · US Founder & Hiring Manager',
    audioUrl: '/audio/nightmare-interview/q1-rate-squeeze.mp3',
    spokenTranscript:
      "Look, I'll be straight with you. We're interviewing five other virtual assistants this week who quoted half your rate, and they list the exact same tools on their resume. Honestly... why should I pay you double?",
    whatTheyMeant:
      'They are testing whether you are a commodity task-taker who needs constant babysitting—or a proactive operator who saves them 10+ hours/week and pays for yourself.',
    trapToAvoid:
      'Immediately discounting your rate, getting defensive, or saying generic fluff like "I am very hardworking and loyal."',
    arm: {
      acknowledge:
        'Totally fair question—if two people deliver the exact same output, paying double makes zero sense.',
      respond:
        'Where the cheaper option usually gets expensive is hidden rework and founder time spent micromanaging. I don’t just check boxes—I build SOPs, catch bottlenecks before they hit your inbox, and run workflows independently from week one.',
      move:
        'To make sure we’re aligned, what’s the #1 recurring task right now that’s costing you the most hours every week?',
    },
    star: {
      situation:
        'My previous US founder hired a $5/hr generalist before me, and spent 6+ hours a week fixing calendar overlaps and missed CRM follow-ups.',
      task:
        'I was brought in to take over full inbox triage, scheduling, and pipeline hygiene without adding founder check-ins.',
      action:
        'In my first 7 days, I documented a 3-tier inbox filter, automated CRM follow-up reminders, and started sending a 3-bullet EOD summary.',
      result:
        'The founder got 11 hours/week back within two weeks and recovered 4 stalled deals worth $18k in month one—so my retainer paid for itself 6x over.',
    },
    fullSampleAnswer:
      'Totally fair question—if two people deliver the same output, paying double makes no sense. Where lower-cost hires usually get expensive is rework and founder hours spent checking their work. For example, a US founder I supported previously had a cheaper VA, but still spent 6 hours a week fixing missed follow-ups. In my first week, I built an inbox triage SOP and automated their CRM reminders—giving them 11 hours back every week. What’s the #1 task right now that’s eating most of your time?',
  },
  {
    id: 'q2-timezone-crisis',
    number: 2,
    badge: 'Nightmare #2 · Async Scenario',
    primaryMethod: 'STAR + ARM',
    title: 'The 2 AM Timezone & Broken-Workflow Crisis',
    interviewerLabel: 'Eric · US Founder & Hiring Manager',
    audioUrl: '/audio/nightmare-interview/q2-timezone-crisis.mp3',
    spokenTranscript:
      "Here's a real scenario for you. You're working remotely while I'm asleep in another timezone, and at 2 AM my time, a client automation or calendar workflow breaks before a big morning meeting. Walk me through a real time you handled something urgent without waiting for your boss—what actually happened?",
    whatTheyMeant:
      'They have been burned before by a remote hire who hit a snag, stayed silent, and let a client-facing disaster happen overnight. They want proof of calm ownership and proactive communication.',
    trapToAvoid:
      'Saying "I would just wait until you wake up" or "Don’t worry, I stay awake 24/7" (sounds passive or unsustainable).',
    arm: {
      acknowledge:
        'That’s a real risk with remote teams—nothing is worse than waking up to a broken workflow and zero context.',
      respond:
        'My rule is simple: never bring a problem without either a fix or two clear options already queued up, plus a clean EOD/overnight status log.',
      move:
        'Do you already have a preferred escalation channel like Slack or WhatsApp for true red-flag issues, or should we set that rule on day one?',
    },
    star: {
      situation:
        'While supporting an Australian agency director overnight, their webinar registration Zapier workflow failed 4 hours before a 120-person live event.',
      task:
        'I needed to stop leads from dropping and ensure every registrant still got their Zoom link before morning—without waking the founder at 3 AM.',
      action:
        'I inspected the webhook log, spotted an expired API token, manually exported the 28 missed signups into the email tool so they got their links immediately, and recorded a 90-second Loom showing the exact token to reconnect.',
      result:
        'Zero registrants missed the webinar, the founder reconnected the token in 30 seconds at 7 AM, and we added a weekly backup check so it never happened again.',
    },
    fullSampleAnswer:
      'Totally understand why you ask—waking up to a silent failure is every founder’s nightmare. For example, while supporting an Australian client overnight, their Zapier webinar flow broke 4 hours before a 120-person event. Instead of waiting, I checked the logs, manually exported the 28 missed signups so everyone still got their Zoom link, and left a 90-second Loom showing the exact token to refresh at 7 AM. Zero leads were lost. Do you prefer Slack or email for overnight status summaries?',
  },
  {
    id: 'q3-missing-tool',
    number: 3,
    badge: 'Nightmare #3 · Experience Gap',
    primaryMethod: 'ARM + STAR',
    title: 'The "You Haven’t Used Our CRM/Industry" Curveball',
    interviewerLabel: 'Eric · US Founder & Hiring Manager',
    audioUrl: '/audio/nightmare-interview/q3-missing-tool.mp3',
    spokenTranscript:
      "Looking closely at your profile, you haven't actually used our exact CRM or worked in our exact industry before. Tell me about a time you had to learn a completely new system fast on a live client account—and honestly, why shouldn't I just hire someone who already knows it?",
    whatTheyMeant:
      'They are afraid of spending 3 weeks training you from scratch. They want evidence that you self-onboard rapidly using docs, sandboxes, and transferable systems thinking.',
    trapToAvoid:
      'Lying that you know the tool, apologizing repeatedly, or saying "I am a fast learner" with zero proof.',
    arm: {
      acknowledge:
        'You’re right—I haven’t used that exact platform by name yet, and I’d rather be 100% upfront than pretend I have.',
      respond:
        'Most CRMs and ops tools share the same underlying logic (pipelines, triggers, tags, reporting). I self-onboard using vendor docs and sandbox tests so you never spend weeks teaching me basics.',
      move:
        'If we move forward, could you share the tool name today so I can walk into our kickoff already familiar with its layout?',
    },
    star: {
      situation:
        'A UK SaaS client hired me when they were migrating from HubSpot to GoHighLevel—a platform I had never touched before.',
      task:
        'I had 5 days to learn the workflow builder and migrate 14 active lead-nurture sequences without pausing their outbound.',
      action:
        'I went through the official docs over the weekend, mapped their existing HubSpot fields to GHL custom fields in a spreadsheet, and tested every trigger on a dummy contact before going live.',
      result:
        'All 14 sequences went live a day ahead of schedule with zero broken links, and I even wrote their internal GHL onboarding SOP.',
    },
    fullSampleAnswer:
      'You’re right—I haven’t used that exact platform yet, and I’d rather be upfront than fake it. That said, CRMs share the same core logic. When a UK client migrated from HubSpot to GoHighLevel—which was brand new to me—I studied the docs over a weekend, mapped every field in a sheet, and tested all 14 sequences on dummy contacts. We launched a day early with zero errors. If you share the tool name now, I can prep before day one—what’s the main workflow you run inside it?',
  },
  {
    id: 'q4-dropped-ball',
    number: 4,
    badge: 'Nightmare #4 · Accountability Test',
    primaryMethod: 'STAR + ARM',
    title: 'The "Tell Me When You Dropped the Ball" Test',
    interviewerLabel: 'Eric · US Founder & Hiring Manager',
    audioUrl: '/audio/nightmare-interview/q4-dropped-ball.mp3',
    spokenTranscript:
      "Let's skip the rehearsed answers for a second. Tell me about a specific time you genuinely dropped the ball for a client—or a client got frustrated with your work. What went wrong, and what did you do next?",
    whatTheyMeant:
      'Everyone makes mistakes. They are testing your ego and maturity: do you hide errors and blame others, or own it immediately, fix it, and build a guardrail so it never repeats?',
    trapToAvoid:
      'Saying "Honestly, I’ve never made a major mistake" (instant red flag) or blaming the former client for giving bad instructions.',
    arm: {
      acknowledge:
        'Glad you asked—anyone who says they’ve never missed something isn’t being honest.',
      respond:
        'When I make a mistake, my rule is Own → Fix → Systemize: flag it before the client notices, bring the solution, and build a checklist so it can’t happen twice.',
      move:
        'How do you like your team to communicate when something slips—quick Slack heads-up with the fix attached?',
    },
    star: {
      situation:
        'Early in a retainer with a US real estate founder, I sent a weekly newsletter campaign with a broken calendar link to 1,400 subscribers.',
      task:
        'I needed to stop prospects from hitting a dead page and protect the founder’s credibility immediately.',
      action:
        'I caught it 10 minutes after send, immediately redirected the broken URL slug to the live booking page, messaged the founder owning the mistake 100% with the fix already done, and added a mandatory 3-point pre-send QA checklist.',
      result:
        'Zero leads were lost—we actually booked 6 calls from that email—and the founder told me that owning it fast built more trust than if nothing had gone wrong.',
    },
    fullSampleAnswer:
      'Glad you asked—early on with a US client, I accidentally sent a newsletter to 1,400 contacts with a broken booking link. I caught it 10 minutes later, set up an instant URL redirect so every click still landed on the live calendar, and messaged the founder right away owning the miss completely with the fix already live. Then I built a mandatory pre-send QA checklist so it never happened again. We still booked 6 calls from that send. How do you prefer your team to flag issues when they happen?',
  },
];

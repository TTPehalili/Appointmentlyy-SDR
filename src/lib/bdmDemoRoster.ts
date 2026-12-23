export interface BdmProfile {
  slug: string;
  fullName: string;
  firstName: string;
  calendarUrl: string;
  demoUrl: string;
}

export const BDM_ROSTER: BdmProfile[] = [
  {
    slug: 'splaza',
    fullName: 'Sheldon Plaza',
    firstName: 'Sheldon',
    calendarUrl: 'https://app.appointmentlyy.com/book/splaza',
    demoUrl: 'https://app.appointmentlyy.com/signals/demo/splaza',
  },
  {
    slug: 'lbriones',
    fullName: 'Lovely Briones',
    firstName: 'Lovely',
    calendarUrl: 'https://app.appointmentlyy.com/book/lbriones',
    demoUrl: 'https://app.appointmentlyy.com/signals/demo/lbriones',
  },
  {
    slug: 'mquitlong',
    fullName: 'Mark Quitlong',
    firstName: 'Mark',
    calendarUrl: 'https://app.appointmentlyy.com/book/mquitlong',
    demoUrl: 'https://app.appointmentlyy.com/signals/demo/mquitlong',
  },
  {
    slug: 'jcabahug',
    fullName: 'Jamieson Cabahug',
    firstName: 'Jamieson',
    calendarUrl: 'https://app.appointmentlyy.com/book/jcabahug',
    demoUrl: 'https://app.appointmentlyy.com/signals/demo/jcabahug',
  },
];

export function findBdmBySlug(slug: string): BdmProfile | null {
  const norm = slug.trim().toLowerCase();
  return BDM_ROSTER.find((b) => b.slug === norm) ?? null;
}

export interface TeaserAsset {
  id: string;
  number: string;
  title: string;
  voiceLabel: string;
  duration: string;
  filename: string;
  videoUrl: string;
  fbCaption: string;
  liCaption: string;
  firstCommentTemplate: string;
}

export const BDM_TEASER_VIDEOS: TeaserAsset[] = [
  {
    id: 'v1',
    number: '01',
    title: 'Stop Competing With 200+ Applicants',
    voiceLabel: 'Jessica (ElevenLabs v3)',
    duration: '29s',
    filename: '01_Stop_Competing_200_Applicants.mp4',
    videoUrl: '/teasers/01_Stop_Competing_200_Applicants.mp4',
    fbCaption: `Sending 30 applications a day just to be applicant #247? 😮‍💨

Here's the hard truth: by the time a remote role goes viral on a job board, the hiring manager already stopped reading resumes.

Top Virtual Assistants and freelancers don't fight in the comment section. They reach out directly to US, UK, and Australian companies the moment they start hiring.

Appointmentlyy Job Signals scans 441 LinkedIn industries to show you who's actively hiring right now — plus the decision-maker's direct email.

Skip the 200-applicant queue. Try 2 free leads today (no credit card needed) 👇

Comment "SIGNALS" or grab the link in the first comment!

#VirtualAssistant #WorkFromHome #FreelancerLife #RemoteJobs #OnlineJobsPH #DirectClients #WFHJobs`,
    liCaption: `Most remote job seekers aren't losing because of their skills.
They're losing because they're applicant #214.

When a remote role hits a public job board, you're competing in a crowded inbox against hundreds of identical resumes.

There's a smarter path: reach decision-makers directly while they're actively hiring.

Appointmentlyy Job Signals tracks live hiring activity across 441 LinkedIn industries in the USA, UK, and Australia — and surfaces the direct contact so you can pitch before the crowd arrives.

You can test it with 2 free trial leads right now (link in the first comment).

Are you still relying only on job boards, or pitching clients directly?

#RemoteWork #VirtualAssistant #Freelancing #WorkFromHome #JobSearchTips #DirectOutreach #RemoteCareers`,
    firstCommentTemplate: `🚀 Try 2 free US/UK/AU hiring leads here (no card required):
👉 https://app.appointmentlyy.com/signals

Want a quick 1-on-1 walkthrough? Book a slot with me here:
📅 {{CALENDAR_URL}}`,
  },
  {
    id: 'v2',
    number: '02',
    title: 'How to Find Hidden Remote Jobs in USA, UK & Australia',
    voiceLabel: 'Chris (ElevenLabs v3)',
    duration: '29.5s',
    filename: '02_Find_Hidden_USA_UK_AUS_Jobs.mp4',
    videoUrl: '/teasers/02_Find_Hidden_USA_UK_AUS_Jobs.mp4',
    fbCaption: `Ever wonder how other VAs land $1,500–$3,000/mo clients in the USA, UK, and Australia without living on Upwork or OnlineJobs? 👀

They don't wait for jobs to get posted on crowded portals. They track live hiring signals.

Inside Appointmentlyy Job Signals:
✅ Pick your niche from 441 LinkedIn industries (Real Estate, SaaS, Marketing, Legal, Medical & more)
✅ Spot foreign companies actively hiring right now
✅ Unlock direct founder & hiring-manager emails in seconds

Plans start at $39/mo (or $50/mo for Unlimited Pro), and your first 2 leads are completely FREE.

Drop "REMOTE" below or click the link in the first comment! 👇

#RemoteJobsUSA #RemoteJobsUK #RemoteJobsAustralia #VirtualAssistantPH #FreelanceTips #WFH #DirectClients`,
    liCaption: `The highest-paying remote clients in the USA, UK, and Australia rarely hire from the bottom of a 300-applicant job portal.

They hire the freelancer or Virtual Assistant who shows up directly in their inbox at the exact moment they need help.

Here's the 3-step workflow inside Appointmentlyy Job Signals:
1. Choose your niche from 441 LinkedIn industries
2. Filter active US, UK, and AU companies showing live hiring signals
3. Unlock the decision-maker's direct email and pitch immediately

Starter is $39/mo, Unlimited Pro is $50/mo, and you can test your first 2 leads free.

Link is in the first comment 👇

#VirtualAssistants #Freelancers #RemoteWork #GlobalTalent #WorkFromHomeJobs #ClientAcquisition #RemoteHiring`,
    firstCommentTemplate: `🔎 Test 2 free leads in your niche (USA, UK & Australia):
👉 https://app.appointmentlyy.com/signals

Want me to walk you through it live? Grab a quick time here:
📅 {{CALENDAR_URL}}`,
  },
  {
    id: 'v3',
    number: '03',
    title: 'Wake Up to Fresh US/UK/AU Hiring Leads in Your Gmail',
    voiceLabel: 'Lovely Santos (ElevenLabs v3)',
    duration: '30s',
    filename: '03_Gmail_Hiring_Alerts_Autopilot.mp4',
    videoUrl: '/teasers/03_Gmail_Hiring_Alerts_Autopilot.mp4',
    fbCaption: `Imagine waking up, checking your Gmail over coffee, and seeing fresh US, UK, and Australian companies hiring for your exact skills ☕📩

No more staying up until 2 AM refreshing job boards.

With Appointmentlyy Job Signals, you set up automated Gmail alerts once — pick your roles & industries, and fresh hiring leads land straight in your inbox.

🔥 Starter ($39): 100 credits + 2 automated Gmail alerts
🚀 Unlimited Pro ($50): Daily Gmail alerts + 8 alerts + Copy-for-AI + Complete AI Prompts PDF

Test it yourself with 2 FREE trial leads — link in the first comment! 👇

#WorkFromHome #VirtualAssistantLife #FreelancerPH #RemoteWorkTips #GmailAutomation #DirectClients #WFHLife`,
    liCaption: `Stop spending 3–4 hours every night manually hunting for remote job openings.

Put your lead hunting on autopilot.

With Appointmentlyy Job Signals, you set your target roles once (across 441 LinkedIn industries) and let automated Gmail alerts deliver fresh US, UK, and Australian hiring leads straight to your inbox.

• Starter ($39): 100 enrichment credits + automated alerts
• Unlimited Pro ($50): Daily Gmail alerts, up to 8 alerts, and the complete Cold Outreach & Cold Calling AI Prompts PDF

Wake up ready to pitch — not ready to scroll.

Claim your 2 free trial leads via the link in the first comment 👇

#RemoteWork #Productivity #VirtualAssistant #Freelancing #WorkFromHome #OutboundSales #RemoteJobs`,
    firstCommentTemplate: `📩 Set up your niche & claim 2 free trial leads right here:
👉 https://app.appointmentlyy.com/signals

Want a live demo? Book a quick chat with me here:
📅 {{CALENDAR_URL}}`,
  },
  {
    id: 'v4',
    number: '04',
    title: "Found a Foreign Client Hiring — Don't Know What to Say?",
    voiceLabel: 'Paolo Reyes (ElevenLabs v3)',
    duration: '29.5s',
    filename: '04_What_To_Say_AI_Prompts_PDF.mp4',
    videoUrl: '/teasers/04_What_To_Say_AI_Prompts_PDF.mp4',
    fbCaption: `Be honest — have you ever found a foreign client who's hiring, opened Gmail, and stared at a blank screen for 20 minutes? 😅

And let's be real: sending "Hi Sir/Ma'am, I am a hardworking VA looking for work" gets archived in 2 seconds.

That's why Appointmentlyy Job Signals doesn't just give you fresh US, UK, and Australian hiring leads — it also gives you our Cold Outreach & Cold Calling AI Prompts PDF (works with ChatGPT, Claude & Gemini).

1️⃣ Grab a fresh hiring lead
2️⃣ Click "Copy for AI" & paste into the prompt
3️⃣ Send a tailored pitch that founders actually reply to

Try 2 free leads today — grab the link in the first comment or comment "PROMPTS" below! 👇

#ColdEmail #VirtualAssistant #FreelancePitch #RemoteJobs #AIPrompts #WorkFromHome #ClientOutreach`,
    liCaption: `Finding a hiring company is only half the battle.
Knowing what to say without sounding like a generic template is what actually gets replies.

Most outreach from job seekers gets ignored because it's all about them instead of the company's urgent hiring need.

Appointmentlyy Job Signals pairs live US, UK, and Australian hiring signals with our Cold Outreach & Cold Calling AI Prompts PDF — built for ChatGPT, Claude, and Gemini.

Copy the lead context, drop it into the prompt, and send a crisp, peer-to-peer pitch in under 60 seconds.

Test 2 free leads today (link in the first comment) 👇

#ColdEmail #VirtualAssistants #Freelancers #AIPrompts #RemoteJobs #ClientAcquisition #WorkFromHome`,
    firstCommentTemplate: `✨ Try 2 free leads + preview our Cold Outreach AI Prompts PDF:
👉 https://app.appointmentlyy.com/signals

Want me to show you how it works live? Book a quick demo with me:
📅 {{CALENDAR_URL}}`,
  },
];

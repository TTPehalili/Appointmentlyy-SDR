import React from 'react';
import path from 'node:path';
import fs from 'node:fs';
import { Document, Page, Text, View, StyleSheet, renderToFile } from '@react-pdf/renderer';

const h = React.createElement;

const styles = StyleSheet.create({
  page: {
    paddingTop: 42,
    paddingBottom: 46,
    paddingHorizontal: 42,
    backgroundColor: '#FAF9F5',
    fontFamily: 'Helvetica',
    color: '#1C1917',
    fontSize: 10,
    lineHeight: 1.48,
  },
  coverPage: {
    padding: 48,
    backgroundColor: '#0C0A09',
    color: '#FAFAF9',
    fontFamily: 'Helvetica',
    justifyContent: 'space-between',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#D90036',
    color: '#FFFFFF',
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 12,
    letterSpacing: 0.6,
  },
  coverTitle: {
    fontSize: 30,
    fontFamily: 'Helvetica-Bold',
    lineHeight: 1.18,
    marginTop: 22,
    color: '#FAFAF9',
  },
  coverSub: {
    fontSize: 12.5,
    lineHeight: 1.55,
    color: '#A6A09B',
    marginTop: 14,
    maxWidth: 460,
  },
  coverBox: {
    marginTop: 28,
    backgroundColor: '#1C1917',
    borderWidth: 1,
    borderColor: '#292524',
    borderRadius: 10,
    padding: 18,
  },
  coverBoxTitle: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    color: '#FFFFFF',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  coverBullet: {
    fontSize: 10.5,
    color: '#D6D3D1',
    marginBottom: 5,
    lineHeight: 1.45,
  },
  coverFooter: {
    borderTopWidth: 1,
    borderTopColor: '#292524',
    paddingTop: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 9,
    color: '#79716B',
  },
  sectionEyebrow: {
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: '#D90036',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: 'Helvetica-Bold',
    color: '#1C1917',
    marginTop: 4,
    marginBottom: 10,
  },
  leadText: {
    fontSize: 10.5,
    color: '#57534D',
    marginBottom: 14,
    lineHeight: 1.5,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E5E4',
    borderRadius: 8,
    padding: 14,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 12,
    fontFamily: 'Helvetica-Bold',
    color: '#1C1917',
  },
  cardTag: {
    fontSize: 8,
    fontFamily: 'Helvetica-Bold',
    color: '#57534D',
    backgroundColor: '#F5F5F4',
    paddingVertical: 2.5,
    paddingHorizontal: 7,
    borderRadius: 8,
  },
  principle: {
    fontSize: 9.5,
    color: '#0E744A',
    fontFamily: 'Helvetica-Bold',
    marginBottom: 6,
  },
  bodyText: {
    fontSize: 9.5,
    color: '#44403B',
    marginBottom: 7,
  },
  promptBox: {
    backgroundColor: '#1C1917',
    borderRadius: 6,
    padding: 10,
    marginTop: 4,
    marginBottom: 7,
  },
  promptLabel: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#FF0943',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  promptText: {
    fontSize: 8.8,
    color: '#FAFAF9',
    fontFamily: 'Courier',
    lineHeight: 1.42,
  },
  exampleBox: {
    backgroundColor: '#FAF9F5',
    borderLeftWidth: 3,
    borderLeftColor: '#D90036',
    paddingVertical: 7,
    paddingHorizontal: 10,
    marginTop: 2,
  },
  exampleLabel: {
    fontSize: 7.5,
    fontFamily: 'Helvetica-Bold',
    color: '#79716B',
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  exampleText: {
    fontSize: 9,
    color: '#1C1917',
    lineHeight: 1.45,
  },
  ctaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E7E5E4',
    paddingVertical: 7,
  },
  ctaAngle: {
    width: '28%',
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: '#D90036',
    paddingRight: 8,
  },
  ctaCopy: {
    width: '72%',
    fontSize: 9.2,
    color: '#1C1917',
  },
  footer: {
    position: 'absolute',
    bottom: 18,
    left: 42,
    right: 42,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 8,
    color: '#79716B',
    borderTopWidth: 1,
    borderTopColor: '#E7E5E4',
    paddingTop: 6,
  },
});

const EMAIL_FRAMEWORKS = [
  {
    name: '1. Josh Braun 4T ("Poke The Bear")',
    tag: 'Under 60 words · Email',
    principle: 'Anti-Sales Principle: 80% about their hiring tension, <20% about you. Never pitch like a vendor—diagnose like a peer.',
    desc: 'Trigger -> Tension -> Truth -> Teaser. Uses the exact job posting signal to surface the hidden cost of a slow, expensive full-time hire.',
    prompt: `Act as a senior freelance specialist writing a peer-to-peer cold email using Josh Braun's 4T Poke-The-Bear framework.
1. TRIGGER: Reference that {{Company}} is hiring for {{Job Title}} (and mention {{Matched Keywords}} if present) without sounding robotic.
2. TENSION: Name the hidden cost (e.g., 60+ days interviewing or $65k+ full-time overhead while work piles up).
3. TRUTH: 1 short sentence on how I handle that exact workload as a fractional specialist/VA with zero ramp time.
4. TEASER: End with a low-pressure, permission-based question.
Rules: Strictly under 60 words. Lowercase subject line under 4 words. No "hope this finds you well", no calendar links.
My offer: [PASTE YOUR 1-SENTENCE SKILL/OFFER]
Lead data: [PASTE CSV ROW OR COPY-FOR-AI BLOCK]`,
    example: `Subject: quick question on {{Job Title}}\n\nHi {{First Name}},\n\nSaw {{Company}} is hiring for a {{Job Title}} who knows {{Matched Keywords}}. Most founders I speak with tell me it takes 6-8 weeks to filter applicants while the daily backlog keeps growing.\n\nI step in as a dedicated specialist so those tasks get handled this week at a fraction of a full-time salary.\n\nOpen to a 2-minute overview, or totally off base?`,
  },
  {
    name: '2. Will Allred 50-Word Frictionless (Lavender)',
    tag: 'Under 50 words · Mobile-First',
    principle: 'Anti-Sales Principle: Every extra word drops reply rates. Keep it 3 short sentences readable in 8 seconds on a phone.',
    desc: 'Built for busy founders and VPs reading Gmail on mobile. Zero fluff, 5th-grade reading level, instant clarity.',
    prompt: `Write a 3-sentence cold email strictly UNDER 50 WORDS (Will Allred / Lavender style).
- Sentence 1: Specific observation from their hiring signal ({{Company}} hiring {{Job Title}} / {{Job Excerpt}}).
- Sentence 2: The immediate bottleneck that creates and how I solve it directly.
- Sentence 3: Frictionless yes/no or bad-timing question.
Rules: Subject line 2-3 words lowercase. Total body strictly under 50 words.
My offer: [PASTE YOUR 1-SENTENCE SKILL/OFFER]
Lead data: [PASTE CSV ROW OR COPY-FOR-AI BLOCK]`,
    example: `Subject: {{Job Title}} role\n\nHi {{First Name}},\n\nNoticed {{Company}} just opened a {{Job Title}} role mentioning {{Matched Keywords}}.\n\nInstead of spending weeks screening 100+ resumes, I help {{LinkedIn Industry}} teams cover that exact scope immediately on a flexible retainer.\n\nWorth a quick look, or bad timing?`,
  },
  {
    name: '3. Chris Voss "No-Oriented" Email',
    tag: 'Under 55 words · Disarming',
    principle: 'Anti-Sales Principle: Asking for a "Yes" feels like a trap. When a prospect can safely say "No", defenses drop and replies jump.',
    desc: 'Disarms buyer skepticism upfront and closes with a negative-constraint question ("Would it be a terrible idea...", "Are you opposed to...").',
    prompt: `Write an ultra-short cold email (max 55 words) using Chris Voss's "No-Oriented" psychology.
- Open by disarming sales pressure ("Probably caught you at a bad time..." or "You may already have this covered...").
- Reference 1 concrete detail from their {{Job Title}} / {{Job Excerpt}} at {{Company}}.
- Close with a No-oriented question ("Are you completely opposed to...", "Would it be a terrible idea to...", or "Have you already filled...").
My offer: [PASTE YOUR 1-SENTENCE SKILL/OFFER]
Lead data: [PASTE CSV ROW OR COPY-FOR-AI BLOCK]`,
    example: `Subject: bad timing?\n\nHi {{First Name}} — probably caught you mid-week as you review candidates for the {{Job Title}} role at {{Company}}.\n\nWould it be a terrible idea to share how I already handle {{Matched Keywords}} for {{LinkedIn Industry}} founders, in case you want immediate coverage without full-time overhead?`,
  },
  {
    name: '4. Operator-to-Operator Problem Ledger & Before-After-Bridge',
    tag: 'Under 70 words · Executive Peer',
    principle: 'Anti-Sales Principle: Never sound like a desperate applicant begging for a job. Speak operator-to-operator about time and ROI.',
    desc: 'Contrasts the "Before" (screening unqualified applicants while work stalls) with the "After" (immediate execution) and positions you as the Bridge.',
    prompt: `Write a peer-to-peer cold email (max 70 words) using Before-After-Bridge in a calm operator tone (no begging, no buzzwords).
- BEFORE: Reference {{Company}} hiring {{Job Title}} and the pain of slow ramp-up or missed deadlines in {{LinkedIn Industry}}.
- AFTER: Paint the clear outcome (tasks running smoothly within 72 hours, zero recruiter fees).
- BRIDGE: Position my fractional/VA service as the bridge.
- CTA: Soft diagnostic question.
My offer: [PASTE YOUR 1-SENTENCE SKILL/OFFER]
Lead data: [PASTE CSV ROW OR COPY-FOR-AI BLOCK]`,
    example: `Subject: {{Company}} + {{Job Title}}\n\nHi {{First Name}},\n\nMost {{LinkedIn Industry}} teams hiring for {{Job Title}} end up spending a month interviewing before a single task gets cleared.\n\nThe founders I support hand off {{Matched Keywords}} on day one and save 60% compared to a domestic full-time hire.\n\nOpen to a 90-second Loom showing how I'd tackle your first week, or not a priority right now?`,
  },
];

const ANTI_SALES_CTAS = [
  { angle: 'Permission-Based', copy: 'Open to a 2-minute video showing how I’d handle week one, or totally off base?' },
  { angle: 'No-Oriented (Voss)', copy: 'Would it be a terrible idea to compare notes before you lock in a full-time hire?' },
  { angle: 'No-Oriented (Opposed)', copy: 'Are you completely opposed to testing fractional support while you interview?' },
  { angle: 'Disarming Out', copy: 'If you’ve already got a shortlist you love, feel free to ignore—otherwise open to a quick chat?' },
  { angle: 'Bad Timing Check', copy: 'Is getting {{Matched Keywords}} off your plate urgent this month, or caught you at bad timing?' },
  { angle: 'Breakup / Close File', copy: 'Should I assume the {{Job Title}} role is filled and close your file, or still reviewing options?' },
];

const LINKEDIN_FRAMEWORKS = [
  {
    name: '1. Justin Welsh 1-to-1 Connection Note',
    tag: 'Under 220 chars · Zero Pitch',
    principle: 'Anti-Sales Principle: Pitching in a connection invite triggers instant declines. Only seek a warm peer connection.',
    desc: 'Acknowledges their company and hiring signal cleanly with zero sales pitch.',
    prompt: `Write a LinkedIn connection request strictly UNDER 220 CHARACTERS (Justin Welsh style).
- Mention {{First Name}}, {{Company}}, and their {{LinkedIn Industry}} growth or {{Job Title}} search.
- ZERO pitch, ZERO links, ZERO calendar asks. Just a genuine peer connection note.
Lead data: [PASTE COPY-FOR-AI BLOCK]`,
    example: `Hi {{First Name}} — saw {{Company}} is growing and hiring for a {{Job Title}}. Always enjoy connecting with {{LinkedIn Industry}} leaders building lean ops. Would love to follow your work here!`,
  },
  {
    name: '2. Friction Teardown DM (90-Second Loom)',
    tag: 'Under 60 words · High Value',
    principle: 'Anti-Sales Principle: Give proof before asking for a call. Let them request the 90-second video.',
    desc: 'Highlights one specific workflow from their job description excerpt and offers a custom 90-second Loom walkthrough.',
    prompt: `Write a 2-paragraph LinkedIn DM strictly under 60 words.
- Paragraph 1: Reference 1 specific requirement from {{Job Excerpt}} / {{Matched Keywords}} at {{Company}}.
- Paragraph 2: Offer to record a custom 90-second Loom showing how I'd set it up or handle it in week one.
- CTA: "Mind if I drop the 90-sec Loom here, or too busy right now?"
My offer: [PASTE YOUR 1-SENTENCE SKILL/OFFER]
Lead data: [PASTE COPY-FOR-AI BLOCK]`,
    example: `Hi {{First Name}} — noticed your {{Job Title}} post at {{Company}} specifically called out {{Matched Keywords}}.\n\nI can record a quick 90-second Loom showing the exact workflow I use for {{LinkedIn Industry}} teams so you can steal it either way. Mind if I drop the link here, or too busy right now?`,
  },
  {
    name: '3. Zero-Pitch Curiosity Question',
    tag: 'Under 40 words · Conversation Starter',
    principle: 'Anti-Sales Principle: Message #1 has one job—start a real human reply, not book a 30-minute discovery call.',
    desc: 'Two candid sentences asking a diagnostic question about their hiring urgency.',
    prompt: `Write a 2-sentence LinkedIn DM strictly under 40 words.
Ask a candid, low-pressure question about whether they're strictly hiring full-time for {{Job Title}} or open to fractional/remote support. Zero pitch, no links.
Lead data: [PASTE COPY-FOR-AI BLOCK]`,
    example: `Hey {{First Name}}, quick question — for the {{Job Title}} role at {{Company}}, are you strictly looking for a full-time W-2 hire, or open to a fractional specialist who already knows {{Matched Keywords}}?`,
  },
];

const FOLLOWUP_SEQUENCE = [
  {
    step: 'Day 3 — The Voss Bump (Same Thread)',
    body: `Subject: re: [original subject]\n\nHi {{First Name}},\n\nOne quick thought on my last note — if you're already buried in resumes for {{Job Title}}, I can cover the {{Matched Keywords}} workload starting Monday with zero onboarding lag.\n\nWould it be a bad idea to send a 2-minute sample of my work?`,
  },
  {
    step: 'Day 7 — Value / Mini Case Study',
    body: `Hi {{First Name}},\n\nRecently helped a {{LinkedIn Industry}} team clear their {{Matched Keywords}} backlog in 10 days for 60% less than a full-time hire.\n\nHappy to share the exact 3-step checklist I used—want me to send it over, or already sorted?`,
  },
  {
    step: 'Day 14 — Breakup ("Closing the Loop")',
    body: `Subject: closing the loop\n\nHi {{First Name}},\n\nI reached out a couple of times without hearing back, so I'll assume you've already filled the {{Job Title}} role at {{Company}}.\n\nNo hard feelings at all—if you ever need fast fractional support on {{Matched Keywords}}, I'm an easy reply away.\n\nHave you completely wrapped up hiring for this role?`,
  },
];

const COLD_CALL_FRAMEWORKS = [
  {
    name: '1. Josh Braun 20-Second Poke-The-Bear Opener',
    tag: '<20 Seconds · Spoken',
    principle: 'Anti-Sales Principle: Speak <15 seconds, surface their hiring tension, and immediately hand them the mic with a diagnostic question.',
    desc: 'Calm, peer-to-peer opener that acknowledges catching them out of the blue and earns 20 seconds of real attention.',
    prompt: `Write a spoken 20-second cold call opener (45-55 words) using Josh Braun's Poke-The-Bear framework for a Freelancer/VA calling a hiring decision-maker.
1. Permission: "Hey {{First Name}}, know I caught you out of the blue. Got 20 seconds for me to tell you why I called, and you tell me if it makes sense?"
2. Hiring Signal Tension: Reference {{Company}} hiring {{Job Title}} (and {{Matched Keywords}}). Highlight the delay of interviewing 50+ candidates while daily work piles up.
3. Diagnostic Question: Ask if they're already buried in applicants or open to fast fractional coverage.
My offer: [PASTE YOUR 1-SENTENCE SKILL/OFFER]
Lead data: [PASTE COPY-FOR-AI BLOCK]`,
    example: `Hey {{First Name}}, know I caught you out of the blue. Got 20 seconds for me to tell you why I called, and you can tell me if it makes sense?\n\nI saw {{Company}} is hiring a {{Job Title}} who knows {{Matched Keywords}}. Most founders tell me screening resumes takes weeks while the backlog keeps growing. Are you already happy with your shortlist, or open to someone stepping in this week?`,
  },
  {
    name: '2. 30MPC Interruption Opener (Farrokh & Cegelski)',
    tag: '<18 Seconds · Pattern Interrupt',
    principle: 'Anti-Sales Principle: Call out the elephant in the room—offering them the choice to hang up eliminates resistance immediately.',
    desc: 'Directly acknowledges being an interruption and pivots straight into a crisp hiring-problem hypothesis.',
    prompt: `Write a 30MPC-style cold call opener (max 50 words) for a Freelancer/VA.
1. "Hey {{First Name}}, [My Name] here. I know I'm an interruption—do you want to hang up right now or give me 25 seconds to tell you why your {{Job Title}} post at {{Company}} caught my eye?"
2. Problem hypothesis tied to {{Matched Keywords}} and {{LinkedIn Industry}}.
3. Disarming question.
Lead data: [PASTE COPY-FOR-AI BLOCK]`,
    example: `Hey {{First Name}}, [My Name] here. I know I'm an interruption—do you want to hang up right now, or give me 25 seconds to tell you why your {{Job Title}} post at {{Company}} caught my eye?\n\nUsually when {{LinkedIn Industry}} teams hire for {{Matched Keywords}}, they spend a month training before anything gets done. Are you strictly looking full-time, or open to fast remote support?`,
  },
  {
    name: '3. Chris Voss Tactical Empathy Opener',
    tag: '<20 Seconds · No-Oriented',
    principle: 'Anti-Sales Principle: Label their busy state upfront and ask a "No"-oriented question so they feel completely in control.',
    desc: 'De-escalates executive defenses in the first 5 seconds using tactical empathy.',
    prompt: `Write a Chris Voss cold call opener (max 55 words) for a Freelancer/VA calling {{First Name}} at {{Company}} about their {{Job Title}} posting.
1. Label their busy state.
2. Ask "Would it be ridiculous if I took 20 seconds to explain why I called, and if it's irrelevant you tell me to get lost?"
3. End with a No-oriented question about their hiring urgency.
Lead data: [PASTE COPY-FOR-AI BLOCK]`,
    example: `{{First Name}}, I'm sure you're in the middle of ten things running {{Company}}.\n\nWould it be ridiculous if I took 20 seconds to explain why I called about your {{Job Title}} post, and if it's irrelevant you tell me to get lost?\n\nHave you already locked in someone for {{Matched Keywords}}, or are you still looking?`,
  },
  {
    name: '4. Benjamin Dennehy Brutal Honesty Opener',
    tag: '<18 Seconds · Radical Transparency',
    principle: 'Anti-Sales Principle: Fake rapport triggers hang-ups. Raw honesty earns a smile and 20 seconds of real listening.',
    desc: 'Self-deprecating pattern interrupt that disarms busy founders instantly.',
    prompt: `Write a Benjamin Dennehy brutal-honesty cold call opener (max 50 words) for a Freelancer/VA calling about the {{Job Title}} role at {{Company}}.
Include: "Look, this is 100% a cold call—you don't know me from Adam. Feel free to hang up in 20 seconds if I say anything stupid."
Lead data: [PASTE COPY-FOR-AI BLOCK]`,
    example: `{{First Name}}, look—this is 100% a cold call. You don't know me from Adam. Feel free to hang up in 20 seconds if I say anything stupid.\n\nI saw {{Company}} is hiring a {{Job Title}} for {{Matched Keywords}}. I already do that exact work for {{LinkedIn Industry}} founders—worth a 2-minute chat, or have you already filled it?`,
  },
  {
    name: '5. Morgan J Ingram Direct-Reason Opener',
    tag: '<18 Seconds · Straight to the Point',
    principle: 'Anti-Sales Principle: Busy decision-makers hate beating around the bush. State the exact job signal in sentence one.',
    desc: 'Zero fluff—states the exact role they posted and immediately checks relevance.',
    prompt: `Write a Morgan J Ingram cold call opener (max 50 words).
Sentence 1: "Hey {{First Name}}, reason for my call is I noticed {{Company}} just posted a {{Job Title}} role mentioning {{Matched Keywords}}."
Sentence 2-3: Briefly mention your relevant {{LinkedIn Industry}} experience and ask a direct qualifying question.
Lead data: [PASTE COPY-FOR-AI BLOCK]`,
    example: `Hey {{First Name}}, reason for my call is I noticed {{Company}} just posted a {{Job Title}} role mentioning {{Matched Keywords}}. Before I jump into anything, I support {{LinkedIn Industry}} teams on that exact workflow—are you strictly interviewing full-time candidates, or open to a fractional specialist who can start this week?`,
  },
];

const VA_OBJECTION_HANDLING = [
  {
    objection: '"Just apply through LinkedIn / the job portal."',
    rebuttal:
      'Acknowledge + Differentiate: "Totally fair—I respect your process. The only reason I called is that portals usually dump 200+ generic resumes on your desk, and I already run {{Matched Keywords}} for {{LinkedIn Industry}} teams. If I send a 90-second video showing how I’d handle week one, would you glance at it before I submit?"',
  },
  {
    objection: '"We’re only looking for a full-time / local W-2 employee."',
    rebuttal:
      'Reframe to Bridge: "Makes total sense if you need someone in-house long term. A lot of founders bring me on for 30-60 days as a bridge so {{Matched Keywords}} doesn’t stall while they interview—at 60% less overhead. Would it be crazy to keep me in mind as a bridge option?"',
  },
  {
    objection: '"Just email me your resume / portfolio."',
    rebuttal:
      'Qualify Before Sending: "Happy to send it right over—so I don’t waste your inbox with a generic PDF, what’s the #1 task on the {{Job Title}} list you want off your plate fastest? I’ll send a 2-minute sample tailored specifically to that."',
  },
  {
    objection: '"We already have 100+ applicants / a shortlist."',
    rebuttal:
      'Disarm + Plant the Seed: "That’s a great problem to have. Out of curiosity, do your top candidates already have hands-on experience with {{Matched Keywords}}, or are you having to train from scratch? If anyone drops out, mind if I send a 60-second work sample as a backup?"',
  },
  {
    objection: '"What’s your rate? / We don’t have budget for a freelancer."',
    rebuttal:
      'Anchor Against Full-Time Cost: "Fair question—most clients start on a flexible retainer that’s roughly a third of a full-time {{Job Title}} salary with zero payroll tax or recruiter fees. Give me 5 minutes to hear your scope so I don’t quote you wrong—fair?"',
  },
  {
    objection: '"I’m busy / caught me in the middle of something."',
    rebuttal:
      'Tactical Empathy + Micro-Book: "My bad—I’ll get right out of your hair. Is tomorrow at 10 AM or 2 PM better for a quick 5-minute call about the {{Job Title}} role, or should I just text/email you a 60-second intro?"',
  },
];

const MASTER_SYSTEM_PROMPT = `You are my personal anti-sales outbound copywriter & cold call coach. I am a Freelancer / Virtual Assistant reaching out to decision-makers whose companies JUST posted a job signal.

MY PROFILE (fill in once):
- My Name: [YOUR NAME]
- My Niche / Role: [e.g., Executive Assistant / GoHighLevel Specialist / Bookkeeper]
- My 1-Sentence Proof: [e.g., I help US Real Estate & SaaS founders clear 15+ hrs/week of ops & CRM work]
- My Offer / Rate: [e.g., Flexible monthly retainer or 10-hr starter trial, zero recruiter fees]

STRICT WRITING RULES (Appointmentlyy Outbound Philosophy):
1. 80% about the prospect's hiring signal, <20% about me. Never beg for a job—write peer-to-peer.
2. Cold email strictly UNDER 60 words. Lowercase subject line under 4 words.
3. Ban these phrases: "I hope this email finds you well", "I am reaching out because", "synergy", "passionate", "attached is my resume".
4. End every message with ONE low-pressure anti-sales question (Chris Voss No-Oriented or Permission-Based).

WHEN I PASTE A LEAD FROM MY JOB SIGNALS DASHBOARD (CSV row or "Copy for AI" block), OUTPUT:
1. Cold Email #1 (Josh Braun 4T Poke-The-Bear — under 60 words)
2. Cold Email #2 (Day 3 Chris Voss No-Oriented follow-up — under 45 words)
3. LinkedIn Connection Note (Justin Welsh — strictly under 220 characters, zero pitch)
4. LinkedIn DM after acceptance (90-second Loom teardown offer — under 55 words)
5. 20-Second Spoken Cold Call Opener (Josh Braun / 30MPC style) + 2 likely objection rebuttals tailored to this exact {{Job Title}}

Here is the lead:
[PASTE YOUR "COPY FOR AI" BLOCK OR CSV ROW HERE]`;

function PageFooter({ label }) {
  return h(
    View,
    { style: styles.footer, fixed: true },
    h(Text, null, label),
    h(Text, { render: ({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}` }),
  );
}

function FrameworkCard({ fw }) {
  return h(
    View,
    { style: styles.card, wrap: false },
    h(
      View,
      { style: styles.cardHeader },
      h(Text, { style: styles.cardTitle }, fw.name),
      h(Text, { style: styles.cardTag }, fw.tag),
    ),
    h(Text, { style: styles.principle }, fw.principle),
    h(Text, { style: styles.bodyText }, fw.desc),
    h(
      View,
      { style: styles.promptBox },
      h(Text, { style: styles.promptLabel }, 'Copy-Paste Prompt (ChatGPT · Claude · Gemini)'),
      h(Text, { style: styles.promptText }, fw.prompt),
    ),
    h(
      View,
      { style: styles.exampleBox },
      h(Text, { style: styles.exampleLabel }, 'Example Output'),
      h(Text, { style: styles.exampleText }, fw.example),
    ),
  );
}

function buildDoc(tier) {
  const isComplete = tier === 'complete';
  const editionLabel = isComplete
    ? 'UNLIMITED PRO EDITION · COMPLETE PLAYBOOK'
    : 'STARTER EDITION · CORE COLD EMAIL PLAYBOOK';
  const footerLabel = isComplete
    ? 'Job Signals · Complete Cold Outreach AI Prompts Playbook ($50 Unlimited Pro)'
    : 'Job Signals · Core Cold Email AI Prompts Playbook ($39 Starter)';

  const pages = [
    // Cover Page
    h(
      Page,
      { key: 'cover', size: 'A4', style: styles.coverPage },
      h(
        View,
        null,
        h(Text, { style: styles.badge }, editionLabel),
        h(
          Text,
          { style: styles.coverTitle },
          isComplete
            ? 'Cold Outreach Frameworks & AI Prompts Playbook'
            : 'Core Cold Email Frameworks & AI Prompts',
        ),
        h(
          Text,
          { style: styles.coverSub },
          'Built from Appointmentlyy’s battle-tested anti-sales Outreach Tools frameworks—engineered specifically for Freelancers & Virtual Assistants turning Job Signals into direct client conversations using ChatGPT, Claude, or Gemini.',
        ),
        h(
          View,
          { style: styles.coverBox },
          h(Text, { style: styles.coverBoxTitle }, 'What’s Inside This Playbook'),
          h(Text, { style: styles.coverBullet }, '• The Anti-Sales Signal Philosophy (80% prospect reality, <20% you, <60 words)'),
          h(Text, { style: styles.coverBullet }, '• 4 Proven Cold Email Frameworks: Josh Braun 4T, Will Allred 50-Word, Chris Voss No-Oriented, & Before-After-Bridge'),
          h(Text, { style: styles.coverBullet }, '• Anti-Sales CTA Vault (6 high-reply closing questions)'),
          h(Text, { style: styles.coverBullet }, isComplete
            ? '• 5 Cold Calling Frameworks + Spoken Scripts (Josh Braun, 30MPC, Chris Voss, Dennehy, Morgan Ingram)'
            : '• 2 Core Spoken Cold Call Openers + Top VA/Freelancer Objection Rebuttals'),
          isComplete
            ? h(Text, { style: styles.coverBullet }, '• VA & Freelancer Cold Call Objection Handling Matrix (6 real hiring-manager objections)')
            : null,
          isComplete
            ? h(Text, { style: styles.coverBullet }, '• 3 LinkedIn Outbound Frameworks: Justin Welsh Connection, 90-Sec Loom Teardown DM, & Zero-Pitch Opener')
            : null,
          isComplete
            ? h(Text, { style: styles.coverBullet }, '• 3-Touch Follow-Up & Breakup Sequence (Day 3, Day 7, Day 14)')
            : null,
          isComplete
            ? h(Text, { style: styles.coverBullet }, '• The All-In-One Master System Prompt (mapped 1:1 to your "Copy for AI" & CSV columns)')
            : null,
        ),
      ),
      h(
        View,
        { style: styles.coverFooter },
        h(Text, null, 'Appointmentlyy · Job Signals (VA & Freelancer Edition)'),
        h(Text, null, 'Works with ChatGPT · Claude · Gemini'),
      ),
    ),

    // Page 2: Core Philosophy + First 2 Cold Email Frameworks
    h(
      Page,
      { key: 'email-1', size: 'A4', style: styles.page },
      h(Text, { style: styles.sectionEyebrow }, 'Part 1 · Core Cold Email Frameworks'),
      h(Text, { style: styles.sectionTitle }, 'Turn Hiring Signals Into Peer-to-Peer Replies'),
      h(
        Text,
        { style: styles.leadText },
        'Most freelancers lose because they send long resumes to generic job portals with 100+ applicants. Export your enriched CSV from Job Signals, paste a row into ChatGPT, Claude, or Gemini with one of the prompts below, and email the decision-maker directly in under 60 words.',
      ),
      h(FrameworkCard, { fw: EMAIL_FRAMEWORKS[0] }),
      h(FrameworkCard, { fw: EMAIL_FRAMEWORKS[1] }),
      h(PageFooter, { label: footerLabel }),
    ),

    // Page 3: Next 2 Cold Email Frameworks
    h(
      Page,
      { key: 'email-2', size: 'A4', style: styles.page },
      h(Text, { style: styles.sectionEyebrow }, 'Part 1 · Core Cold Email Frameworks (Cont.)'),
      h(Text, { style: styles.sectionTitle }, 'Disarming & Operator-to-Operator Plays'),
      h(FrameworkCard, { fw: EMAIL_FRAMEWORKS[2] }),
      h(FrameworkCard, { fw: EMAIL_FRAMEWORKS[3] }),
      h(PageFooter, { label: footerLabel }),
    ),

    // Page 4: Anti-Sales CTA Vault
    h(
      Page,
      { key: 'ctas', size: 'A4', style: styles.page },
      h(Text, { style: styles.sectionEyebrow }, 'Part 2 · Anti-Sales CTA Vault'),
      h(Text, { style: styles.sectionTitle }, 'Low-Pressure Closers That Get Replies'),
      h(
        Text,
        { style: styles.leadText },
        'Never end a first cold email with "Can we hop on a 30-minute call tomorrow? Here is my Calendly link." Swap your closing line with one of these proven Appointmentlyy anti-sales CTAs:',
      ),
      h(
        View,
        { style: styles.card },
        ...ANTI_SALES_CTAS.map((c, idx) =>
          h(
            View,
            { key: idx, style: styles.ctaRow },
            h(Text, { style: styles.ctaAngle }, c.angle),
            h(Text, { style: styles.ctaCopy }, c.copy),
          ),
        ),
      ),
      h(
        View,
        { style: styles.card },
        h(Text, { style: styles.cardTitle }, 'Quick CSV -> AI Workflow (30 Seconds Per Lead)'),
        h(Text, { style: styles.bodyText }, '1. Open your Job Signals Dashboard -> Saved Leads & CSV tab.'),
        h(Text, { style: styles.bodyText }, '2. Copy a row from your exported CSV (Decision Maker, Company, LinkedIn Industry, Job Title, Matched Keywords, Job Excerpt).'),
        h(Text, { style: styles.bodyText }, '3. Paste it into ChatGPT, Claude, or Gemini using any prompt in this PDF, skim for 5 seconds, and send from your Gmail.'),
      ),
      h(PageFooter, { label: footerLabel }),
    ),
  ];

  // Page 5 (Core & Complete): Cold Calling Frameworks — Core gets 2 openers + top 3 objections; Complete gets all 5 + full 6-objection matrix
  pages.push(
    h(
      Page,
      { key: 'cold-call-1', size: 'A4', style: styles.page },
      h(Text, { style: styles.sectionEyebrow }, 'Part 3 · Cold Calling Frameworks & Spoken Scripts'),
      h(Text, { style: styles.sectionTitle }, '20-Second Openers for Calling Hiring Managers'),
      h(
        Text,
        { style: styles.leadText },
        'When your enriched lead includes a direct phone number, calling beats 200+ portal applicants instantly. Speak calmly, stay under 20 seconds, and hand them the mic with a diagnostic question.',
      ),
      h(FrameworkCard, { fw: COLD_CALL_FRAMEWORKS[0] }),
      h(FrameworkCard, { fw: COLD_CALL_FRAMEWORKS[1] }),
      h(PageFooter, { label: footerLabel }),
    ),
  );

  if (isComplete) {
    pages.push(
      h(
        Page,
        { key: 'cold-call-2', size: 'A4', style: styles.page },
        h(Text, { style: styles.sectionEyebrow }, 'Part 3 · Unlimited Pro — Advanced Cold Calling Frameworks'),
        h(Text, { style: styles.sectionTitle }, 'Tactical Empathy, Brutal Honesty & Direct Signal Openers'),
        h(FrameworkCard, { fw: COLD_CALL_FRAMEWORKS[2] }),
        h(FrameworkCard, { fw: COLD_CALL_FRAMEWORKS[3] }),
        h(FrameworkCard, { fw: COLD_CALL_FRAMEWORKS[4] }),
        h(PageFooter, { label: footerLabel }),
      ),
    );
  }

  // Objection Handling Page (Core gets top 3; Complete gets all 6)
  const objectionsToShow = isComplete ? VA_OBJECTION_HANDLING : VA_OBJECTION_HANDLING.slice(0, 3);
  pages.push(
    h(
      Page,
      { key: 'objections', size: 'A4', style: styles.page },
      h(Text, { style: styles.sectionEyebrow }, 'Part 4 · VA & Freelancer Objection Handling'),
      h(Text, { style: styles.sectionTitle }, 'How to Handle Hiring-Manager Pushback Without Sounding Desperate'),
      h(
        Text,
        { style: styles.leadText },
        'Rule of thumb: Acknowledge calmly (never argue), reframe around speed/cost/zero ramp time, and ask one low-pressure next-step question.',
      ),
      h(
        View,
        { style: styles.card },
        ...objectionsToShow.map((o, idx) =>
          h(
            View,
            { key: idx, style: { ...styles.ctaRow, flexDirection: 'column', borderBottomWidth: idx < objectionsToShow.length - 1 ? 1 : 0 } },
            h(Text, { style: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: '#D90036', marginBottom: 3 } }, o.objection),
            h(Text, { style: { fontSize: 9.3, color: '#1C1917', lineHeight: 1.45 } }, o.rebuttal),
          ),
        ),
      ),
      h(PageFooter, { label: footerLabel }),
    ),
  );

  if (isComplete) {
    // LinkedIn Outbound Frameworks
    pages.push(
      h(
        Page,
        { key: 'linkedin', size: 'A4', style: styles.page },
        h(Text, { style: styles.sectionEyebrow }, 'Part 5 · Unlimited Pro Exclusive — LinkedIn Outbound'),
        h(Text, { style: styles.sectionTitle }, 'Multi-Channel LinkedIn Frameworks'),
        h(
          Text,
          { style: styles.leadText },
          'Every enriched lead includes the decision-maker’s LinkedIn profile. Pair your cold email with a zero-pitch connection request and a high-value DM to double your reply rate.',
        ),
        ...LINKEDIN_FRAMEWORKS.map((fw, idx) => h(FrameworkCard, { key: idx, fw })),
        h(PageFooter, { label: footerLabel }),
      ),
    );

    // Page 6: 3-Touch Follow-Up Sequence + Master System Prompt
    pages.push(
      h(
        Page,
        { key: 'master', size: 'A4', style: styles.page },
        h(Text, { style: styles.sectionEyebrow }, 'Part 6 · Unlimited Pro Exclusive — Follow-Ups & Master Prompt'),
        h(Text, { style: styles.sectionTitle }, '3-Touch Follow-Up & Breakup Sequence'),
        h(
          View,
          { style: styles.card },
          ...FOLLOWUP_SEQUENCE.map((f, idx) =>
            h(
              View,
              { key: idx, style: { marginBottom: idx < FOLLOWUP_SEQUENCE.length - 1 ? 10 : 0 } },
              h(Text, { style: styles.principle }, f.step),
              h(View, { style: styles.exampleBox }, h(Text, { style: styles.exampleText }, f.body)),
            ),
          ),
        ),
        h(Text, { style: { ...styles.sectionTitle, fontSize: 15, marginTop: 6 } }, 'The All-In-One Master System Prompt'),
        h(
          View,
          { style: styles.promptBox },
          h(Text, { style: styles.promptLabel }, 'Paste Once Into ChatGPT / Claude / Gemini (Works with 1-Click "Copy for AI")'),
          h(Text, { style: styles.promptText }, MASTER_SYSTEM_PROMPT),
        ),
        h(PageFooter, { label: footerLabel }),
      ),
    );
  }

  return h(Document, { title: footerLabel, author: 'Appointmentlyy' }, ...pages);
}

async function main() {
  const outDir = path.resolve('job-signals-standalone', 'playbooks');
  fs.mkdirSync(outDir, { recursive: true });

  const corePath = path.join(outDir, 'cold-outreach-ai-prompts-core.pdf');
  const completePath = path.join(outDir, 'cold-outreach-ai-prompts-complete.pdf');

  await renderToFile(buildDoc('core'), corePath);
  await renderToFile(buildDoc('complete'), completePath);

  console.log('Generated:', corePath, fs.statSync(corePath).size, 'bytes');
  console.log('Generated:', completePath, fs.statSync(completePath).size, 'bytes');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

export interface VaLocalProfile {
  fullName: string;
  headline: string;
  skillsCsv: string;
  toolsCsv: string;
  keyWins: string;
}

export const DEFAULT_DEMO_VA_PROFILE: VaLocalProfile = {
  fullName: 'Maria Santos',
  headline: 'Executive Assistant & Operations VA (US / AU / UK Remote)',
  skillsCsv: 'Executive Assistant, Calendar Management, Inbox Triage, Bookkeeping, CRM Management, Client Onboarding, Social Media, Lead Generation, Operations, Appointment Setter',
  toolsCsv: 'GoHighLevel, HubSpot, Xero, QuickBooks, Zapier, Notion, Slack, Shopify, Klaviyo, Follow Up Boss, Apollo',
  keyWins: 'Saved a US real estate founder 11 hrs/week by automating CRM follow-ups; managed Xero/QuickBooks reconciliations for 14 Australian SME accounts with zero missed deadlines.',
};

export const EMPTY_VA_PROFILE: VaLocalProfile = {
  fullName: '',
  headline: '',
  skillsCsv: '',
  toolsCsv: '',
  keyWins: '',
};

const STORAGE_KEY = 'js_va_profile_v1';

export function loadSavedVaProfile(): VaLocalProfile {
  if (typeof window === 'undefined') return EMPTY_VA_PROFILE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_VA_PROFILE;
    const parsed = JSON.parse(raw) as Partial<VaLocalProfile>;
    return {
      fullName: String(parsed.fullName || ''),
      headline: String(parsed.headline || ''),
      skillsCsv: String(parsed.skillsCsv || ''),
      toolsCsv: String(parsed.toolsCsv || ''),
      keyWins: String(parsed.keyWins || ''),
    };
  } catch {
    return EMPTY_VA_PROFILE;
  }
}

export function saveVaProfile(profile: VaLocalProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function hasVaProfile(profile: VaLocalProfile): boolean {
  return Boolean(profile.skillsCsv.trim() || profile.toolsCsv.trim() || profile.headline.trim());
}

export interface InstantFitResult {
  score: number;
  label: 'Strong Fit' | 'Partial Fit' | 'Low Fit';
  matched: string[];
}

function splitTokens(csv: string): string[] {
  return csv
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

/**
 * 100% client-side, $0 API cost fit scorer comparing the user's saved VA profile
 * against a hiring signal's title, industry, matched terms, and job excerpt.
 */
export function computeInstantFitScore(
  profile: VaLocalProfile,
  job: { jobTitle: string; linkedinIndustry?: string; matchedTerms?: string[]; excerpt?: string },
): InstantFitResult | null {
  if (!hasVaProfile(profile)) return null;

  const haystack = [job.jobTitle, job.linkedinIndustry || '', ...(job.matchedTerms || []), job.excerpt || '']
    .join(' ')
    .toLowerCase();

  const candidates = Array.from(
    new Set([...splitTokens(profile.skillsCsv), ...splitTokens(profile.toolsCsv), ...splitTokens(profile.headline)]),
  );
  if (!candidates.length) return null;

  const matched: string[] = [];
  for (const term of candidates) {
    const lower = term.toLowerCase();
    if (haystack.includes(lower)) {
      matched.push(term);
    } else {
      // Partial word match for multi-word skills like "Executive Assistant" -> "executive" + "assistant"
      const words = lower.split(/\s+/).filter((w) => w.length >= 4);
      if (words.length >= 2 && words.every((w) => haystack.includes(w))) {
        matched.push(term);
      }
    }
  }

  // Score curve: 0 matches -> 35%, 1 match -> 68%, 2 matches -> 82%, 3+ matches -> 90-96%
  let score = 35;
  if (matched.length === 1) score = 68;
  else if (matched.length === 2) score = 82;
  else if (matched.length === 3) score = 90;
  else if (matched.length >= 4) score = Math.min(96, 90 + matched.length * 2);

  const label: InstantFitResult['label'] = score >= 75 ? 'Strong Fit' : score >= 55 ? 'Partial Fit' : 'Low Fit';
  return { score, label, matched: matched.slice(0, 4) };
}

/**
 * Generates a ready-to-paste 2-Step Drafter -> Reviewer Honesty Prompt (inspired by ai-job-search)
 * for the user's own free ChatGPT, Claude, or Gemini — $0 API cost to your server.
 */
export function buildDrafterReviewerCvPrompt(
  profile: VaLocalProfile,
  job: { companyName: string; linkedinIndustry?: string; jobTitle: string; matchedTerms?: string[]; excerpt?: string },
): string {
  return `Act as a TWO-AGENT career tailoring team (DRAFTER + REVIEWER) for a Remote Virtual Assistant / Freelancer applying to a US/UK/Australian hiring manager.

=== MY REAL PROFILE (SOURCE OF TRUTH) ===
- Name: ${profile.fullName || '[Your Name]'}
- Headline: ${profile.headline || '[Your Role / Niche]'}
- Core Skills: ${profile.skillsCsv || '[List your real skills]'}
- Tools I Actually Know: ${profile.toolsCsv || '[List tools you actually use]'}
- Real Wins & Proof: ${profile.keyWins || '[Paste 2 real results you delivered]'}

=== TARGET JOB SIGNAL ===
- Company: ${job.companyName} (${job.linkedinIndustry || 'Remote'})
- Role: ${job.jobTitle}
- Matched Keywords: ${(job.matchedTerms || []).join(', ') || 'N/A'}
- Job Excerpt: ${job.excerpt || 'N/A'}

=== INSTRUCTIONS (STRICT HONESTY GUARDRAIL) ===
STEP 1 (DRAFTER):
1. Write a tailored 2-sentence ATS-friendly Resume Summary + 5 crisp experience bullets aligned to this exact job posting.
2. Write a short, peer-to-peer Cover Letter / Direct Email (strictly UNDER 120 words, no "I hope this finds you well", end with 1 low-pressure ARM/Voss question).

STEP 2 (REVIEWER AUDIT):
Before showing the final output, audit Step 1 strictly against MY REAL PROFILE above:
- Remove ANY tool, skill, or metric that is NOT in my real profile (zero hallucinations).
- List any "Honest Gaps" requested by the job that I don't have yet, plus a 1-line way to address each gap honestly in an interview.

Output only the final audited:
1) Tailored Resume Summary & Bullets
2) Peer-to-Peer Cover Letter (<120 words)
3) Honest Gaps & How to Frame Them`;
}

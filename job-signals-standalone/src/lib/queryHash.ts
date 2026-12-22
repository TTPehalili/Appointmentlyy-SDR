import { createHash } from 'node:crypto';

export interface WatcherHashInput {
  mode: 'role' | 'description';
  roleQuery: string;
  descriptionQuery: string;
  countries: string[];
  workplaceType: string;
  linkedinOnly: boolean;
}

function normTerms(s: string): string {
  return s
    .split(',')
    .map((t) => t.trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean)
    .sort()
    .join(',');
}

/**
 * Deterministic hash of the GetLeads job-search parameters (excluding industries,
 * which are filtered via company_industry_cache after the shared job search).
 * Allows pooling identical role/country searches across users to protect fair-use caps.
 */
export function computeQueryHash(input: WatcherHashInput): string {
  const canonical = JSON.stringify({
    mode: input.mode,
    role: normTerms(input.roleQuery),
    desc: normTerms(input.descriptionQuery),
    countries: [...input.countries].map((c) => c.trim().toUpperCase()).filter(Boolean).sort(),
    workplace: (input.workplaceType || 'any').toLowerCase(),
    linkedinOnly: input.linkedinOnly !== false,
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 24);
}

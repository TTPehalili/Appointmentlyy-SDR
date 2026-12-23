export type StandalonePlanId = 'free' | 'starter_39' | 'unlimited_50';

export interface StandalonePlanConfig {
  id: StandalonePlanId;
  name: string;
  priceUsd: number;
  durationDays: number;
  isUnlimited: boolean;
  monthlyCredits: number;
  dailyEnrichmentCap: number;
  dailySearchCap: number;
  maxWatchers: number;
  maxIndustriesPerWatcher: number;
  allowedFrequencies: Array<'daily' | 'every_48h' | 'weekly'>;
  copyForAi: boolean;
  playbookTier: 'none' | 'core' | 'complete';
}

export const STANDALONE_PLANS: Record<StandalonePlanId, StandalonePlanConfig> = {
  free: {
    id: 'free',
    name: 'Free Trial',
    priceUsd: 0,
    durationDays: 0,
    isUnlimited: false,
    monthlyCredits: 2,
    dailyEnrichmentCap: 2,
    dailySearchCap: 5,
    maxWatchers: 0,
    maxIndustriesPerWatcher: 2,
    allowedFrequencies: ['weekly'],
    copyForAi: false,
    playbookTier: 'none',
  },
  starter_39: {
    id: 'starter_39',
    name: 'Starter',
    priceUsd: 39,
    durationDays: 30,
    isUnlimited: false,
    monthlyCredits: 100,
    dailyEnrichmentCap: 100,
    dailySearchCap: 20,
    maxWatchers: 2,
    maxIndustriesPerWatcher: 2,
    allowedFrequencies: ['every_48h', 'weekly'],
    copyForAi: false,
    playbookTier: 'core',
  },
  unlimited_50: {
    id: 'unlimited_50',
    name: 'Unlimited Pro',
    priceUsd: 50,
    durationDays: 30,
    isUnlimited: true,
    monthlyCredits: 4500,
    dailyEnrichmentCap: 150,
    dailySearchCap: 50,
    maxWatchers: 8,
    maxIndustriesPerWatcher: 5,
    allowedFrequencies: ['daily', 'every_48h', 'weekly'],
    copyForAi: true,
    playbookTier: 'complete',
  },
};

export const POPULAR_FREELANCER_INDUSTRIES: readonly string[] = [
  'Real Estate',
  'Software Development',
  'Marketing Services',
  'Business Consulting and Services',
  'Accounting',
  'Legal Services',
  'Medical Practices',
  'Dentists',
  'Financial Services',
  'E-Learning Providers',
  'Retail',
  'Hospitality',
  'Staffing and Recruiting',
  'IT Services and IT Consulting',
  'Advertising Services',
];

export function isStandalonePlanActive(plan: StandalonePlanId, expiresAt: string | null): boolean {
  if (plan === 'free') return false;
  if (!expiresAt) return true;
  return new Date(expiresAt).getTime() > Date.now();
}

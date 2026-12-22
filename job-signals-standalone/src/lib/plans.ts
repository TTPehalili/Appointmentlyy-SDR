export type PlanId = 'free' | 'starter_39' | 'unlimited_50';

export interface PlanConfig {
  id: PlanId;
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
  playbookLabel: string;
}

export const PLANS: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Free Preview',
    priceUsd: 0,
    durationDays: 0,
    isUnlimited: false,
    monthlyCredits: 0,
    dailyEnrichmentCap: 0,
    dailySearchCap: 5,
    maxWatchers: 0,
    maxIndustriesPerWatcher: 2,
    allowedFrequencies: ['weekly'],
    copyForAi: false,
    playbookTier: 'none',
    playbookLabel: 'Locked',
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
    playbookLabel: 'Core Cold Email Playbook PDF',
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
    playbookLabel: 'Complete Playbook PDF (Email + LinkedIn + Follow-Ups)',
  },
};

export function isPlanActive(plan: PlanId, expiresAt: string | null): boolean {
  if (plan === 'free') return false;
  if (!expiresAt) return true;
  return new Date(expiresAt).getTime() > Date.now();
}

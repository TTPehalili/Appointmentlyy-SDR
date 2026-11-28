'use client';

import * as React from 'react';
import { DEMO_UI } from '@/lib/demoDeployment';

export interface DemoProfile {
  seedId: string;
  view: 'Manager' | 'Rep';
  company: { name: string; services: string[] };
  team: { name: string; role: string; initials: string }[];
  people: { manager: string; rep: string };
  campaigns: string[];
}

let cached: Promise<DemoProfile | null> | null = null;

/** The demo's sample company and team (one request per page load). Always null outside the demo deployment. */
export function loadDemoProfile(): Promise<DemoProfile | null> {
  if (!DEMO_UI || typeof window === 'undefined') return Promise.resolve(null);
  cached ??= fetch('/api/demo/profile', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d?.ok ? (d as DemoProfile) : null))
    .catch(() => null);
  return cached;
}

export function useDemoProfile(): DemoProfile | null {
  const [p, setP] = React.useState<DemoProfile | null>(null);
  React.useEffect(() => {
    let live = true;
    loadDemoProfile().then((v) => live && setP(v));
    return () => {
      live = false;
    };
  }, []);
  return p;
}

/**
 * Sample report rows re-labelled with the demo's own team and campaigns, so Reports tells the same story as the rest
 * of the demo (the signed-in rep is the first sample rep). Extra sample reps beyond the team are left out.
 */
export function personalizeReps<T extends { id: string; name: string; avatar?: string; tenant: string; campaign: string }>(rows: T[], profile: DemoProfile): T[] {
  const people = [
    ...profile.team.filter((m) => m.name === profile.people.rep),
    ...profile.team.filter((m) => m.name !== profile.people.rep && m.name !== profile.people.manager && /rep|supervisor|account/i.test(m.role)),
  ];
  const names = [...new Set(rows.map((r) => r.name))];
  const campaigns = [...new Set(rows.map((r) => r.campaign))];
  const nameMap = new Map(names.map((n, i) => [n, people[i]]));
  const campMap = new Map(campaigns.map((c, i) => [c, profile.campaigns[i % Math.max(1, profile.campaigns.length)] || `${profile.company.name} outbound`]));
  return rows
    .filter((r) => nameMap.get(r.name))
    .map((r) => {
      const who = nameMap.get(r.name)!;
      return { ...r, name: who.name, avatar: who.initials, tenant: profile.company.name, campaign: campMap.get(r.campaign) ?? r.campaign };
    });
}

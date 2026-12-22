import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase } from '@/lib/supabase/server';
import { searchJobSignals, type JobSignalCompanyGroup } from '@/lib/getleads';
import { sendSignalDigestEmail } from '@/lib/resend';
import { isPlanActive, type PlanId } from '@/lib/plans';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isDue(frequency: string, lastRunAt: string | null): boolean {
  if (!lastRunAt) return true;
  const elapsedHours = (Date.now() - new Date(lastRunAt).getTime()) / (1000 * 60 * 60);
  if (frequency === 'daily') return elapsedHours >= 20;
  if (frequency === 'every_48h') return elapsedHours >= 44;
  return elapsedHours >= 160; // weekly
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}

async function handleCron(req: NextRequest) {
  const secret = (process.env.CRON_SECRET || '').trim();
  const authHeader = req.headers.get('authorization') || '';
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized cron call.' }, { status: 401 });
  }

  const admin = createAdminSupabase();

  // Fetch all active watchers with their owner's profile
  const { data: watchers, error } = await admin
    .from('js_signal_watchers')
    .select('*, js_profiles!inner(user_id, email, notify_email, plan, plan_expires_at)')
    .eq('is_active', true);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  type WatcherRow = {
    id: string;
    user_id: string;
    name: string;
    mode: 'role' | 'description';
    role_query: string;
    description_query: string;
    industries: string[];
    countries: string[];
    workplace_type: 'any' | 'remote' | 'hybrid' | 'onsite';
    linkedin_only: boolean;
    frequency: string;
    query_hash: string;
    last_run_at: string | null;
    js_profiles: {
      user_id: string;
      email: string;
      notify_email: string;
      plan: PlanId;
      plan_expires_at: string | null;
    };
  };

  const dueWatchers = ((watchers || []) as unknown as WatcherRow[]).filter(
    (w) => isPlanActive(w.js_profiles.plan, w.js_profiles.plan_expires_at) && isDue(w.frequency, w.last_run_at),
  );

  // Pool identical GetLeads queries by query_hash to stay well within GetLeads rate & fair-use caps
  const byHash = new Map<string, WatcherRow[]>();
  for (const w of dueWatchers) {
    const list = byHash.get(w.query_hash) || [];
    list.push(w);
    byHash.set(w.query_hash, list);
  }

  let emailsSent = 0;
  let queriesRun = 0;

  for (const [, group] of byHash.entries()) {
    const sample = group[0];
    // Pace calls (~60 req/min) to stay safely under GetLeads' 100 req/min limit at scale
    if (queriesRun > 0) await sleep(1050);
    queriesRun++;

    const searchRes = await searchJobSignals(admin, {
      mode: sample.mode,
      roleQuery: sample.role_query,
      descriptionQuery: sample.description_query,
      countries: sample.countries,
      workplaceType: sample.workplace_type,
      linkedinOnly: sample.linkedin_only,
      postedWithinDays: 7,
      limit: 50,
    });

    if (!searchRes.ok) continue;
    const allCompanies: JobSignalCompanyGroup[] = searchRes.companies;

    for (const watcher of group) {
      const wantedIndustries = (watcher.industries || []).map((s) => s.trim().toLowerCase()).filter(Boolean);
      const matchingCompanies = wantedIndustries.length
        ? allCompanies.filter((c) => wantedIndustries.includes(c.linkedinIndustry.toLowerCase()))
        : allCompanies;

      const flatPostings = matchingCompanies.flatMap((c) =>
        c.postings.map((p) => ({
          watcher_id: watcher.id,
          posting_id: p.id,
          company_name: c.companyName,
          company_domain: c.companyDomain,
          linkedin_industry: c.linkedinIndustry,
          job_title: p.title,
          job_url: p.primaryUrl,
          matched_terms: p.matchedTerms,
          job_excerpt: p.excerpts[0] || '',
          posted_at: p.postedAt || null,
        })),
      );

      if (flatPostings.length) {
        const { data: inserted } = await admin
          .from('js_watcher_seen_postings')
          .upsert(flatPostings, { onConflict: 'watcher_id,posting_id', ignoreDuplicates: true })
          .select('*');

        const newOnes = inserted || [];
        if (newOnes.length > 0) {
          const to = watcher.js_profiles.notify_email || watcher.js_profiles.email;
          const sent = await sendSignalDigestEmail({
            to,
            watcherId: watcher.id,
            watcherName: watcher.name,
            postings: newOnes.map((r) => ({
              companyName: r.company_name,
              jobTitle: r.job_title,
              linkedinIndustry: r.linkedin_industry,
              jobExcerpt: r.job_excerpt,
              jobUrl: r.job_url,
            })),
          });
          if (sent.ok) {
            emailsSent++;
            await admin
              .from('js_watcher_seen_postings')
              .update({ notified_at: new Date().toISOString() })
              .eq('watcher_id', watcher.id)
              .in(
                'posting_id',
                newOnes.map((r) => r.posting_id),
              );
            await admin
              .from('js_signal_watchers')
              .update({ last_run_at: new Date().toISOString(), last_notified_at: new Date().toISOString() })
              .eq('id', watcher.id);
            continue;
          }
        }
      }

      await admin
        .from('js_signal_watchers')
        .update({ last_run_at: new Date().toISOString() })
        .eq('id', watcher.id);
    }
  }

  return NextResponse.json({
    ok: true,
    dueWatchers: dueWatchers.length,
    uniqueQueriesRun: queriesRun,
    emailsSent,
  });
}

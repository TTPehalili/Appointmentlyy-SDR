import { NextRequest, NextResponse } from 'next/server';
import { liveKey } from '@/lib/demoDeployment';
import { getServiceSupabase } from '@/lib/supabase';
import { searchJobSignals } from '@/lib/server/leadData/getleadsJobs';
import { resolveCompanyIndustriesCached, sendGmailSignalDigest } from '@/lib/server/standaloneSignals';
import { isStandalonePlanActive, type StandalonePlanId } from '@/lib/standalonePlans';

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function isDue(freq: string, lastRunAt: string | null): boolean {
  if (!lastRunAt) return true;
  const hrs = (Date.now() - new Date(lastRunAt).getTime()) / (1000 * 60 * 60);
  if (freq === 'daily') return hrs >= 20;
  if (freq === 'every_48h') return hrs >= 44;
  return hrs >= 160;
}

async function runCron(req: NextRequest) {
  const secret = (process.env.CRON_SECRET || '').trim();
  if (secret && req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const apiKey = (liveKey(process.env.GETLEADS_API_KEY) || '').trim();
  if (!apiKey) return NextResponse.json({ ok: false, error: 'GETLEADS_API_KEY missing.' }, { status: 503 });

  const admin = getServiceSupabase();
  const { data: watchers, error } = await admin
    .from('js_signal_watchers')
    .select('*, js_profiles!inner(user_id, email, notify_email, plan, plan_expires_at)')
    .eq('is_active', true);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  type Row = {
    id: string;
    name: string;
    mode: 'role' | 'description';
    role_query: string;
    description_query: string;
    industries: string[];
    countries: string[];
    workplace_type: 'any' | 'remote' | 'hybrid' | 'onsite';
    frequency: string;
    query_hash: string;
    last_run_at: string | null;
    js_profiles: { email: string; notify_email: string; plan: StandalonePlanId; plan_expires_at: string | null };
  };

  const due = ((watchers || []) as unknown as Row[]).filter(
    (w) => isStandalonePlanActive(w.js_profiles.plan, w.js_profiles.plan_expires_at) && isDue(w.frequency, w.last_run_at),
  );

  const byHash = new Map<string, Row[]>();
  for (const w of due) {
    const arr = byHash.get(w.query_hash) || [];
    arr.push(w);
    byHash.set(w.query_hash, arr);
  }

  let emailsSent = 0;
  let queriesRun = 0;

  for (const [, group] of byHash.entries()) {
    if (queriesRun > 0) await sleep(1050);
    queriesRun++;
    const sample = group[0];
    const res = await searchJobSignals(apiKey, {
      mode: sample.mode,
      roleQuery: sample.role_query,
      descriptionQuery: sample.description_query,
      countries: sample.countries,
      workplaceType: sample.workplace_type,
      linkedinOnly: true,
      postedWithinDays: 7,
      limit: 50,
    });
    if (!res.ok) continue;

    const industryMap = await resolveCompanyIndustriesCached(res.companies.map((c) => c.companyDomain).filter(Boolean));
    const companiesWithInd = res.companies.map((c) => ({
      ...c,
      linkedinIndustry: industryMap.get(c.companyDomain.toLowerCase()) || '',
    }));

    for (const w of group) {
      const wanted = (w.industries || []).map((s) => s.trim().toLowerCase()).filter(Boolean);
      const filtered = wanted.length
        ? companiesWithInd.filter((c) => wanted.includes(c.linkedinIndustry.toLowerCase()))
        : companiesWithInd;

      const flat = filtered.flatMap((c) =>
        c.postings.map((p) => ({
          watcher_id: w.id,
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

      if (flat.length) {
        const { data: inserted } = await admin
          .from('js_watcher_seen_postings')
          .upsert(flat, { onConflict: 'watcher_id,posting_id', ignoreDuplicates: true })
          .select('*');
        const newOnes = inserted || [];
        if (newOnes.length) {
          const sent = await sendGmailSignalDigest({
            to: w.js_profiles.notify_email || w.js_profiles.email,
            watcherName: w.name,
            postings: newOnes.map((r) => ({
              companyName: r.company_name,
              jobTitle: r.job_title,
              linkedinIndustry: r.linkedin_industry,
              jobExcerpt: r.job_excerpt,
            })),
          });
          if (sent.ok) {
            emailsSent++;
            await admin
              .from('js_signal_watchers')
              .update({ last_run_at: new Date().toISOString(), last_notified_at: new Date().toISOString() })
              .eq('id', w.id);
            continue;
          }
        }
      }
      await admin.from('js_signal_watchers').update({ last_run_at: new Date().toISOString() }).eq('id', w.id);
    }
  }

  return NextResponse.json({ ok: true, dueWatchers: due.length, queriesRun, emailsSent });
}

export async function GET(req: NextRequest) {
  return runCron(req);
}
export async function POST(req: NextRequest) {
  return runCron(req);
}

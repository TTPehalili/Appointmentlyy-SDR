import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { getResendApiKey, getResendFromEmail } from '@/lib/resendConfig';
import { liveKey } from '@/lib/demoDeployment';
import type { StandalonePlanId } from '@/lib/standalonePlans';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

export interface JsProfile {
  user_id: string;
  email: string;
  full_name: string | null;
  notify_email: string;
  plan: StandalonePlanId;
  is_unlimited: boolean;
  enrichment_credits: number;
  daily_enrichment_cap: number;
  daily_search_cap: number;
  max_watchers: number;
  max_industries_per_watcher: number;
  playbook_unlocked: boolean;
  playbook_tier: 'none' | 'core' | 'complete';
  plan_expires_at: string | null;
  active_session_id?: string | null;
}

export class SessionReplacedError extends Error {
  constructor() {
    super('Your account was signed in on another device. Only 1 active device is allowed per plan.');
    this.name = 'SessionReplacedError';
  }
}

export async function getSignalsAuth(
  req: NextRequest,
  opts?: { skipSessionCheck?: boolean },
): Promise<{
  user: { id: string; email: string };
  profile: JsProfile;
} | null> {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;

  const admin = getServiceSupabase();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user || !data.user.email) return null;

  const user = { id: data.user.id, email: data.user.email };
  let { data: profile } = await admin
    .from('js_profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle<JsProfile>();

  if (!profile) {
    const { data: created } = await admin
      .from('js_profiles')
      .insert({
        user_id: user.id,
        email: user.email,
        full_name: (data.user.user_metadata?.full_name as string | undefined) || null,
        notify_email: user.email,
        enrichment_credits: 2,
      })
      .select('*')
      .single<JsProfile>();
    profile = created;
  }

  if (!profile) return null;

  if (!opts?.skipSessionCheck && profile.active_session_id) {
    const clientSession = (req.headers.get('x-signals-session') || '').trim();
    if (!clientSession || clientSession !== profile.active_session_id) {
      throw new SessionReplacedError();
    }
  }

  return { user, profile };
}

export function computeWatcherHash(input: {
  mode: 'role' | 'description';
  roleQuery: string;
  descriptionQuery: string;
  countries: string[];
  workplaceType: string;
  linkedinOnly: boolean;
}): string {
  const norm = (s: string) =>
    s
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/\s+/g, ' '))
      .filter(Boolean)
      .sort()
      .join(',');
  const canonical = JSON.stringify({
    mode: input.mode,
    role: norm(input.roleQuery),
    desc: norm(input.descriptionQuery),
    countries: [...input.countries].map((c) => c.trim().toUpperCase()).filter(Boolean).sort(),
    workplace: (input.workplaceType || 'any').toLowerCase(),
    linkedinOnly: input.linkedinOnly !== false,
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 24);
}

function cleanDomain(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return s ? s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '').toLowerCase() : '';
}

export async function resolveCompanyIndustriesCached(domains: string[]): Promise<Map<string, string>> {
  const unique = Array.from(new Set(domains.map(cleanDomain).filter(Boolean)));
  const map = new Map<string, string>();
  if (!unique.length) return map;

  const admin = getServiceSupabase();
  const { data: cached } = await admin
    .from('js_company_industry_cache')
    .select('company_domain, linkedin_industry')
    .in('company_domain', unique);

  for (const row of cached || []) {
    if (row.company_domain) map.set(row.company_domain, row.linkedin_industry || '');
  }

  const missing = unique.filter((d) => !map.has(d));
  const apiKey = (liveKey(process.env.GETLEADS_API_KEY) || '').trim();
  const baseUrl = (process.env.GETLEADS_BASE_URL || 'https://app.getleads.io/api/v1').replace(/\/$/, '');
  if (!missing.length || !apiKey) return map;

  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    try {
      const res = await fetch(`${baseUrl}/companies/search`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          domains: chunk,
          limit: chunk.length,
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) continue;
      const json = (await res.json().catch(() => ({}))) as Json;
      const rows: Json[] = Array.isArray(json.data) ? json.data : [];
      const upserts: Array<{ company_domain: string; linkedin_industry: string; raw_industry: string; company_name: string }> = [];
      for (const r of rows) {
        const dom = cleanDomain(r.domain || r.company_domain || r.website);
        if (!dom) continue;
        const main = typeof r.main_industry === 'string' ? r.main_industry.trim() : '';
        const raw = typeof r.company_industry === 'string' ? r.company_industry.trim() : typeof r.industry === 'string' ? r.industry.trim() : '';
        const label = main || raw;
        map.set(dom, label);
        upserts.push({
          company_domain: dom,
          linkedin_industry: label,
          raw_industry: raw,
          company_name: typeof r.name === 'string' ? r.name.trim() : typeof r.company_name === 'string' ? r.company_name.trim() : '',
        });
      }
      if (upserts.length) {
        await admin.from('js_company_industry_cache').upsert(upserts, { onConflict: 'company_domain' });
      }
    } catch {
      // Non-fatal: continue with cached values
    }
  }
  return map;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function sendStandaloneEmail(params: { to: string | string[]; subject: string; html: string }) {
  const apiKey = getResendApiKey();
  if (!apiKey) return { ok: false, skipped: true };
  const from = getResendFromEmail();
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: Array.isArray(params.to) ? params.to : [params.to],
      subject: params.subject,
      html: params.html,
    }),
  });
  return { ok: res.ok };
}

export async function sendWiseAdminAlert(params: {
  referenceCode: string;
  planName: string;
  amountUsd: number;
  buyerEmail: string;
  payerName: string;
  transferId?: string;
}) {
  const admins = (process.env.AUTH_ADMIN_EMAILS || process.env.ADMIN_EMAILS || 'emil@appointmentlyy.com')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://app.appointmentlyy.com').replace(/\/$/, '');
  return sendStandaloneEmail({
    to: admins,
    subject: `[Wise ${params.referenceCode}] $${params.amountUsd} ${params.planName} — ${params.payerName}`,
    html: `<div style="font-family:Inter,sans-serif;max-width:560px;padding:20px;">
      <h2 style="margin:0 0 10px;">New Wise QR Payment (${escapeHtml(params.referenceCode)})</h2>
      <p><strong>Plan:</strong> ${escapeHtml(params.planName)} ($${params.amountUsd} USD)<br/>
      <strong>Buyer Gmail:</strong> ${escapeHtml(params.buyerEmail)}<br/>
      <strong>Wise Sender:</strong> ${escapeHtml(params.payerName)}${
        params.transferId ? `<br/><strong>Transfer ID:</strong> ${escapeHtml(params.transferId)}` : ''
      }</p>
      <a href="${appUrl}/platform/job-signals?tab=payments" style="display:inline-block;background:#D90036;color:#fff;padding:10px 20px;border-radius:99px;text-decoration:none;font-weight:600;">Review Screenshot &amp; Approve &rarr;</a>
    </div>`,
  });
}

export async function sendWiseActivatedEmail(params: { to: string; planName: string; isUnlimited: boolean }) {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://app.appointmentlyy.com').replace(/\/$/, '');
  return sendStandaloneEmail({
    to: params.to,
    subject: `Your Job Signals ${params.planName} access + AI Prompts PDF are ready!`,
    html: `<div style="font-family:Inter,sans-serif;max-width:580px;padding:24px;background:#FAF9F5;">
      <div style="background:#fff;border:1px solid #E7E5E4;border-radius:12px;padding:26px;">
        <div style="font-size:12px;font-weight:700;color:#0E744A;text-transform:uppercase;">Account Activated</div>
        <h1 style="font-size:21px;margin:8px 0;color:#1C1917;">Your ${escapeHtml(params.planName)} plan is live!</h1>
        <p style="font-size:14px;color:#57534D;line-height:1.6;">
          Your Wise payment is verified. You now have 30 days of access to the Job Signals Dashboard${
            params.isUnlimited ? ' (Unlimited Pro — up to 150 enrichments/day & 8 daily Gmail alerts)' : ' (100 credits & 2 Gmail alerts)'
          }, plus your downloadable Cold Outreach AI Prompts PDF.
        </p>
        <a href="${appUrl}/signals" style="display:inline-block;margin-top:16px;background:#D90036;color:#fff;padding:12px 24px;border-radius:99px;text-decoration:none;font-weight:600;font-size:14px;">Open Job Signals Dashboard &rarr;</a>
      </div>
    </div>`,
  });
}

export async function sendGmailSignalDigest(params: {
  to: string;
  watcherName: string;
  postings: Array<{ companyName: string; jobTitle: string; linkedinIndustry: string; jobExcerpt: string }>;
}) {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://app.appointmentlyy.com').replace(/\/$/, '');
  const rows = params.postings
    .slice(0, 6)
    .map(
      (p) => `<tr><td style="padding:12px 0;border-bottom:1px solid #E7E5E4;">
        <div style="font-weight:600;color:#1C1917;">${escapeHtml(p.companyName)}${
          p.linkedinIndustry ? ` <span style="font-size:12px;color:#57534D;background:#F5F5F4;padding:2px 7px;border-radius:99px;">${escapeHtml(p.linkedinIndustry)}</span>` : ''
        }</div>
        <div style="color:#D90036;font-weight:600;font-size:14px;margin-top:2px;">${escapeHtml(p.jobTitle)}</div>
        ${p.jobExcerpt ? `<div style="color:#57534D;font-size:13px;margin-top:4px;">${escapeHtml(p.jobExcerpt.slice(0, 190))}</div>` : ''}
      </td></tr>`,
    )
    .join('');

  return sendStandaloneEmail({
    to: params.to,
    subject: `${params.postings.length} new "${params.watcherName}" hiring signals`,
    html: `<div style="font-family:Inter,sans-serif;max-width:600px;padding:24px;background:#FAF9F5;">
      <div style="background:#fff;border:1px solid #E7E5E4;border-radius:12px;padding:26px;">
        <div style="font-size:12px;font-weight:700;color:#D90036;text-transform:uppercase;">Job Signals Alert</div>
        <h1 style="font-size:21px;margin:8px 0 6px;color:#1C1917;">${params.postings.length} new hiring signals for “${escapeHtml(params.watcherName)}”</h1>
        <table style="width:100%;border-collapse:collapse;">${rows}</table>
        <a href="${appUrl}/signals" style="display:inline-block;margin-top:20px;background:#D90036;color:#fff;padding:12px 24px;border-radius:99px;text-decoration:none;font-weight:600;font-size:14px;">Open Dashboard &amp; Enrich Leads &rarr;</a>
      </div>
    </div>`,
  });
}

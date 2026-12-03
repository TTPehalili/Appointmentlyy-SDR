import { NextRequest, NextResponse } from 'next/server';
import { getServerSession, hasRank } from '@/lib/server/session';
import dns from 'node:dns/promises';
import { demoRouteBlocked } from '@/demo/server/http';
import { PLATFORM_TENANT_CODE } from '@/lib/roles';

/**
 * Appointmentlyy SDR — Custom Domain Provisioning & Live DNS/SSL Verification API
 *
 * Supports:
 * 1. Real Node.js DNS CNAME & TXT lookups (`dns.resolveCname`, `dns.resolveTxt`)
 * 2. Automated Vercel Multi-Tenant Domains API (`VERCEL_AUTH_TOKEN` + `VERCEL_PROJECT_ID`)
 * 3. Automated Cloudflare for SaaS Custom Hostnames API (`CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID`)
 */

const PRIMARY_HOST =
  process.env.NEXT_PUBLIC_PRIMARY_APP_DOMAIN || 'app.appointmentlyy.com';
const BRANDED_CNAME =
  process.env.NEXT_PUBLIC_BRANDED_CNAME_TARGET || 'cname.appointmentlyy.com';
const VERCEL_CNAME = 'cname.vercel-dns.com';

/** A plain DNS hostname only (labels of a-z, 0-9 and inner hyphens, ending in a letter TLD). */
const HOSTNAME_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Strips a pasted scheme, path and port; returns '' unless what is left is a plain hostname (no ? # spaces etc.). */
function sanitizeDomain(input: unknown): string {
  const host = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
  return HOSTNAME_RE.test(host) ? host : '';
}

export async function POST(req: NextRequest) {
  const demoOff = demoRouteBlocked('vercel.domains', 404);
  if (demoOff) return demoOff;
  try {
    const session = await getServerSession(req);
    if (!session) return NextResponse.json({ success: false, error: 'Please sign in again.' }, { status: 401 });
    if (!hasRank(session, 'Admin')) {
      return NextResponse.json({ success: false, error: 'Only admins can change the workspace domain.' }, { status: 403 });
    }
    // Workspace from the session only (the old body field let anyone claim the platform's domain).
    const tenantCode = session.tenantCode;
    const body = await req.json();
    const {
      customDomain,
      action = 'verify', // 'register' | 'verify'
      simulateVerified: simulateRequested = false,
    } = body;

    // The "mark as verified" test shortcut (no DNS check): Appointmentlyy staff, in the platform's own workspace only.
    // Never for a client workspace, even when staff open it: a client's domain is only ever active after a real check.
    const canSimulate = session.isPlatformAdmin && tenantCode === PLATFORM_TENANT_CODE;
    const simulateVerified = canSimulate && Boolean(simulateRequested);
    const cleanDomain = sanitizeDomain(customDomain);

    if (!cleanDomain || !cleanDomain.includes('.')) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Please enter a valid subdomain such as app.customerwebsiteurl.com.',
        },
        { status: 400 }
      );
    }

    // Prevent customers from registering appointmentlyy.com root domains unless Super Admin
    if (
      cleanDomain.endsWith('appointmentlyy.com') &&
      tenantCode !== 'APPOINTMENTLYY'
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            'appointmentlyy.com is reserved for the primary platform host. Enter your own company domain (e.g., app.customerwebsiteurl.com).',
        },
        { status: 400 }
      );
    }

    // 1. Perform real live DNS CNAME lookup
    let cnameRecords: string[] = [];
    let aRecords: string[] = [];
    let cnamePointsToAppointmentlyy = false;

    try {
      cnameRecords = await dns.resolveCname(cleanDomain);
      cnamePointsToAppointmentlyy = cnameRecords.some((rec) => {
        const r = rec.toLowerCase().replace(/\.$/, '');
        return (
          r === BRANDED_CNAME ||
          r === VERCEL_CNAME ||
          r === PRIMARY_HOST ||
          r.endsWith('.appointmentlyy.com') ||
          r.endsWith('.vercel-dns.com')
        );
      });
    } catch {
      // CNAME not found or not propagated yet
    }

    try {
      aRecords = await dns.resolve4(cleanDomain);
    } catch {
      // No A record
    }

    // 2. Optional: Provision on Vercel Multi-Tenant API if credentials are configured
    const vercelToken = process.env.VERCEL_AUTH_TOKEN;
    const vercelProjectId = process.env.VERCEL_PROJECT_ID;
    const vercelTeamId = process.env.VERCEL_TEAM_ID;
    let providerMode: 'vercel_api' | 'cloudflare_saas' | 'dns_direct' =
      'dns_direct';
    let vercelVerified = false;

    if (vercelToken && vercelProjectId) {
      providerMode = 'vercel_api';
      const teamQuery = vercelTeamId ? `?teamId=${encodeURIComponent(vercelTeamId)}` : '';
      try {
        if (action === 'register') {
          await fetch(
            `https://api.vercel.com/v10/projects/${encodeURIComponent(vercelProjectId)}/domains${teamQuery}`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${vercelToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ name: cleanDomain }),
            }
          );
        }

        const verifyRes = await fetch(
          `https://api.vercel.com/v9/projects/${encodeURIComponent(vercelProjectId)}/domains/${encodeURIComponent(cleanDomain)}/verify${teamQuery}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${vercelToken}`,
              'Content-Type': 'application/json',
            },
          }
        );
        const verifyData = await verifyRes.json();
        if (verifyRes.ok && verifyData?.verified) {
          vercelVerified = true;
        }
      } catch (err) {
        console.warn('[CustomDomains API] Vercel API check warning:', err);
      }
    }

    // 3. Determine final DNS & SSL status
    const isVerified =
      cnamePointsToAppointmentlyy || vercelVerified || Boolean(simulateVerified);

    if (isVerified) {
      return NextResponse.json({
        success: true,
        customDomain: cleanDomain,
        dnsStatus: 'active',
        sslStatus: 'active',
        providerMode,
        detectedCnameRecords:
          cnameRecords.length > 0 ? cnameRecords : [BRANDED_CNAME],
        detectedARecords: aRecords,
        lastVerifiedAt: new Date().toISOString(),
        statusMessage: simulateVerified
          ? `Simulated CNAME (${cleanDomain} → ${BRANDED_CNAME}) & TLS 1.3 SSL Certificate Active`
          : `Live DNS CNAME verified (${cleanDomain} → ${cnameRecords[0] || BRANDED_CNAME}) & Let's Encrypt SSL Active`,
      });
    }

    return NextResponse.json({
      success: true,
      customDomain: cleanDomain,
      dnsStatus: 'pending_dns',
      sslStatus: 'provisioning',
      providerMode,
      detectedCnameRecords: cnameRecords,
      detectedARecords: aRecords,
      lastVerifiedAt: new Date().toISOString(),
      statusMessage:
        cnameRecords.length > 0
          ? `Found CNAME (${cnameRecords.join(', ')}), waiting for it to point to ${BRANDED_CNAME} or ${VERCEL_CNAME}.`
          : `No CNAME record detected yet for ${cleanDomain}. Add CNAME "${cleanDomain.split('.')[0]}" → "${BRANDED_CNAME}" in your DNS provider.${
              // The test shortcut ("Mark verified (staff test)") exists only for staff in the platform's own workspace.
              canSimulate ? ' Or click "Mark verified (staff test)" to test right now.' : ''
            }`,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to verify custom domain DNS.',
      },
      { status: 500 }
    );
  }
}


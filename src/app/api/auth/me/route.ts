import { NextRequest, NextResponse } from 'next/server';
import { getServerSession, publicIdentity, clearSessionCookie } from '@/lib/server/session';
import { listWorkspacesFor } from '@/lib/server/tenancy';
import { getTenantStore } from '@/lib/server/tenantStore';
import { tenantLogoMeta } from '@/lib/server/tenantLogos';
import { logoSrc } from '@/lib/tenantLogo';
import { emailSenderFor, sendsAsFor } from '@/lib/server/sendingPolicy';
import { isDemoMode } from '@/lib/demoDeployment';

/**
 * GET /api/auth/me
 * The signed-in user as the server sees them (role, workspace, branding) plus the workspaces they
 * can switch to. 401 clears the cookie: the browser should go to /login.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(req);
  if (!session) {
    const res = NextResponse.json({ success: false, error: 'Not signed in.' }, { status: 401 });
    clearSessionCookie(res);
    return res;
  }
  // The reads are independent: one round trip instead of several in a row. (The logo read is cached and never fails.)
  const [tenants, cred, logo] = await Promise.all([listWorkspacesFor(session.email), getTenantStore().getCredential(session.email), tenantLogoMeta(session.tenantCode)]);
  const workspaces = tenants.map((t) => ({
    code: t.code,
    name: t.name,
    displayName: t.branding.displayName || t.name,
    logoInitials: t.branding.logoInitials || '',
    status: t.status,
  }));
  // Everyone must create a password on first sign-in; the app sends them to /login/set-password until they do.
  // Demo deployment: visitors sign in with the shared demo password; there is no personal password to create.
  const hasPassword = Boolean(cred) || isDemoMode();
  // An owner's email delegate: whose name and address their email goes out under (null for everyone else).
  const sendsAs = await sendsAsFor(session).catch(() => null);
  // Everyone: the name and address their email is shown as coming from (decided like the send; never
  // the platform's own mailbox for a client workspace). If it can't be decided, their own identity.
  const sender = await emailSenderFor(session).catch(() => ({ name: session.name || session.email, address: session.email }));
  return NextResponse.json(
    // logoUrl: the current workspace's logo for the shell's workspace tile (null = its initials).
    { success: true, identity: { ...publicIdentity(session.identity), logoUrl: logo ? logoSrc(logo.version) : null, sendsAs, sender }, workspaces, hasPassword, sendsAs, sender },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

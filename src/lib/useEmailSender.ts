'use client';

import { useServerAuth } from '@/lib/authClient';
import { DEMO_UI } from '@/lib/demoDeployment';
import { useSession } from '@/lib/session';

export interface EmailSenderView {
  /** Display name, or '' while nothing is known yet. */
  name: string;
  /** Address, or '' while nothing is known yet. */
  address: string;
  /** "Name <address>" (or just the name / address when one is missing). */
  from: string;
  /** Set only for an owner's email delegate: whose name and address their email goes out under. */
  sendsAs: { name: string; address: string } | null;
}

/**
 * Who the signed-in person's email is shown as coming from (Inbox, Cold Email, Dialer follow-up,
 * meeting one-pager). The server decides it (GET /api/auth/me `sender`, by the same rules as the
 * send); this only shows it. Until that answer arrives: the person's own name and address, never
 * anyone else's. The demo deployment shows the visitor's own identity (nothing is ever sent there).
 */
export function useEmailSender(): EmailSenderView {
  const { session } = useSession();
  const identity = useServerAuth().identity;
  const sendsAs = identity?.sendsAs ?? null;
  const server = identity?.sender ?? null;
  const ownName = session?.repName || '';
  const ownEmail = session?.email || '';
  const name = sendsAs?.name || (DEMO_UI ? ownName || server?.name : server?.name || ownName) || '';
  const address = sendsAs ? sendsAs.address : (DEMO_UI ? ownEmail : server?.address || ownEmail) || '';
  const from = name && address ? `${name} <${address}>` : name || address;
  return { name, address, from, sendsAs };
}

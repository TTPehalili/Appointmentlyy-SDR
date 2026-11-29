/**
 * Safety switch for outbound email (server-only).
 *
 * Client workspaces can't send yet: until a workspace connects its own mailbox (Google Workspace or
 * its own Resend domain, coming in Admin › Integrations), email would go out from the platform's
 * address under the owner's name. So sending is paused for every workspace except the platform's
 * own (APPOINTMENTLYY, the demo workspace). Drafting, Copilot and copying still work everywhere.
 *
 * The sender is decided here, on the server, from the signed-in person and the workspace's
 * configured sender (RESEND_FROM_EMAIL). A From, Reply-To or sending domain in the request body is
 * ignored, so nobody can send as another address. Every role may send (Reps send the after-call
 * email and Inbox replies).
 */
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { getServerSession, type ServerSession } from '@/lib/server/session';
import { isDemoSession } from '@/lib/demoMode';
import { isDemoMode } from '@/lib/demoDeployment';
import { getResendFromEmail, getResendInboundEmail } from '@/lib/resendConfig';
import { activeDelegation, auditDelegatedSend, type ActiveDelegation } from '@/lib/server/emailDelegation';

export const EMAIL_NOT_CONNECTED_MESSAGE =
  'Sending is paused for this workspace until your email is connected in Admin › Integrations. You can still draft and copy emails.';

/** The signed-in sender, or the response to send back if this request may NOT send email. */
export async function requireSendingSession(req: NextRequest): Promise<{ session: ServerSession } | { blocked: NextResponse }> {
  const session = await getServerSession(req);
  if (!session) {
    return { blocked: NextResponse.json({ error: 'Please sign in again.', message: 'Please sign in again.' }, { status: 401 }) };
  }
  if (isDemoSession(session)) return { session };
  return {
    blocked: NextResponse.json(
      { status: 'error', code: 'EMAIL_NOT_CONNECTED', error: EMAIL_NOT_CONNECTED_MESSAGE, message: EMAIL_NOT_CONNECTED_MESSAGE },
      { status: 409 },
    ),
  };
}

/** Returns a response to send back if this request may NOT send email; null if sending is allowed. */
export async function blockUnconnectedSending(req: NextRequest): Promise<NextResponse | null> {
  const r = await requireSendingSession(req);
  return 'blocked' in r ? r.blocked : null;
}

export interface ServerSender {
  /** "Name <address>", ready for the provider. */
  from: string;
  address: string;
  name: string;
  /** Replies land in the shared inbound mailbox and with the person who sent it. */
  replyTo: string[];
}

const ADDRESS_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;

function parseMailbox(raw: string): { name: string; address: string } {
  const m = raw.match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>\s*$/);
  const address = (m ? m[2] : raw).trim().toLowerCase();
  return { name: (m?.[1] || '').trim(), address };
}

/** A display name that can't break out of the From header. */
const cleanDisplayName = (v: string) => v.replace(/[<>"\\\r\n\t,;]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

/**
 * From and Reply-To for mail sent by this person. The address is the workspace's configured
 * sender, or the person's own address when it is on that sender's (verified) domain; the name is
 * the person's own. Nothing comes from the request.
 */
export function serverSender(session: Pick<ServerSession, 'email' | 'name'>): ServerSender {
  const configured = parseMailbox(getResendFromEmail());
  const domain = configured.address.split('@')[1] || '';
  const own = (session.email || '').trim().toLowerCase();
  const address = domain && ADDRESS_RE.test(own) && own.endsWith(`@${domain}`) ? own : configured.address;
  const fullName = cleanDisplayName(configured.name);
  let name = cleanDisplayName(session.name || '') || fullName || 'Appointmentlyy';
  // The mailbox's own person, known only by a first name taken from their email ("Emil"): sign with
  // the mailbox's full name ("Emil Halili"). Anyone with a different name keeps their own.
  if (address === configured.address && fullName.toLowerCase().startsWith(`${name.toLowerCase()} `)) name = fullName;
  const inbound = getResendInboundEmail();
  const personal = ADDRESS_RE.test(own) ? own : address;
  return { from: `${name} <${address}>`, address, name, replyTo: Array.from(new Set([inbound, personal])) };
}

/**
 * The sender for this request. Normally the signed-in person (serverSender, unchanged). When they
 * are an owner's active email delegate, it is the OWNER's identity, built by the same rule from the
 * owner stored with the delegation: name, address and Reply-To exactly as if the owner were
 * sending. `onBehalf` is then set, and the route must call recordDelegatedSend before it sends.
 */
export async function senderFor(session: ServerSession): Promise<{ sender: ServerSender; onBehalf: ActiveDelegation | null }> {
  const onBehalf = await activeDelegation(session);
  if (!onBehalf) return { sender: serverSender(session), onBehalf: null };
  return { sender: serverSender({ email: onBehalf.ownerEmail, name: onBehalf.ownerName }), onBehalf };
}

/** Who a delegate sends as, for the UI notice (null for everyone else). Server-decided, like the send. */
export async function sendsAsFor(session: ServerSession): Promise<{ name: string; address: string } | null> {
  const { sender, onBehalf } = await senderFor(session);
  return onBehalf ? { name: sender.name, address: sender.address } : null;
}

/**
 * Who this person's email is shown as coming from in the Inbox, Cold Email and Dialer (GET
 * /api/auth/me). Server-decided, by the same rules as the send, for EVERY signed-in person:
 * - an owner's email delegate: the owner (the same value as sendsAsFor);
 * - a workspace that may send (the owner workspace): exactly serverSender's name and address;
 * - a client workspace (sending paused until its own mailbox is connected) and the demo
 *   deployment (nothing is ever sent): the person's own name and address. Nothing goes out under
 *   the platform's configured sender for them, so it is never shown to them either.
 */
export async function emailSenderFor(session: ServerSession): Promise<{ name: string; address: string }> {
  const { sender, onBehalf } = await senderFor(session);
  if (onBehalf) return { name: sender.name, address: sender.address };
  if (isDemoMode() || !isDemoSession(session)) {
    const address = (session.email || '').trim().toLowerCase();
    return { name: cleanDisplayName(session.name || '') || address, address };
  }
  return { name: sender.name, address: sender.address };
}

/**
 * Audit record for a delegate's send ("sent by <delegate> as <owner>", recipients, no content).
 * Written before the message goes out: if it can't be recorded, it isn't sent.
 */
export async function recordDelegatedSend(onBehalf: ActiveDelegation | null, info: { via: string; to: unknown }): Promise<void> {
  if (onBehalf) await auditDelegatedSend(onBehalf, info);
}

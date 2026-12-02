/**
 * Server only. The kickoff: when the owner records Payment 1 (the first build payment) as received and ticks
 * "Send the kickoff email and start the project today", or confirms it later (e.g. when the payment was recorded in
 * Agreements), the confirmation day becomes the project's kickoff date (cards re-dated, target go-live follows), one
 * kickoff email goes to the client contacts (To + Cc), and the owner gets a copy notice.
 *
 * Nothing reaches the client without the owner's confirm click. At most once per payment: the kickoff event is
 * claimed under a unique dedupe key before anything changes, so reloads, retries and double clicks send nothing more.
 */
import { EMAIL_RE } from '@/lib/roles';
import { loadSettings } from '@/lib/server/agreements/core';
import { getClientProjectStore, isCpId } from '@/lib/server/clientProjectStore';
import { liveBoardUrl, taskKey, today } from '@/lib/server/clientProjects/core';
import { addAttachment, CpError, log, mailOwner, patchProject, removeAttachment, safely, sendMail, setStatus, settle, type Ctx } from '@/lib/server/clientProjects/service';
import { looksLikePdf } from '@/lib/server/clientProjects/pdfText';
import { ensureRequests, intakeOn, setPayment, type PaymentInput } from '@/lib/server/clientProjects/intake';
import { projectContract } from '@/lib/server/clientProjects/contract';
import { nowIso } from '@/lib/server/tenantStore';
import { addBusinessDays, fmtDateLong, isDate, onComputedDate, type CpFileMeta, type Project, type Task } from '@/lib/clientProjects/types';
import { buildKickoffEmail, kickoffTimeline, KICKOFF_NEEDS_BD, KICKOFF_NEEDS_MAX, type KickoffEmail } from '@/lib/clientProjects/kickoff';
import { unifiedOf, type CpRequest, type KickoffRecord } from '@/lib/clientProjects/intake';

const store = () => getClientProjectStore();

export interface KickoffPreview {
  subject: string;
  to: string;
  cc: string[];
  text: string;
  startDate: string;
  /** Owner-only warnings shown above the preview (e.g. the board is not shared, so there is no link). */
  warnings: string[];
  /** The kickoff pack PDF that will be attached (the newest PDF on the "Kickoff pack" card), or null. */
  pack: { name: string; size: number } | null;
  /** The "Kickoff pack" card, where the owner uploads the pack (null when the project has no such card). */
  packCardId: string | null;
  /** Cc addresses on another email domain than the client contact (flagged in the preview). */
  outside: string[];
}

/** Storage tag of the kickoff pack file. */
export const KICKOFF_PACK_SOURCE = 'kickoff-pack';

/**
 * The project's kickoff pack: ONE PDF per project, stored as an owner-only file on the SOP "Kickoff pack sent" card
 * with its own source tag. Card files are never planner documents (those have no card): the pack is never AI input,
 * never a signed document, and uploading it never starts a plan draft.
 */
export async function kickoffPack(p: Pick<Project, 'id'>, tasks: Task[]): Promise<{ card: Task | null; file: CpFileMeta | null }> {
  const card = tasks.find((t) => t.sopKey === 'kickoff-pack' && t.type !== 'defect') ?? null;
  if (!card) return { card: null, file: null };
  const files = (await store().listFiles(p.id, 'attachment')).filter((f) => f.taskId === card.id && f.source === KICKOFF_PACK_SOURCE && f.mime === 'application/pdf').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { card, file: files[0] ?? null };
}

/** Upload (or replace) the kickoff pack: PDF only, the card attachment checks (parses as a PDF, size cap); the old one is removed. */
export async function setKickoffPack(p: Project, nameRaw: unknown, bytes: Uint8Array, ctx: Ctx): Promise<CpFileMeta> {
  const s = store();
  const tasks = await s.listTasks(p.id);
  const { card } = await kickoffPack(p, tasks);
  if (!card) throw new CpError(404, 'This project has no “Kickoff pack sent” card, so there is nowhere to keep a kickoff pack.');
  if (!looksLikePdf(bytes)) throw new CpError(400, 'The kickoff pack must be a PDF.');
  const file = await addAttachment(p, card, nameRaw, bytes, ctx, KICKOFF_PACK_SOURCE);
  const old = (await s.listFiles(p.id, 'attachment')).filter((f) => f.taskId === card.id && f.source === KICKOFF_PACK_SOURCE && f.id !== file.id);
  for (const f of old) await removeAttachment(p, card, f, ctx).catch(() => undefined);
  return file;
}

export interface KickoffView {
  /** The kickoff option is offered on this card. */
  eligible: boolean;
  /** Why not (shown as a plain note), when not eligible. */
  reason: string | null;
  /** Already done for this payment (never again). */
  sent: KickoffRecord | null;
  /** Claimed but the record is not written yet (in progress, or interrupted). */
  pending: boolean;
  preview: KickoffPreview | null;
}

/** Test servers only (the route sets it under isLocalTestServer): force a failure right after the claim. */
export interface KickoffTest {
  failAfterClaim?: boolean;
}

export interface KickoffResult {
  already: boolean;
  record: KickoffRecord | null;
}

/** The project's first build payment card: Payment 1 (SOP "first-payment"), else the earliest payment card. */
export function firstPaymentTaskId(tasks: Task[], reqs: CpRequest[]): string | null {
  const pays = reqs.filter((r) => r.kind === 'payment').map((r) => tasks.find((t) => t.id === r.taskId)).filter((t): t is Task => Boolean(t && t.type !== 'defect'));
  const sop = pays.find((t) => t.sopKey === 'first-payment');
  if (sop) return sop.id;
  return pays.sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.num - b.num)[0]?.id ?? null;
}

/** A card's due date once the kickoff moves to `start` (the same rule as patchProject: only computed dates move). */
export function projectedDue(t: Task, oldKickoff: string, start: string): string | null {
  if (t.status === 'done' || t.dueOffsetBd === null || t.type === 'defect' || oldKickoff === start) return t.dueDate;
  return onComputedDate(t.dueDate, oldKickoff, t.dueOffsetBd) ? addBusinessDays(start, t.dueOffsetBd) : t.dueDate;
}

async function loadReq(p: Project, requestId: unknown): Promise<{ req: CpRequest; task: Task; tasks: Task[]; reqs: CpRequest[] }> {
  const s = store();
  const req = isCpId(requestId) ? await s.getRequest(requestId) : null;
  if (!req || req.projectId !== p.id) throw new CpError(404, 'Request not found.');
  const tasks = await s.listTasks(p.id);
  const task = tasks.find((t) => t.id === req.taskId);
  if (!task) throw new CpError(404, 'Card not found.');
  const reqs = await ensureRequests(p, tasks);
  return { req, task, tasks, reqs };
}

async function claimed(p: Project, task: Task): Promise<boolean> {
  const evs = await store().findEvents(p.id, { type: 'intake', taskId: task.id, limit: 500 });
  return evs.some((e) => e.detail?.action === 'kickoff');
}

/** Whether the card offers the kickoff, and why not. */
function eligibility(p: Project, req: CpRequest, task: Task, tasks: Task[], reqs: CpRequest[]): string | null {
  if (req.kind !== 'payment') return 'The kickoff goes with a payment item only.';
  if (!intakeOn(p)) return 'Client Intake is off for this project.';
  if (firstPaymentTaskId(tasks, reqs) !== task.id) return 'No kickoff email for this payment: the kickoff goes with the first build payment (Payment 1) only.';
  if (!p.clientContactEmail || !EMAIL_RE.test(p.clientContactEmail)) return 'No kickoff email: this project has no client contact email. Add it in the project settings, then record the payment.';
  return null;
}

const domainOf = (email: string) => email.split('@')[1]?.toLowerCase() ?? '';
const first = (name: string) => name.trim().split(/\s+/)[0] ?? '';

interface Built {
  email: KickoffEmail;
  to: string;
  cc: string[];
  start: string;
  warnings: string[];
  pack: CpFileMeta | null;
  packCard: Task | null;
}

/** Build the email for a Start Date of today, with the cards' dates as they will be after the kickoff moves. */
async function build(p: Project, task: Task, tasks: Task[], reqs: CpRequest[], pay: { amount: number | null; date: string }, ctx: Ctx): Promise<Built> {
  const start = today();
  const { settings } = await loadSettings().catch(() => ({ settings: null }));
  const contract = await projectContract(tasks, reqs);
  const due = (t: Task) => projectedDue(t, p.kickoffDate, start);
  const gate = (key: string) => {
    const t = tasks.find((x) => x.sopKey === key && x.type !== 'defect');
    return t ? due(t) : null;
  };
  const timeline = kickoffTimeline(start, { readiness: gate('readiness'), goLive: gate('go-live') });
  const weekEnd = addBusinessDays(start, KICKOFF_NEEDS_BD);
  // Items the client has already done are left out: Done cards, and intake steps that are complete or waiting on
  // us (e.g. the agreement once its envelope is signed or completed, a form already submitted).
  const doneByClient = new Set(reqs.filter((r) => ['complete', 'waiting_on_us'].includes(unifiedOf(r)) || ['signed', 'completed', 'deemed', 'received'].includes(r.sysStatus ?? '')).map((r) => r.taskId));
  const needs = tasks
    .filter((t) => t.id !== task.id && t.ownerSide === 'client' && t.type !== 'defect' && t.status !== 'done' && t.clientVisible && !doneByClient.has(t.id))
    .map((t) => ({ t, d: due(t) }))
    .filter((x) => x.d && x.d <= weekEnd)
    .sort((a, b) => (a.d as string).localeCompare(b.d as string) || a.t.num - b.t.num)
    .slice(0, KICKOFF_NEEDS_MAX)
    .map((x) => ({ title: x.t.title, due: x.d }));

  // Recipients: the client contact, then the project's client-side people and the contract's signer and copies.
  const ours = new Set([settings?.ownerEmail, settings?.senderEmail, ...p.people.filter((x) => x.side === 'us').map((x) => x.email)].filter(Boolean).map((x) => (x as string).toLowerCase()));
  const named = new Map<string, string>();
  const add = (email: string | null | undefined, name: string | null | undefined) => {
    const e = (email ?? '').trim().toLowerCase();
    if (!e || !EMAIL_RE.test(e) || ours.has(e)) return;
    if (!named.has(e) || (!named.get(e) && name)) named.set(e, (name ?? '').trim());
  };
  const to = p.clientContactEmail.trim().toLowerCase();
  add(to, p.people.find((x) => x.email.toLowerCase() === to)?.name ?? (contract?.env.recipient.email.toLowerCase() === to ? contract.env.recipient.name : contract?.env.cc.find((c) => c.email.toLowerCase() === to)?.name));
  for (const x of p.people) if (x.side === 'client') add(x.email, x.name);
  if (contract) {
    add(contract.env.recipient.email, contract.env.recipient.name);
    for (const c of contract.env.cc) if (!c.removedAt) add(c.email, c.name);
  }
  const cc = [...named.keys()].filter((e) => e !== to).slice(0, 10);
  const names = [to, ...cc].map((e) => first(named.get(e) ?? '') || null);

  const board = liveBoardUrl(p, ctx.origin);
  const warnings: string[] = [];
  if (!board) warnings.push('The client board is not shared, so the email has no board link. Share the board first if you want the link in it.');
  if (!contract) warnings.push('No proposal-growth-v3 envelope is linked on this project, so the email has no “Next payments” part.');
  const currency = contract?.terms.currency ?? 'USD';
  const { card: packCard, file: pack } = await kickoffPack(p, tasks);
  const email = buildKickoffEmail({
    pack: pack?.name ?? null,
    clientName: p.clientName,
    names,
    payment: { amount: pay.amount, currency, date: pay.date },
    timeline,
    needs,
    boardUrl: board ? `${board}/onboarding` : null,
    nextPayments: (contract?.terms.payments ?? []).filter((x) => x.n > 1 && x.date).map((x) => ({ n: x.n, amount: x.amount, pct: x.pct, date: x.date as string })),
    currency,
    ownerName: settings?.ownerName || settings?.senderName || ctx.ownerName || '',
  });
  return { email, to, cc, start, warnings, pack, packCard };
}

function payOf(req: CpRequest, raw: { amount?: unknown; date?: unknown }): { amount: number | null; date: string } {
  const got = req.state.payment?.received;
  const a = typeof raw.amount === 'number' ? raw.amount : Number(raw.amount);
  return {
    amount: got ? got.amount : Number.isFinite(a) && a > 0 ? Math.round(a * 100) / 100 : null,
    date: got ? got.date : isDate(raw.date) ? (raw.date as string) : today(),
  };
}

/** The owner's preview: whether the kickoff is offered on this card, and the full email (subject, recipients, body). */
export async function kickoffPreview(p0: Project, requestId: unknown, raw: { amount?: unknown; date?: unknown }, ctx: Ctx): Promise<KickoffView> {
  const p = (await store().getProject(p0.id)) ?? p0;
  const { req, task, tasks, reqs } = await loadReq(p, requestId);
  const reason = eligibility(p, req, task, tasks, reqs);
  if (reason) return { eligible: false, reason, sent: null, pending: false, preview: null };
  if (req.state.kickoff) return { eligible: true, reason: null, sent: req.state.kickoff, pending: false, preview: null };
  if (await claimed(p, task)) return { eligible: true, reason: null, sent: null, pending: true, preview: null };
  const b = await build(p, task, tasks, reqs, payOf(req, raw), ctx);
  return { eligible: true, reason: null, sent: null, pending: false, preview: { subject: b.email.subject, to: b.to, cc: b.cc, text: b.email.text, startDate: b.start, warnings: b.warnings, pack: b.pack ? { name: b.pack.name, size: b.pack.size } : null, packCardId: b.packCard?.id ?? null, outside: b.cc.filter((e) => domainOf(e) !== domainOf(b.to)) } };
}

/**
 * Start the project now and send the kickoff email (Payment 1 must be recorded as received). Once per payment: a
 * second call returns { already: true } and changes nothing.
 */
export async function sendKickoff(p0: Project, requestId: unknown, ctx: Ctx, test: KickoffTest = {}): Promise<KickoffResult> {
  if (!ctx.actor.startsWith('owner:')) throw new CpError(403, 'Only the owner starts the project.');
  const s = store();
  const p = (await s.getProject(p0.id)) ?? p0;
  const { req, task, tasks, reqs } = await loadReq(p, requestId);
  const reason = eligibility(p, req, task, tasks, reqs);
  if (reason) throw new CpError(400, reason, { code: 'kickoff_unavailable' });
  if (req.sysStatus !== 'received') throw new CpError(409, 'Record the payment as received first.');
  if (req.state.kickoff) return { already: true, record: req.state.kickoff };
  // CLAIM FIRST: one winner across tabs, retries and server instances.
  const ev = await log(p, task.id, ctx.actor, 'intake', { action: 'kickoff', key: taskKey(p, task), pending: true }, `kickoff|${req.id}`);
  if (!ev) return { already: true, record: (await s.getRequest(req.id))?.state.kickoff ?? null };
  const start = today();
  const by = ctx.actor.slice(6);
  // Security review KO-L1: whatever fails after the claim, the claim is settled, a record is written (so the card is
  // never stuck "in progress") and the owner is told to send the email themselves. Nothing is retried automatically.
  const keepRecord = async (record: KickoffRecord) => {
    for (let i = 0; i < 4; i++) {
      const cur = await s.getRequest(req.id);
      if (!cur) break;
      if (await s.updateRequest(cur.id, { state: { ...cur.state, kickoff: record } }, cur.rev)) break;
    }
  };
  const failed = async (proj: Project, startDate: string, note: string, err: unknown) => {
    console.error('[client-projects kickoff]', err instanceof Error ? err.message : err);
    await safely('kickoff-fail-settle', () => settle(ev, { startDate, emailed: false, note }));
    const record: KickoffRecord = { at: nowIso(), by, startDate, emailed: false, note, to: p.clientContactEmail, cc: [], subject: `${p.clientName}: payment received, your build starts today`, pack: null };
    await safely('kickoff-fail-record', () => keepRecord(record));
    await safely('kickoff-fail-owner', async () => {
      await mailOwner(proj, ctx, `${proj.clientName}: kickoff recorded (email NOT sent)`, [
        startDate === start ? `You confirmed Payment 1 as received. The project Start Date is ${fmtDateLong(start)}; the kickoff date and the cards' due dates follow it.` : 'You confirmed Payment 1 as received, but the kickoff date could not be changed. Set it on the project yourself.',
        `The kickoff email was not sent (${note}). Send it yourself; it will not be sent again from here.`,
      ]);
    });
    return { already: false, record };
  };
  let proj = p;
  try {
    if (p.kickoffDate !== start) proj = await patchProject(p, { kickoffDate: start }, ctx);
  } catch (err) {
    return failed(p, p.kickoffDate, 'kickoff date not changed: error', err);
  }
  let b: Built;
  let out: { emailed: boolean; note: string };
  let packName: string | null;
  try {
    if (test.failAfterClaim) throw new Error('test: forced failure after the claim');
    const after = await s.listTasks(p.id);
    b = await build(proj, task, after, reqs, payOf(req, {}), ctx);
    const packBytes = b.pack ? await s.getFileBytes(b.pack.id) : null;
    const attachments = b.pack && packBytes ? [{ filename: b.pack.name.toLowerCase().endsWith('.pdf') ? b.pack.name : `${b.pack.name}.pdf`, content: packBytes }] : [];
    out = await sendMail(proj, 'cp-client', b.to, b.email.subject, b.email.lines, b.email.cta ?? undefined, 'general', `the client contacts (${1 + b.cc.length})`, b.cc, attachments, { paragraphs: true });
    packName = attachments.length ? (b.pack?.name ?? null) : null;
  } catch (err) {
    return failed(proj, start, 'kickoff email not sent: error', err);
  }
  await settle(ev, { startDate: start, emailed: out.emailed, note: out.note, recipients: 1 + b.cc.length, pack: Boolean(packName) });
  const record: KickoffRecord = { at: nowIso(), by, startDate: start, emailed: out.emailed, note: out.note, to: b.to, cc: b.cc, subject: b.email.subject, pack: packName };
  // The "Kickoff pack sent" card is done once the email with the pack went out.
  if (out.emailed && packName && b.packCard) {
    const card = b.packCard;
    await safely('kickoff-pack-card', async () => {
      const fresh = await s.getTask(card.id);
      if (fresh && fresh.status !== 'done') await setStatus(proj, fresh, 'done', ctx, {}, { because: 'kickoff email with the kickoff pack sent' });
    });
  }
  await keepRecord(record);
  const sent = b;
  await safely('kickoff-owner', async () => {
    await mailOwner(proj, ctx, `${proj.clientName}: kickoff ${out.emailed ? 'email sent' : 'recorded (email NOT sent)'}, the project started ${fmtDateLong(start)}`, [
      `You confirmed Payment 1 as received. The project Start Date is ${fmtDateLong(start)}; the kickoff date and the cards' due dates follow it.`,
      out.emailed ? `The kickoff email went to ${[sent.to, ...sent.cc].join(', ')}.` : `The kickoff email was not sent (${out.note}). Send it yourself; it will not be sent again from here.`,
      packName ? `Attached: ${packName} (the Kickoff pack card is marked Done).` : 'No kickoff pack was attached.',
      `Subject: ${sent.email.subject}`,
      ...sent.email.lines,
    ]);
  });
  return { already: false, record };
}


/**
 * The owner's payment control with the kickoff option. With state 'received' and kickoff: true on Payment 1, the
 * payment is recorded and the kickoff runs in the same click. Not offered on this card: 400 before anything changes.
 */
export async function recordPayment(p: Project, requestId: unknown, raw: PaymentInput & { kickoff?: unknown }, ctx: Ctx, test: KickoffTest = {}): Promise<{ request: CpRequest; kickoff: KickoffResult | null }> {
  const want = raw.state === 'received' && raw.kickoff === true;
  let run = false;
  if (want) {
    const fresh = (await store().getProject(p.id)) ?? p;
    const { req, task, tasks, reqs } = await loadReq(fresh, requestId);
    const reason = eligibility(fresh, req, task, tasks, reqs);
    if (reason) throw new CpError(400, reason, { code: 'kickoff_unavailable' });
    run = !req.state.kickoff && !(await claimed(fresh, task));
  }
  const request = await setPayment(p, requestId, raw, ctx);
  if (!want) return { request, kickoff: null };
  if (!run) return { request, kickoff: { already: true, record: request.state.kickoff ?? null } };
  return { request, kickoff: await sendKickoff(p, requestId, ctx, test) };
}

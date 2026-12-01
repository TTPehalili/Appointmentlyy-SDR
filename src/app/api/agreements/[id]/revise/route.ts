import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/authToken';
import { getAgreementStore, isEnvelopeId } from '@/lib/server/agreementStore';
import { PRIVATE_HEADERS, clientIp, fail, findTemplate, json, metaOf, newCcId, readJson, requireOwner, userAgentOf, validateAccess } from '@/lib/server/agreements/core';
import { AgreementError, newEnvelopeRecord } from '@/lib/server/agreements/service';
import { AI_DEMO_MESSAGE, AI_OFF_MESSAGE, RevisionError, buildRevision, proposeRevision, readAccepted, reviseAiMode } from '@/lib/server/agreements/revise';
import { AGREEMENT_LIMITS, activeCopies, toEnvelopeView, type CcRecipient } from '@/lib/agreements/envelope';
import { REVISE_LIMITS, canRevise } from '@/lib/agreements/revision';
import { PDF_BUSY_RETRY_MESSAGE, isPdfBusy } from '@/lib/server/clientProjects/pdfText';

type Ctx = { params: Promise<{ id: string }> };

/** Asking the AI, then rendering and verifying the revised PDF (a few renders) can take a while. */
export const maxDuration = 180;

/** Owners with a revise step in flight on this server: one at a time (an overlap gets 429). */
const inflight = ((globalThis as unknown as { __appyReviseInflight?: Set<string> }).__appyReviseInflight ??= new Set<string>());

/** GET /api/agreements/:id/revise -> can this envelope be revised, and is the AI on ('live' | 'stub' | 'off' | 'demo'). */
export async function GET(req: NextRequest, ctx: Ctx) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isEnvelopeId(id)) return fail(404, 'Document not found.');
  const e = await getAgreementStore().getEnvelope(id);
  if (!e) return fail(404, 'Document not found.');
  const ai = reviseAiMode();
  return json({ success: true, eligible: canRevise(e), ai, message: ai === 'off' ? AI_OFF_MESSAGE : ai === 'demo' ? AI_DEMO_MESSAGE : null });
}

/**
 * POST /api/agreements/:id/revise   (platform owner only; the envelope itself is never changed)
 *   { mode: 'propose', instruction }                     -> { proposal }  the AI's field and wording changes, screened
 *   { mode: 'preview', instruction, fields, wording }    -> the revised PDF (X-Send-Problems: JSON list, URI-encoded)
 *   { mode: 'create',  instruction, fields, wording }    -> { envelope, sendProblems }  a NEW draft; events on both
 * fields: [{ key, new }]; wording: [{ old, new, checked? }] (checked = the owner ticked "Check"). Everything is checked
 * again on the server from scratch.
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;
  const { id } = await ctx.params;
  if (!isEnvelopeId(id)) return fail(404, 'Document not found.');
  const body = await readJson(req, 256 * 1024);
  if (!body) return fail(400, 'Send the revision as JSON.');
  const mode = String(body.mode || '');
  if (!['propose', 'preview', 'create'].includes(mode)) return fail(400, 'Unknown step.');
  if (typeof body.instruction === 'string' && body.instruction.length > REVISE_LIMITS.instructionMax) return fail(400, `Keep it under ${REVISE_LIMITS.instructionMax} characters.`);
  const limits = { propose: [10, 10 * 60_000], preview: [40, 10 * 60_000], create: [20, 10 * 60_000] } as const;
  const [max, win] = limits[mode as keyof typeof limits];
  if (!rateLimit(`agr-revise-${mode}:${owner.email}`, max, win)) return fail(429, 'Too many tries in a short time. Wait a few minutes.');
  const store = getAgreementStore();
  const e = await store.getEnvelope(id);
  if (!e) return fail(404, 'Document not found.');
  const key = owner.email.toLowerCase();
  if (inflight.has(key)) return fail(429, 'A revision step is still running. Try again in a moment.', { busy: true });
  inflight.add(key);
  try {
    if (mode === 'propose') {
      const proposal = await proposeRevision(e, String(body.instruction ?? ''));
      return json({ success: true, proposal });
    }
    const accepted = readAccepted(body);
    const built = await buildRevision(e, accepted);
    if (mode === 'preview') {
      return new NextResponse(new Uint8Array(built.pdf), {
        status: 200,
        headers: {
          ...PRIVATE_HEADERS,
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'inline; filename="revised-preview.pdf"',
          'X-Content-Type-Options': 'nosniff',
          'X-Send-Problems': encodeURIComponent(JSON.stringify(built.sendProblems)),
        },
      });
    }

    // create: a new draft, same template and recipients; fresh link rules (the old link's dates do not carry over).
    const t = findTemplate(e.templateId)!;
    const access = validateAccess({ requireOtpToView: e.access.requireOtpToView, maxOpens: e.access.maxOpens, downloadDays: e.access.downloadDays });
    if (!access.ok) return fail(400, access.error);
    const now = new Date().toISOString();
    const cc: CcRecipient[] = activeCopies(e.cc).map((c) => ({ id: newCcId(), name: c.name, email: c.email, tokenHash: null, tokenSealed: null, addedAt: now, removedAt: null }));
    const rec = newEnvelopeRecord({
      templateId: t.id,
      title: (t.title(built.values) || t.name).slice(0, AGREEMENT_LIMITS.titleMax),
      fieldValues: built.values,
      recipient: e.recipient,
      cc: cc.length && (await store.ccSupported()) ? cc : [],
      access: access.value,
      templateMeta: metaOf(t, built.values, e.templateMeta?.welcome),
      createdBy: owner.email,
    });
    const created = await store.createEnvelope(rec);
    const meta = { ip: clientIp(req), userAgent: userAgentOf(req) };
    const record = { instruction: accepted.instruction, fields: built.fieldChanges, wording: built.wording, by: owner.email };
    await store.addEvent({ envelopeId: created.id, type: 'created', ...meta, data: { by: owner.email, templateId: t.id, revisedFrom: e.id } });
    await store.addEvent({ envelopeId: created.id, type: 'revised_from', ...meta, data: { from: e.id, fromTitle: e.title, ...record } });
    await store.addEvent({ envelopeId: e.id, type: 'revised_to', ...meta, data: { to: created.id, ...record } });
    return json({ success: true, envelope: toEnvelopeView(created), sendProblems: built.sendProblems, canRevokeOld: ['sent', 'opened', 'expired'].includes(e.status) });
  } catch (err) {
    if (err instanceof RevisionError) return fail(err.status, err.message, { code: err.code });
    if (err instanceof AgreementError) return fail(err.status, err.message);
    if (isPdfBusy(err)) return fail(503, PDF_BUSY_RETRY_MESSAGE, { busy: true });
    console.error('[agreements/:id/revise]', err instanceof Error ? err.message : 'error');
    return fail(500, 'Something went wrong. Try again.');
  } finally {
    inflight.delete(key);
  }
}

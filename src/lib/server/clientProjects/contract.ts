/**
 * Server only. The board follows the contract: when a project's cards are linked to a proposal-growth-v3 envelope
 * (directly, or through a billing statement made from it), the SOP payment cards become Payment 1 / 2 / 3 due on the
 * contract's fixed dates (not offsets from kickoff), with a billing-statement card before each and a "monthly retainer
 * starts" note. Applied once per linked envelope (marker in project settings); projects without v3 are not touched.
 */
import { getAgreementStore } from '@/lib/server/agreementStore';
import type { Envelope } from '@/lib/agreements/envelope';
import { clientNameOf } from '@/lib/server/agreements/core';
import { sameClient } from '@/lib/server/clientProjects/intake';
import { getClientProjectStore } from '@/lib/server/clientProjectStore';
import { blankTask } from '@/lib/server/clientProjects/core';
import { log, type Ctx } from '@/lib/server/clientProjects/service';
import { nowIso } from '@/lib/server/tenantStore';
import { contractCards, contractTermsOf, type ContractTerms } from '@/lib/clientProjects/contract';
import { typeFor, type Project, type Task } from '@/lib/clientProjects/types';
import type { CpRequest } from '@/lib/clientProjects/intake';

const store = () => getClientProjectStore();

const g = globalThis as typeof globalThis & { __cpContractMiss?: Map<string, number> };
/** Linked envelopes that are not a v3 contract, remembered for a minute so a board load does not re-read them. */
const misses = (g.__cpContractMiss ??= new Map());

/** Envelope ids linked on the project's cards, most telling first: Payment 1, the countersign card, then the rest. */
function linkedIds(tasks: Task[], reqs: CpRequest[]): string[] {
  const rank = (r: CpRequest) => {
    const k = tasks.find((t) => t.id === r.taskId)?.sopKey;
    return k === 'first-payment' ? 0 : k === 'countersign' ? 1 : 2;
  };
  return [...new Set(reqs.filter((r) => r.config.envelopeId && (r.kind === 'payment' || r.kind === 'signature')).sort((a, b) => rank(a) - rank(b)).map((r) => r.config.envelopeId as string))];
}

/** The v3 contract behind an envelope: itself, or the proposal a billing statement was made from. */
async function termsFrom(id: string): Promise<{ terms: ContractTerms; env: Envelope } | null> {
  const s = getAgreementStore();
  const e = await s.getEnvelope(id);
  if (!e) return null;
  const own = contractTermsOf(e);
  if (own) return { terms: own, env: e };
  const src0 = e.billing?.sourceEnvelopeId ? await s.getEnvelope(e.billing.sourceEnvelopeId) : null;
  // Security review KO-L2: a billing statement's source proposal counts only when it is for the same client.
  const src = src0 && sameClient(clientNameOf(src0), clientNameOf(e)) ? src0 : null;
  const t = src ? contractTermsOf(src) : null;
  return t && src ? { terms: t, env: src } : null;
}

/** The project's contract (v3 terms and its envelope), from the envelopes linked on its cards; null when there is none. */
export async function projectContract(tasks: Task[], reqs: CpRequest[]): Promise<{ terms: ContractTerms; env: Envelope; linkId: string } | null> {
  for (const id of linkedIds(tasks, reqs)) {
    try {
      const hit = await termsFrom(id);
      if (!hit) continue;
      // Security review KO-L3: a revoked, declined, expired or draft envelope gives no recipients (signer, copies).
      const dead = ['revoked', 'declined', 'expired', 'draft'].includes(hit.env.status);
      const env = dead ? { ...hit.env, recipient: { ...hit.env.recipient, name: '', email: '' }, cc: [] } : hit.env;
      return { terms: hit.terms, env, linkId: id };
    } catch (err) {
      console.error('[client-projects contract]', err instanceof Error ? err.message : err);
    }
  }
  return null;
}

/**
 * Make the payment cards follow the linked v3 contract. Cheap when nothing changed: no envelope is read when the
 * marker already names the linked envelope. Returns true when cards were changed or added.
 */
export async function syncContractCards(p: Project, tasks: Task[], reqs: CpRequest[], ctx: Ctx = { actor: 'system' }): Promise<boolean> {
  const ids = linkedIds(tasks, reqs);
  if (!ids.length) return false;
  if (p.settings?.contract && ids.includes(p.settings.contract.linkId)) return false;
  const now = Date.now();
  if (ids.every((id) => now - (misses.get(id) ?? 0) < 60_000)) return false;
  const found = await projectContract(tasks, reqs);
  if (!found) {
    for (const id of ids) misses.set(id, now);
    if (misses.size > 2000) misses.clear();
    return false;
  }
  const s = store();
  const cards = contractCards(found.terms);
  const changed: string[] = [];
  const fresh: Task[] = [];
  for (const c of cards) {
    const t = tasks.find((x) => x.sopKey === c.sopKey && x.type !== 'defect');
    if (t) {
      await s.updateTask(t.id, { title: c.title, descriptionClient: c.client, notesInternal: c.notes, dueDate: c.dueDate, dueOffsetBd: null });
      changed.push(c.sopKey);
    } else fresh.push(blankTask(p, 0, { type: typeFor(c.side, false), phase: c.phase, title: c.title, descriptionClient: c.client, notesInternal: c.notes, ownerSide: c.side, dueDate: c.dueDate, dueOffsetBd: null, source: 'sop', sopKey: c.sopKey }));
  }
  if (fresh.length) {
    const first = await s.nextTaskNums(p.id, fresh.length);
    const maxSort = Math.max(0, ...tasks.map((t) => t.sort));
    fresh.forEach((t, i) => {
      t.num = first + i;
      t.sort = maxSort + (i + 1) * 10;
    });
    await s.insertTasks(fresh);
  }
  await s.updateProject(p.id, { settings: { ...(p.settings ?? {}), contract: { linkId: found.linkId, envelopeId: found.env.id, appliedAt: nowIso() } } as Project['settings'] });
  await log(p, null, ctx.actor, 'project_updated', { changed: [`payment cards follow the contract (${found.terms.templateId}): ${changed.length} updated, ${fresh.length} added`] });
  return changed.length + fresh.length > 0;
}

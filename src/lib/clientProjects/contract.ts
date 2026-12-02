/**
 * Contract terms the Client Projects board follows (pure: browser and server safe). A proposal-growth-v3 contract has
 * 3 build payments on FIXED calendar dates (payment1-3 Date/Amount) and a monthly fee from `retainerStart`. The project
 * starts on the day the owner confirms in writing that Payment 1 was received. Projects without such a contract keep
 * the SOP's payment cards as they are.
 */
import { addBusinessDays, fmtDateLong, isDate } from '@/lib/clientProjects/types';

export interface ContractPayment {
  n: 1 | 2 | 3;
  date: string | null;
  amount: number | null;
  /** Share of the build fee, e.g. "20%" (derived from the amounts, as the contract prints it). */
  pct: string | null;
}

export interface ContractTerms {
  envelopeId: string;
  templateId: string;
  currency: string;
  buildFee: number | null;
  payments: ContractPayment[];
  retainerStart: string | null;
}

export function parseAmount(raw: unknown): number | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const cleaned = String(raw).replace(/[^0-9.]/g, '');
  if (!cleaned || !/^\d*\.?\d*$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** "USD 2,000" / "USD 2,000.50". */
export function fmtMoney(amount: number, currency = 'USD'): string {
  const s = amount.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 });
  return currency ? `${currency} ${s}` : s;
}

/** The terms of a v3 contract (or any envelope whose fields carry payment1-3 Date and Amount); null otherwise. */
export function contractTermsOf(e: { id: string; templateId: string; fieldValues: Record<string, string> | null | undefined }): ContractTerms | null {
  const v = e.fieldValues ?? {};
  const has3 = [1, 2, 3].every((n) => isDate(v[`payment${n}Date`]) && parseAmount(v[`payment${n}Amount`]) !== null);
  if (!e.templateId.startsWith('proposal-growth-v3') && !has3) return null;
  const amounts = [1, 2, 3].map((n) => parseAmount(v[`payment${n}Amount`]));
  const buildFee = parseAmount(v.buildFee) ?? (amounts.every((a) => a !== null) ? (amounts as number[]).reduce((a, b) => a + b, 0) : null);
  const payments = ([1, 2, 3] as const).map((n, i): ContractPayment => {
    const amount = amounts[i];
    return { n, date: isDate(v[`payment${n}Date`]) ? v[`payment${n}Date`] : null, amount, pct: amount !== null && buildFee ? `${+((amount / buildFee) * 100).toFixed(1)}%` : null };
  });
  if (!payments.some((p) => p.date)) return null;
  return { envelopeId: e.id, templateId: e.templateId, currency: 'USD', buildFee, payments, retainerStart: isDate(v.retainerStart) ? v.retainerStart : null };
}

/** Billing statements go out this many Business Days before each payment date. */
export const BILLING_LEAD_BD = 3;

export interface ContractCard {
  sopKey: string;
  side: 'us' | 'client';
  phase: 'before_kickoff' | 'week_1' | 'week_2' | 'week_3' | 'after_go_live';
  title: string;
  client: string;
  notes: string;
  dueDate: string;
}

const PAY_KEYS = { 1: ['billing-1', 'first-payment'], 2: ['billing-2', 'second-payment'], 3: ['billing-3', 'third-payment'] } as const;
const ORD = { 1: '1st', 2: '2nd', 3: '3rd' } as const;

/** The payment cards (and the retainer note) a contract asks for, due on its fixed dates. */
export function contractCards(t: ContractTerms): ContractCard[] {
  const out: ContractCard[] = [];
  for (const p of t.payments) {
    if (!p.date) continue;
    const [billKey, payKey] = PAY_KEYS[p.n];
    const money = p.amount !== null ? fmtMoney(p.amount, t.currency) : 'the amount in the agreement';
    const share = [p.pct, p.n === 3 ? 'full payment' : ''].filter(Boolean).join(', ');
    const phase = p.n === 1 ? 'before_kickoff' : 'after_go_live';
    out.push({
      sopKey: billKey,
      side: 'us',
      phase,
      title: `Billing statement #${p.n} sent (Payment ${p.n}${p.pct ? `, ${p.pct}` : ''})`,
      client: `We send the billing statement for Payment ${p.n} (${money}), due ${fmtDateLong(p.date)}.`,
      notes: `Contract: ${ORD[p.n]} payment on a fixed date. Send through the Agreements tool ${BILLING_LEAD_BD} business days before it is due. Issue the BIR invoice after the payment lands.`,
      dueDate: addBusinessDays(p.date, -BILLING_LEAD_BD),
    });
    out.push({
      sopKey: payKey,
      side: 'client',
      phase,
      title: `Pay Payment ${p.n}${share ? ` (${share})` : ''}: ${money}`,
      client:
        p.n === 1
          ? `Due ${fmtDateLong(p.date)}. The project starts on the day we confirm in writing that this payment is received.`
          : `Due ${fmtDateLong(p.date)}. This is a fixed date in the agreement: it does not move with the start date, UAT or go-live.`,
      notes: p.n === 1 ? 'Kickoff only after the payment lands. Recording it as received offers the kickoff email (start date = the day you confirm).' : 'Fixed contract date. Evidence: payment receipt.',
      dueDate: p.date,
    });
  }
  if (t.retainerStart)
    out.push({
      sopKey: 'retainer-start',
      side: 'us',
      phase: 'after_go_live',
      title: `Monthly retainer starts ${fmtDateLong(t.retainerStart)}`,
      client: `The monthly fee is billed monthly from ${fmtDateLong(t.retainerStart)}, as the agreement says.`,
      notes: 'Contract field retainerStart (a fixed date, not go-live).',
      dueDate: t.retainerStart,
    });
  return out;
}

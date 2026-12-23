'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, Upload, X } from 'lucide-react';
import { PLANS } from '@/lib/plans';
import { CurrencySwitcher, useCurrency } from '@/components/CurrencyProvider';

interface Props {
  open: boolean;
  onClose: () => void;
  onSubmitted: () => void;
}

export function WiseUpgradeModal({ open, onClose, onSubmitted }: Props) {
  const { currency, formatPrice } = useCurrency();
  const [plan, setPlan] = useState<'starter_39' | 'unlimited_50'>('unlimited_50');
  const [refCode] = useState(() => `SIG-${Math.floor(1000 + Math.random() * 9000)}`);
  const [copied, setCopied] = useState(false);
  const [payerName, setPayerName] = useState('');
  const [transferId, setTransferId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;
  const cfg = PLANS[plan];
  const starterPrice = formatPrice(PLANS.starter_39.priceUsd);
  const proPrice = formatPrice(PLANS.unlimited_50.priceUsd);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!payerName.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      const fd = new FormData();
      fd.set('plan', plan);
      fd.set('referenceCode', refCode);
      fd.set('payerName', payerName.trim());
      fd.set('transferId', transferId.trim());
      if (file) fd.set('receipt', file);

      const res = await fetch('/api/payments/submit', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not submit payment.');
      } else {
        setDone(true);
        onSubmitted();
      }
    } catch {
      setError('Network error submitting receipt.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-stone-900">Activate via Wise QR</h2>
            <p className="mt-1 text-sm text-stone-600">
              Choose your 30-day plan, scan Wise QR, paste your reference code, and upload your receipt screenshot.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <CurrencySwitcher compact className="h-8" />
            <button type="button" onClick={onClose} className="rounded-full p-2 text-stone-500 hover:bg-stone-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {currency !== 'USD' && (
          <p className="mt-2.5 text-xs text-stone-500">
            Showing approx. local prices in {currency} — billed in USD via Wise.
          </p>
        )}

        {/* Plan Selector */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setPlan('starter_39')}
            className={`rounded-xl border p-4 text-left transition ${
              plan === 'starter_39' ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900' : 'border-stone-200 hover:border-stone-300'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-stone-900">Starter — {starterPrice}</span>
              {currency !== 'USD' && (
                <span className="text-[11px] font-medium text-stone-500">${PLANS.starter_39.priceUsd} USD</span>
              )}
            </div>
            <div className="mt-1 text-xs text-stone-600">100 credits · 2 Gmail alerts (48h) · Core PDF</div>
          </button>
          <button
            type="button"
            onClick={() => setPlan('unlimited_50')}
            className={`rounded-xl border p-4 text-left transition ${
              plan === 'unlimited_50' ? 'border-[#D90036] bg-rose-50/50 ring-1 ring-[#D90036]' : 'border-stone-200 hover:border-stone-300'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-stone-900">Unlimited Pro — {proPrice}</span>
              <span className="rounded-full bg-[#D90036] px-2 py-0.5 text-[10px] font-semibold text-white">Most Popular</span>
            </div>
            {currency !== 'USD' && (
              <div className="mt-0.5 text-[11px] font-medium text-stone-500">Billed as ${PLANS.unlimited_50.priceUsd} USD</div>
            )}
            <div className="mt-1 text-xs text-stone-700">Unlimited* (150/day) · 8 daily Gmail alerts · Copy for AI · Complete PDF</div>
          </button>
        </div>

        {done ? (
          <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-700" />
              <div className="text-sm text-emerald-900">
                <strong>Receipt submitted ({refCode})!</strong> We’ve been notified and will verify your Wise transfer
                shortly. Once approved, your dashboard &amp; Cold Outreach AI Prompts PDF unlock automatically.
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 rounded-full bg-stone-900 px-5 py-2 text-xs font-semibold text-white"
            >
              Back to Dashboard
            </button>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-[200px_1fr]">
            <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-stone-50 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/wise-qr.png" alt="Wise QR Code" className="h-40 w-40 rounded-lg bg-white object-contain p-1.5" />
              <div className="mt-2.5 text-center text-xs font-bold text-stone-900">
                Send ${cfg.priceUsd}.00 USD
                {currency !== 'USD' && (
                  <div className="mt-0.5 text-[11px] font-normal text-stone-500">
                    ≈ {formatPrice(cfg.priceUsd)} {currency}
                  </div>
                )}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
                <div className="text-[11px] font-medium text-stone-600">Paste this Reference Code in Wise:</div>
                <div className="mt-1 flex items-center justify-between">
                  <code className="text-base font-bold text-stone-900">{refCode}</code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(refCode);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-800"
                  >
                    <Copy className="h-3 w-3" />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700">Wise Sender Name *</label>
                <input
                  type="text"
                  required
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Full name on your Wise account"
                  className="mt-1 h-10 w-full rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-stone-900"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-stone-700">Transfer ID (optional)</label>
                  <input
                    type="text"
                    value={transferId}
                    onChange={(e) => setTransferId(e.target.value)}
                    placeholder="e.g. #12345678"
                    className="mt-1 h-10 w-full rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700">Payment Screenshot *</label>
                  <label className="mt-1 flex h-10 cursor-pointer items-center gap-2 truncate rounded-lg border border-dashed border-stone-300 bg-stone-50 px-3 text-xs font-medium text-stone-700 hover:bg-stone-100">
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{file ? file.name : 'Upload PNG / JPG'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="sr-only"
                      onChange={(e) => setFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              {error && <p className="text-xs font-medium text-red-600">{error}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="h-11 w-full rounded-full bg-[#D90036] text-sm font-semibold text-white transition hover:bg-[#B3002C] disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : `Submit $${cfg.priceUsd} Wise Payment`}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

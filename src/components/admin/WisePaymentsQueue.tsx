'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw, XCircle } from 'lucide-react';

interface PaymentRow {
  id: string;
  plan: 'starter_39' | 'unlimited_50';
  amount_usd: number;
  reference_code: string;
  payer_name: string;
  transfer_id: string;
  status: 'pending' | 'approved' | 'rejected';
  receiptUrl: string;
  created_at: string;
  js_profiles?: { email?: string; notify_email?: string };
}

export function WisePaymentsQueue() {
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/signals/admin/payments');
    const data = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok || !data.ok) setError(data.error || 'Could not load Wise payments.');
    else {
      setError('');
      setRows(data.requests || []);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const act = async (requestId: string, action: 'approve' | 'reject') => {
    setBusyId(requestId);
    const res = await fetch('/api/signals/admin/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, action }),
    });
    const data = await res.json().catch(() => ({}));
    setBusyId(null);
    if (!res.ok || !data.ok) setError(data.error || 'Action failed.');
    else load();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-fg-primary">VA &amp; Freelancer Wise QR Payments</h2>
          <p className="text-xs text-fg-muted">
            Verify incoming Wise transfers (amount + reference code) before clicking Approve to unlock their plan &amp; AI Prompts PDF.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 text-xs font-semibold text-fg-primary hover:bg-surface-hover"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      {loading ? (
        <div className="text-sm text-fg-muted">Loading Wise submissions...</div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-default bg-surface p-8 text-center text-sm text-fg-muted">
          No Wise QR payment submissions yet.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <div key={r.id} className="grid gap-4 rounded-xl border border-border-default bg-surface p-4 sm:grid-cols-[170px_1fr]">
              <div className="flex items-center justify-center rounded-lg border border-border-default bg-surface-subtle p-2">
                {r.receiptUrl ? (
                  <a href={r.receiptUrl} target="_blank" rel="noreferrer" className="text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.receiptUrl} alt="Wise Receipt" className="h-32 w-full rounded object-cover" />
                    <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-fg-muted hover:text-fg-primary">
                      Full screenshot <ExternalLink className="h-3 w-3" />
                    </span>
                  </a>
                ) : (
                  <span className="text-xs text-fg-muted">No screenshot</span>
                )}
              </div>

              <div className="flex flex-col justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="rounded bg-stone-900 px-2 py-0.5 text-xs font-bold text-white">{r.reference_code}</code>
                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-[#D90036]">
                      ${r.amount_usd} · {r.plan === 'unlimited_50' ? 'Unlimited Pro' : 'Starter'}
                    </span>
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                      {r.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="mt-2 space-y-0.5 text-sm text-fg-primary">
                    <div><strong>Buyer Gmail:</strong> {r.js_profiles?.email || '—'}</div>
                    <div><strong>Wise Sender:</strong> {r.payer_name}</div>
                    {r.transfer_id && <div><strong>Transfer ID:</strong> {r.transfer_id}</div>}
                  </div>
                </div>

                {r.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => act(r.id, 'approve')}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Activate + Email PDF
                    </button>
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => act(r.id, 'reject')}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-default px-3 text-xs font-semibold text-fg-muted hover:text-rose-600"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

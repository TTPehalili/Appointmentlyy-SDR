'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, ExternalLink, XCircle } from 'lucide-react';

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
  js_profiles?: { email?: string; notify_email?: string; full_name?: string };
}

export default function AdminPaymentsPage() {
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/payments');
    const data = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok || !data.ok) {
      setError(data.error || 'Could not load Wise payment queue.');
    } else {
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
    const res = await fetch('/api/admin/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, action }),
    });
    const data = await res.json().catch(() => ({}));
    setBusyId(null);
    if (!res.ok || !data.ok) {
      setError(data.error || 'Action failed.');
    } else {
      load();
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-900">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
            </Link>
            <h1 className="mt-2 text-2xl font-bold text-stone-900">Wise QR Payment Verification Queue</h1>
            <p className="mt-1 text-sm text-stone-600">
              Verify the incoming transfer amount + reference code in your Wise app before clicking Approve.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            className="rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
          >
            Refresh
          </button>
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-8 text-sm text-stone-500">Loading payment submissions...</div>
        ) : rows.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
            No Wise payment submissions yet.
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {rows.map((r) => (
              <div key={r.id} className="grid gap-5 rounded-2xl border border-stone-200 bg-white p-5 sm:grid-cols-[180px_1fr]">
                <div className="flex flex-col items-center justify-center rounded-xl border border-stone-200 bg-stone-50 p-2">
                  {r.receiptUrl ? (
                    <a href={r.receiptUrl} target="_blank" rel="noreferrer" className="group block text-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={r.receiptUrl} alt="Wise Receipt" className="h-36 w-full rounded-lg object-cover" />
                      <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600 group-hover:text-stone-900">
                        Open full screenshot <ExternalLink className="h-3 w-3" />
                      </span>
                    </a>
                  ) : (
                    <span className="text-xs text-stone-400">No screenshot uploaded</span>
                  )}
                </div>

                <div className="flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded bg-stone-900 px-2.5 py-0.5 text-sm font-bold text-white">
                        {r.reference_code}
                      </code>
                      <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-[#D90036]">
                        ${r.amount_usd} · {r.plan === 'unlimited_50' ? 'Unlimited Pro' : 'Starter'}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          r.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.status === 'rejected'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {r.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="mt-3 grid gap-1 text-sm text-stone-700">
                      <div>
                        <strong>Buyer Gmail:</strong> {r.js_profiles?.email || '—'}
                      </div>
                      <div>
                        <strong>Wise Sender Name:</strong> {r.payer_name}
                      </div>
                      {r.transfer_id && (
                        <div>
                          <strong>Transfer ID:</strong> {r.transfer_id}
                        </div>
                      )}
                      <div className="text-xs text-stone-400">
                        Submitted: {new Date(r.created_at).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {r.status === 'pending' && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => act(r.id, 'approve')}
                        className="inline-flex h-10 items-center gap-1.5 rounded-full bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve &amp; Activate + Email PDF
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => act(r.id, 'reject')}
                        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-stone-300 px-4 text-xs font-semibold text-stone-700 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

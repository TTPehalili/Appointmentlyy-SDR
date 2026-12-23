'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { ClientOnly } from '@/components/shell/ClientOnly';
import { Skeleton } from '@/components/ui';
import JobRadarManager from '@/components/admin/JobRadarManager';
import { WisePaymentsQueue } from '@/components/admin/WisePaymentsQueue';

export default function Page() {
  const [view, setView] = useState<'radar' | 'payments'>('radar');

  return (
    <div className="space-y-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default bg-surface px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView('radar')}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition ${
              view === 'radar' ? 'bg-brand text-white' : 'text-fg-muted hover:bg-surface-hover'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Job Signals Radar
          </button>
          <button
            type="button"
            onClick={() => setView('payments')}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition ${
              view === 'payments' ? 'bg-brand text-white' : 'text-fg-muted hover:bg-surface-hover'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            VA &amp; Freelancer Wise QR Payments
          </button>
        </div>

        <Link
          href="/signals"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3.5 text-xs font-semibold text-fg-primary transition hover:bg-surface-hover"
        >
          Preview Buyer View (/signals)
        </Link>
      </div>

      {/* Browser-only, as before: this tool used to render only after an Admin tab click. */}
      <ClientOnly fallback={<Skeleton className="h-64 w-full" />}>
        {view === 'radar' ? <JobRadarManager /> : <WisePaymentsQueue />}
      </ClientOnly>
    </div>
  );
}

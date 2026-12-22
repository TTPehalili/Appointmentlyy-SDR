'use client';

import { ExternalLink, ShieldCheck, Sparkles } from 'lucide-react';
import { ClientOnly } from '@/components/shell/ClientOnly';
import { Skeleton } from '@/components/ui';
import JobRadarManager from '@/components/admin/JobRadarManager';

const STANDALONE_URL = (
  process.env.NEXT_PUBLIC_STANDALONE_SIGNALS_URL ||
  'https://appointmentlyy-sdr-production.up.railway.app'
).replace(/\/$/, '');

export default function Page() {
  return (
    <div className="space-y-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default bg-surface px-4 py-3 shadow-xs">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-subtle text-brand-text">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <div className="text-sm font-semibold text-fg-primary">
              VA &amp; Freelancer Standalone Signals
            </div>
            <div className="text-xs text-fg-muted">
              Manage the standalone $39 / $50 Job Signals app and verify incoming Wise QR payments.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`${STANDALONE_URL}/dashboard`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3.5 text-xs font-semibold text-fg-primary transition hover:bg-surface-hover"
          >
            Open Standalone App
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href={`${STANDALONE_URL}/admin/payments`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-white transition hover:opacity-90"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Wise QR Payments Queue
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Browser-only, as before: this tool used to render only after an Admin tab click. */}
      <ClientOnly fallback={<Skeleton className="h-64 w-full" />}>
        <JobRadarManager />
      </ClientOnly>
    </div>
  );
}

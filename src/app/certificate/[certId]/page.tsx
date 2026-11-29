'use client';

import React, { useCallback, useEffect, useState, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Printer, ArrowLeft, ShieldCheck, SearchX, AlertTriangle } from 'lucide-react';
import { Button, EmptyState, Skeleton, buttonClasses } from '@/components/ui';
import { formatIssueDate, type PublicCertificate } from '@/lib/certificates';
import { useSession } from '@/lib/session';

type View =
  | { state: 'loading' }
  | { state: 'found'; cert: PublicCertificate }
  | { state: 'not-found' }
  | { state: 'error'; message: string };

/** The certificate record for this link (public check; the viewer never changes what it shows). */
function useCertificate(certId: string): [View, () => void] {
  const [view, setView] = useState<View>({ state: 'loading' });
  const load = useCallback(async () => {
    setView({ state: 'loading' });
    try {
      const res = await fetch(`/api/certificates/verify/${encodeURIComponent(certId)}`, { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as { certificate?: PublicCertificate; error?: string };
      if (res.ok && data.certificate) setView({ state: 'found', cert: data.certificate });
      else if (res.status === 404) setView({ state: 'not-found' });
      else setView({ state: 'error', message: data.error || 'This certificate cannot be checked right now. Please try again later.' });
    } catch {
      setView({ state: 'error', message: 'This certificate cannot be checked right now. Please try again later.' });
    }
  }, [certId]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  return [view, load];
}

function CertificateContent() {
  const params = useParams();
  const certId = String(params?.certId ?? '');
  const { isAuthenticated, email } = useSession();
  const signedIn = Boolean(isAuthenticated && email);
  const [view, reload] = useCertificate(certId);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-app font-sans antialiased text-fg flex flex-col items-center py-10 px-4">
      {/* Top controls bar (hidden during print) */}
      <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-3 mb-6 no-print">
        {signedIn ? (
          <Link href="/certification" className={buttonClasses('ghost', 'md', 'min-w-0 shrink')}>
            <ArrowLeft aria-hidden />
            <span className="sm:hidden">Back</span>
            <span className="hidden sm:inline">Back to certification</span>
          </Link>
        ) : (
          <span />
        )}

        {view.state === 'found' && (
          <Button variant="brand" onClick={handlePrint} icon={<Printer aria-hidden />} className="ml-auto shrink-0">
            <span className="sm:hidden">Print or save</span>
            <span className="hidden sm:inline">Print or save as PDF</span>
          </Button>
        )}
      </div>

      {view.state === 'not-found' && (
        <div className="w-full max-w-4xl rounded-xl border border-line bg-surface shadow-xs">
          <EmptyState
            icon={<SearchX />}
            title="Certificate not found"
            description="There is no certificate with this ID. Check the link you were sent."
          />
        </div>
      )}

      {view.state === 'error' && (
        <div className="w-full max-w-4xl rounded-xl border border-line bg-surface shadow-xs">
          <EmptyState
            icon={<AlertTriangle />}
            title="Certificate not checked"
            description={view.message}
            action={
              <Button variant="secondary" onClick={reload}>
                Try again
              </Button>
            }
          />
        </div>
      )}

      {view.state === 'loading' && (
        <div className="w-full max-w-4xl bg-surface border border-line rounded-xl p-6 sm:p-12 shadow-xs flex flex-col gap-6 min-h-[640px]" aria-busy="true">
          <span className="sr-only">Loading certificate...</span>
          <Skeleton className="mx-auto h-4 w-48" />
          <Skeleton className="mx-auto h-10 w-2/3" />
          <Skeleton className="mx-auto h-12 w-1/2" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {view.state === 'found' && <CertificateCanvas cert={view.cert} />}
    </div>
  );
}

function CertificateCanvas({ cert }: { cert: PublicCertificate }) {
  return (
    <div className="w-full max-w-4xl bg-surface border border-line rounded-xl p-6 sm:p-12 shadow-xs relative overflow-hidden flex flex-col justify-between min-h-[640px]">

      {/* Inner frame */}
      <div className="absolute inset-3 border border-line rounded-lg pointer-events-none" />
      <div className="absolute top-0 left-12 right-12 h-1 rounded-b-sm bg-brand-500 pointer-events-none" />

      {/* Certificate header */}
      <div className="text-center relative z-10 pt-4">
        <p className="text-small text-fg-tertiary mb-4">
          Appointmentlyy sales enablement
        </p>

        <h1 className="text-display text-fg">
          Certificate of sales mastery
        </h1>
        <p className="text-body text-fg-secondary mt-2">
          Awarded to
        </p>
      </div>

      {/* Candidate name */}
      <div className="text-center my-6 relative z-10">
        <h2 className="text-[32px] leading-[40px] sm:text-[40px] sm:leading-[48px] font-semibold tracking-tight text-fg break-words">
          {cert.repName}
        </h2>
        <div className="mx-auto mt-4 h-0.5 w-24 rounded-full bg-brand-500" aria-hidden />
        <p className="text-body text-fg-secondary mt-6 max-w-2xl mx-auto">
          For showing strong skill in the <strong className="font-medium text-fg">{cert.trackName}</strong>, with a score of <strong className="font-medium text-fg tabular-nums">{cert.score}%</strong>.
        </p>
      </div>

      {/* Certificate details */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 my-6 pt-6 border-t border-line relative z-10 text-center">
        <div>
          <span className="text-caption text-fg-tertiary block">
            Campaign track
          </span>
          <span className="text-body-strong text-fg mt-1 block break-words">
            {cert.campaignName}
          </span>
        </div>

        <div>
          <span className="text-caption text-fg-tertiary block">
            Score
          </span>
          <span className="text-h2 tabular-nums text-success-fg mt-0.5 block">
            {cert.score}%
          </span>
        </div>

        <div>
          <span className="text-caption text-fg-tertiary block">
            Issue date
          </span>
          <span className="text-body-strong tabular-nums text-fg mt-1 block">
            {formatIssueDate(cert.issuedAt)}
          </span>
        </div>
      </div>

      {/* Signatures and verification */}
      <div className="pt-6 border-t border-line grid grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-0 items-end relative z-10">
        {/* Issuer (no personal signature) */}
        <div className="text-center sm:text-left">
          <div className="text-h3 text-fg pb-1 border-b border-line-strong inline-block sm:pr-6">
            {cert.issuer}
          </div>
          <span className="text-caption text-fg-tertiary block mt-1">
            Issued by
          </span>
        </div>

        {/* Verification seal */}
        <div className="flex flex-col items-center justify-center min-w-0">
          <div className="size-14 rounded-full border border-line-strong bg-subtle flex items-center justify-center mb-2">
            <ShieldCheck className="size-7 text-brand-text" aria-hidden />
          </div>
          <span className="text-caption text-fg-tertiary text-center break-all">
            ID <span className="font-mono text-fg-secondary">{cert.certificateId}</span>
          </span>
          <span className="text-[10px] text-fg-tertiary">
            Hash <span className="font-mono">{cert.verificationHash}</span>
          </span>
        </div>

        {/* Keeps the seal centred */}
        <div aria-hidden className="hidden sm:block" />
      </div>
    </div>
  );
}

export default function CertificateViewPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-small text-fg-secondary">Loading certificate...</div>}>
      <CertificateContent />
    </Suspense>
  );
}

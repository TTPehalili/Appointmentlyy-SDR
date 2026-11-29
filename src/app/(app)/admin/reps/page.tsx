'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Award } from 'lucide-react';
import { Button, buttonClasses, EmptyState, InlineError, PageHeader, SearchInput, Skeleton } from '@/components/ui';
import { IssueCertificateDialog } from '@/components/admin/IssueCertificateDialog';
import { apiJson } from '@/lib/authClient';
import { useSession } from '@/lib/session';
import { parseRole, ROLE_RANK } from '@/lib/roles';
import { CERT_PASS_MARK, formatIssueDate, type CertificateListRow } from '@/lib/certificates';

/** Admin › Certification: the certificates issued in this workspace (GET /api/certificates), never sample reps. */
export default function AdminRepsPage() {
  const [rows, setRows] = useState<CertificateListRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [issueOpen, setIssueOpen] = useState(false);
  const { role } = useSession();
  // The issue API checks the rank again on the server; this only decides whether to show the button.
  const parsedRole = parseRole(role);
  const canIssue = parsedRole ? ROLE_RANK[parsedRole] >= ROLE_RANK.Supervisor : false;
  const issueButton = canIssue ? (
    <Button variant="brand" onClick={() => setIssueOpen(true)} icon={<Award aria-hidden />}>
      Issue certificate
    </Button>
  ) : undefined;

  const load = useCallback(async () => {
    const res = await apiJson<{ certificates: CertificateListRow[] }>('/api/certificates');
    setError(null);
    if (!res.success) {
      setError(res.error || 'Could not load certificates.');
      return;
    }
    setRows(res.certificates || []);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const reps = rows ?? [];
  const q = searchTerm.trim().toLowerCase();
  const filtered = q ? reps.filter((r) => `${r.repName} ${r.campaignName}`.toLowerCase().includes(q)) : reps;

  return (
    <div className="px-4 py-6 md:px-8">
      <PageHeader
        title="Certification"
        count={rows ? reps.length : undefined}
        description="Certificates issued in this workspace. Each one opens its own certificate page."
        primaryAction={issueButton}
      />
      <IssueCertificateDialog open={issueOpen} onClose={() => setIssueOpen(false)} onIssued={load} />

      <div className="flex flex-col gap-4">
        {error ? (
          <InlineError message={error} onRetry={load} />
        ) : rows === null ? (
          <Skeleton className="h-40 w-full" />
        ) : reps.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface shadow-xs">
            <EmptyState
              icon={<Award />}
              title="No certificates yet"
              description="Reps submit their answers in Certification. Issue a certificate when a rep is ready, and it appears here."
              action={
                canIssue ? (
                  <Button variant="secondary" size="sm" onClick={() => setIssueOpen(true)}>
                    Issue certificate
                  </Button>
                ) : (
                  <Link href="/certification" className={buttonClasses('secondary', 'sm')}>
                    Open certification
                  </Link>
                )
              }
            />
          </div>
        ) : (
          <>
            <div className="w-full sm:max-w-md">
              <SearchInput
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by rep or campaign"
                aria-label="Search certificates"
              />
            </div>
            <div className="rounded-lg border border-line bg-surface shadow-xs overflow-x-auto">
              <table className="w-full border-collapse text-left text-body tabular-nums">
                <thead>
                  <tr className="h-9 bg-subtle">
                    <th scope="col" className="px-4 text-caption font-medium text-fg-tertiary">Rep</th>
                    <th scope="col" className="px-4 text-caption font-medium text-fg-tertiary">Campaign</th>
                    <th scope="col" className="px-4 text-caption font-medium text-fg-tertiary text-right">Score</th>
                    <th scope="col" className="px-4 text-caption font-medium text-fg-tertiary">Issued</th>
                    <th scope="col" className="px-4 text-caption font-medium text-fg-tertiary text-right"><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => (
                    <tr key={c.certificateId} className="border-t border-line transition-colors duration-150 hover:bg-subtle">
                      <td className="px-4 py-2.5">
                        <div className="text-body-strong text-fg">{c.repName}</div>
                        <div className="text-small text-fg-tertiary font-mono">{c.certificateId}</div>
                      </td>
                      <td className="px-4 py-2.5 text-fg">{c.campaignName}</td>
                      <td className="px-4 py-2.5 text-right">
                        <span className={c.score >= CERT_PASS_MARK ? 'text-success-fg' : 'text-warning-fg'}>{c.score}%</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="text-fg whitespace-nowrap">{formatIssueDate(c.issuedAt)}</div>
                        <div className="text-small text-fg-tertiary">{c.issuedByName}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Link href={`/certificate/${c.certificateId}`} className={buttonClasses('secondary', 'sm')}>
                          <Award className="h-3.5 w-3.5" aria-hidden />
                          <span>View certificate</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length === 0 && <p className="px-4 py-6 text-center text-small text-fg-secondary">No certificates match your search.</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

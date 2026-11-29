'use client';

/**
 * Admin › Certification: a supervisor (or above) issues a certificate to a member of this workspace.
 * Members come from GET /api/tenant/members (the session's workspace only); the certificate is issued and
 * recorded by POST /api/certificate/generate, which takes the rep's name from the member record.
 */
import * as React from 'react';
import Link from 'next/link';
import { Award, Copy } from 'lucide-react';
import { Button, Dialog, Field, InlineError, Input, Select, Skeleton, buttonClasses, useToast } from '@/components/ui';
import { apiJson } from '@/lib/authClient';
import { CERT_PASS_MARK } from '@/lib/certificates';

interface MemberOption {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
}

const labelOf = (m: MemberOption) => `${m.name || m.email.split('@')[0]} (${m.role})`;

export function IssueCertificateDialog({ open, onClose, onIssued }: { open: boolean; onClose: () => void; onIssued: () => void }) {
  const toast = useToast();
  const [members, setMembers] = React.useState<MemberOption[] | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [repId, setRepId] = React.useState('');
  const [score, setScore] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [issued, setIssued] = React.useState<{ id: string; repName: string; score: number } | null>(null);

  const loadMembers = React.useCallback(async () => {
    setLoadError(null);
    const res = await apiJson<{ members: MemberOption[] }>('/api/tenant/members');
    if (!res.success) {
      setLoadError(res.error || 'Could not load your team.');
      return;
    }
    setMembers((res.members || []).filter((m) => m.status !== 'removed'));
  }, []);

  React.useEffect(() => {
    if (!open) return;
    // Every opening starts clean (deferred, as elsewhere in the app, so the effect itself sets no state).
    void Promise.resolve().then(() => {
      setIssued(null);
      setError(null);
      setScore('');
      setRepId('');
      return loadMembers();
    });
  }, [open, loadMembers]);

  const scoreNum = score.trim() === '' ? NaN : Number(score);
  const scoreOk = Number.isFinite(scoreNum) && scoreNum >= 0 && scoreNum <= 100;
  const chosen = members?.find((m) => m.id === repId) ?? null;

  const issue = async () => {
    if (!chosen || !scoreOk) return;
    setBusy(true);
    setError(null);
    const res = await apiJson<{ certificate: { certificateId: string; repName: string; score: number } }>('/api/certificate/generate', {
      method: 'POST',
      body: { repId: chosen.id, score: scoreNum },
    });
    setBusy(false);
    if (!res.success || !res.certificate) {
      setError(res.error || 'The certificate could not be issued. Please try again.');
      return;
    }
    setIssued({ id: res.certificate.certificateId, repName: res.certificate.repName, score: res.certificate.score });
    onIssued();
  };

  const href = issued ? `/certificate/${issued.id}` : '';
  const copy = () => {
    const url = `${window.location.origin}${href}`;
    navigator.clipboard
      .writeText(url)
      .then(() => toast({ message: 'Certificate link copied' }))
      .catch(() => toast({ message: 'Copy did not work. Open the certificate and copy its address.' }));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={issued ? 'Certificate issued' : 'Issue certificate'}
      description={issued ? undefined : 'Choose a member of your team and enter their score.'}
      footer={
        issued ? (
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button variant="brand" onClick={issue} loading={busy} disabled={busy || !chosen || !scoreOk} icon={<Award aria-hidden />}>
              Issue certificate
            </Button>
          </>
        )
      }
    >
      {issued ? (
        <div className="flex flex-col gap-3" data-testid="cert-issued">
          <p className="text-body text-fg">
            {issued.repName} has a certificate with a score of <span className="tabular-nums">{issued.score}%</span>. Anyone with the link can view it.
          </p>
          <p className="break-all rounded-md border border-line bg-subtle px-3 py-2 font-mono text-small text-fg-secondary">{issued.id}</p>
          <div className="flex flex-wrap gap-2">
            <Link href={href} className={buttonClasses('secondary', 'md')} target="_blank" rel="noopener">
              <Award aria-hidden />
              <span>Open certificate</span>
            </Link>
            <Button variant="ghost" onClick={copy} icon={<Copy aria-hidden />}>
              Copy link
            </Button>
          </div>
        </div>
      ) : loadError ? (
        <InlineError message={loadError} onRetry={loadMembers} />
      ) : members === null ? (
        <Skeleton className="h-28 w-full" />
      ) : (
        <div className="flex flex-col gap-4">
          <Field label="Team member" htmlFor="issue-cert-rep">
            <Select id="issue-cert-rep" value={repId} onChange={(e) => setRepId(e.target.value)}>
              <option value="">Choose a member</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {labelOf(m)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Score (%)"
            htmlFor="issue-cert-score"
            hint={`From 0 to 100. The pass mark is ${CERT_PASS_MARK}%.`}
            error={score.trim() !== '' && !scoreOk ? 'Enter a score from 0 to 100.' : undefined}
          >
            <Input id="issue-cert-score" type="number" inputMode="decimal" min={0} max={100} step="0.1" value={score} onChange={(e) => setScore(e.target.value)} />
          </Field>
          {chosen && scoreOk && (
            <p className="text-small text-fg-secondary">
              This issues a certificate to {chosen.name || chosen.email.split('@')[0]} with a score of {scoreNum}%. Anyone with its link can view it.
            </p>
          )}
          {error && <p role="alert" className="text-small text-danger-fg">{error}</p>}
        </div>
      )}
    </Dialog>
  );
}

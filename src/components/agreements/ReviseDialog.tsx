'use client';

/**
 * Agreements › one document › "Revise with AI" (platform owner only). The owner says what changed; the AI proposes
 * field changes and wording changes; the owner accepts or rejects each one (a "Check" change needs an explicit tick),
 * previews the revised PDF and creates a NEW draft. The document it came from is never changed; the owner may then
 * revoke its link. Every step is checked again on the server.
 */
import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Ban, CircleAlert } from 'lucide-react';
import { Badge, Button, Checkbox, Dialog, Field, Textarea, useToast } from '@/components/ui';
import { apiJson } from '@/lib/authClient';
import { PdfViewer } from '@/components/agreements/PdfViewer';
import { REVISE_LIMITS, checkReasons, type RevisionProposal, type WordingChangeView } from '@/lib/agreements/revision';
import type { EnvelopeView } from '@/lib/agreements/envelope';

type Step = 'ask' | 'review' | 'preview' | 'done';

/** Mount it only while open (the parent does): every opening starts fresh at the first step. */
export function ReviseDialog({ open, onClose, e, onDone }: { open: boolean; onClose: () => void; e: EnvelopeView; onDone: () => void }) {
  const toast = useToast();
  const [step, setStep] = React.useState<Step>('ask');
  const [instruction, setInstruction] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [proposal, setProposal] = React.useState<RevisionProposal | null>(null);
  const [useField, setUseField] = React.useState<Record<string, boolean>>({});
  const [useWording, setUseWording] = React.useState<Record<string, boolean>>({});
  const [checked, setChecked] = React.useState<Record<string, boolean>>({});
  const [pdf, setPdf] = React.useState<ArrayBuffer | null>(null);
  const [problems, setProblems] = React.useState<string[]>([]);
  const [created, setCreated] = React.useState<{ id: string; title: string; canRevokeOld: boolean; problems: string[] } | null>(null);
  const [revokeAsk, setRevokeAsk] = React.useState(false);
  const [revoked, setRevoked] = React.useState(false);

  const acceptedFields = (proposal?.fieldChanges ?? []).filter((c) => useField[c.key]);
  // "Check" follows the owner's choices: a figure that only came from a rejected field change needs a tick again.
  const reasonsOf = (w: WordingChangeView) => checkReasons(w.new, [instruction, w.old, ...acceptedFields.map((c) => c.new)]);
  const acceptedWording = (proposal?.wordingChanges ?? []).filter((w) => useWording[w.id] && (!reasonsOf(w).length || checked[w.id]));
  const count = acceptedFields.length + acceptedWording.length;
  const payload = () => ({
    instruction,
    fields: acceptedFields.map((c) => ({ key: c.key, new: c.new })),
    wording: acceptedWording.map((w) => ({ old: w.old, new: w.new, checked: Boolean(checked[w.id]) })),
  });

  const propose = async () => {
    setBusy(true);
    setErr(null);
    const r = await apiJson<{ proposal: RevisionProposal }>(`/api/agreements/${e.id}/revise`, { body: { mode: 'propose', instruction } });
    setBusy(false);
    if (!r.success) return setErr(r.error || 'Could not get a revision.');
    setProposal(r.proposal);
    setUseField(Object.fromEntries(r.proposal.fieldChanges.map((c) => [c.key, true])));
    // Changes that need a "Check" start unticked: the owner opts in to each one.
    setUseWording(Object.fromEntries(r.proposal.wordingChanges.map((w) => [w.id, w.check.length === 0])));
    setChecked({});
    setStep('review');
  };

  const preview = async () => {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/agreements/${e.id}/revise`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'preview', ...payload() }), cache: 'no-store' });
    setBusy(false);
    if (!res.ok) {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      return setErr(d.error || 'Could not draw the preview.');
    }
    try {
      setProblems(JSON.parse(decodeURIComponent(res.headers.get('X-Send-Problems') || '%5B%5D')) as string[]);
    } catch {
      setProblems([]);
    }
    setPdf(await res.arrayBuffer());
    setStep('preview');
  };

  const create = async () => {
    setBusy(true);
    setErr(null);
    const r = await apiJson<{ envelope: EnvelopeView; sendProblems: string[]; canRevokeOld: boolean }>(`/api/agreements/${e.id}/revise`, { body: { mode: 'create', ...payload() } });
    setBusy(false);
    if (!r.success) return setErr(r.error || 'Could not create the revised draft.');
    setCreated({ id: r.envelope.id, title: r.envelope.title, canRevokeOld: r.canRevokeOld, problems: r.sendProblems });
    setStep('done');
    onDone();
  };

  const revokeOld = async () => {
    setBusy(true);
    const r = await apiJson(`/api/agreements/${e.id}/revoke`, { method: 'POST' });
    setBusy(false);
    setRevokeAsk(false);
    if (!r.success) return toast({ message: r.error || 'Could not revoke the old link.' });
    setRevoked(true);
    toast({ message: 'Old link revoked' });
    onDone();
  };

  const footer =
    step === 'ask' ? (
      <>
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="brand" onClick={propose} loading={busy} disabled={!instruction.trim() || instruction.length > REVISE_LIMITS.instructionMax} data-testid="revise-suggest">
          Suggest changes
        </Button>
      </>
    ) : step === 'review' ? (
      <>
        <Button variant="ghost" onClick={() => setStep('ask')} disabled={busy}>
          Back
        </Button>
        <Button variant="brand" onClick={preview} loading={busy} disabled={!count} data-testid="revise-preview">
          Preview revised PDF
        </Button>
      </>
    ) : step === 'preview' ? (
      <>
        <Button variant="ghost" onClick={() => setStep('review')} disabled={busy}>
          Back to changes
        </Button>
        <Button variant="brand" onClick={create} loading={busy} data-testid="revise-create">
          Create revised draft
        </Button>
      </>
    ) : (
      <Button variant="primary" onClick={onClose}>
        Close
      </Button>
    );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissible={!busy}
      size={step === 'ask' || step === 'done' ? 'lg' : 'full'}
      title="Revise with AI"
      description={step === 'ask' ? 'Say what changed. You review every change before anything is made.' : step === 'review' ? 'Accept or reject each change.' : step === 'preview' ? 'The revised document. Nothing is saved yet.' : undefined}
      footer={footer}
    >
      <div className="flex flex-col gap-4" data-testid="revise-dialog" data-step={step}>
        {step === 'ask' && (
          <Field label="What changed?" htmlFor="revise-instruction" hint={`${instruction.length} / ${REVISE_LIMITS.instructionMax}. The original stays as it is: you get a new draft.`}>
            <Textarea
              id="revise-instruction"
              rows={5}
              maxLength={REVISE_LIMITS.instructionMax}
              value={instruction}
              onChange={(ev) => setInstruction(ev.target.value)}
              placeholder="For example: the 2nd payment is now due 21 December and the 3rd on 18 January. No grace period."
              data-testid="revise-instruction"
            />
            <p className="text-small text-fg-tertiary" data-testid="revise-privacy">
              Client names, contact details, addresses and registration numbers are removed before the AI sees the text.
            </p>
          </Field>
        )}

        {step === 'review' && proposal && (
          <>
            {proposal.summary && <p className="text-body text-fg">{proposal.summary}</p>}
            {proposal.fieldChanges.length > 0 && (
              <section className="flex flex-col gap-2" data-testid="revise-fields">
                <h3 className="text-body-strong text-fg">Field changes ({proposal.fieldChanges.length})</h3>
                <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
                  {proposal.fieldChanges.map((c) => (
                    <li key={c.key} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between" data-testid="revise-field" data-key={c.key}>
                      <div className="min-w-0">
                        <p className="text-small text-fg-secondary">{c.label}</p>
                        <p className="flex flex-wrap items-center gap-2 text-body">
                          <span className="text-fg-tertiary line-through">{c.oldText}</span>
                          <ArrowRight className="size-4 text-fg-tertiary" aria-hidden />
                          <span className="font-medium text-fg">{c.newText}</span>
                        </p>
                      </div>
                      <Checkbox label="Use" checked={Boolean(useField[c.key])} onChange={(ev) => setUseField((m) => ({ ...m, [c.key]: ev.target.checked }))} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {proposal.wordingChanges.length > 0 && (
              <section className="flex flex-col gap-2" data-testid="revise-wording">
                <h3 className="text-body-strong text-fg">Wording changes ({proposal.wordingChanges.length})</h3>
                {proposal.wordingChanges.map((w) => {
                  const reasons = reasonsOf(w);
                  const needsTick = reasons.length > 0 && !checked[w.id];
                  return (
                    <div key={w.id} className="flex flex-col gap-3 rounded-lg border border-line p-3" data-testid="revise-change" data-check={reasons.length > 0 ? '1' : '0'}>
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <span className="text-caption text-fg-tertiary">Old</span>
                          <p className="rounded-md bg-subtle px-3 py-2 text-body text-fg-secondary">{w.old}</p>
                        </div>
                        <div className="flex flex-col gap-1">
                          <span className="text-caption text-fg-tertiary">New</span>
                          <p className="rounded-md bg-subtle px-3 py-2 text-body text-fg">{w.new || '(removed)'}</p>
                        </div>
                      </div>
                      {reasons.length > 0 && (
                        <div className="flex flex-col gap-2 rounded-md bg-warning-bg px-3 py-2">
                          <p className="flex items-start gap-2 text-small text-warning-fg">
                            <Badge tone="warning">Check</Badge>
                            <span>{reasons.join('. ')}. Not in your words or the old text.</span>
                          </p>
                          <Checkbox
                            label="I checked this"
                            checked={Boolean(checked[w.id])}
                            onChange={(ev) => {
                              const on = ev.target.checked;
                              setChecked((m) => ({ ...m, [w.id]: on }));
                              if (!on) setUseWording((m) => ({ ...m, [w.id]: false }));
                            }}
                            data-testid="revise-checked"
                          />
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {w.why ? <p className="text-small text-fg-tertiary">{w.why}</p> : <span />}
                        <Checkbox
                          label="Use this change"
                          checked={Boolean(useWording[w.id]) && !needsTick}
                          disabled={needsTick}
                          onChange={(ev) => setUseWording((m) => ({ ...m, [w.id]: ev.target.checked }))}
                          data-testid="revise-use"
                        />
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
            {!proposal.fieldChanges.length && !proposal.wordingChanges.length && <p className="text-body text-fg-secondary">No usable changes. Try saying it another way.</p>}
            {(proposal.rejected.length > 0 || proposal.notDone.length > 0) && (
              <section className="flex flex-col gap-2" data-testid="revise-rejected">
                <h3 className="text-body-strong text-fg">Not used ({proposal.rejected.length + proposal.notDone.length})</h3>
                <ul className="flex flex-col gap-1.5">
                  {proposal.rejected.map((r, i) => (
                    <li key={i} className="text-small text-fg-secondary">
                      <span className="text-fg">{r.what}</span>: {r.reason}
                    </li>
                  ))}
                  {proposal.notDone.map((s, i) => (
                    <li key={`n${i}`} className="text-small text-fg-secondary">
                      Not done: {s}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        {step === 'preview' && (
          <>
            <Problems list={problems} />
            <div className="rounded-lg border border-line bg-subtle p-3">
              <PdfViewer data={pdf} label="Revised document" />
            </div>
          </>
        )}

        {step === 'done' && created && (
          <div className="flex flex-col gap-3" data-testid="revise-done">
            <p className="text-body text-fg">The revised draft is ready. The original is kept as it was, as the record.</p>
            <Problems list={created.problems} />
            <div className="flex flex-wrap gap-2">
              <Link href={`/platform/agreements/${created.id}`} className="focus-ring inline-flex h-9 items-center gap-2 rounded-md border border-transparent bg-action px-3.5 text-body font-medium text-action-fg hover:bg-action-hover" data-testid="revise-open-new">
                Open the new draft
              </Link>
              {created.canRevokeOld && !revoked && !revokeAsk && (
                <Button variant="danger" icon={<Ban />} onClick={() => setRevokeAsk(true)} data-testid="revise-revoke-old">
                  Revoke the old link
                </Button>
              )}
            </div>
            {revokeAsk && (
              <div className="flex flex-col gap-2 rounded-md border border-danger-fg/40 p-3">
                <p className="text-body text-fg">The old link stops working for {e.recipient.name || e.recipient.email}. This can’t be undone.</p>
                <div className="flex gap-2">
                  <Button variant="ghost" onClick={() => setRevokeAsk(false)} disabled={busy}>
                    Keep it
                  </Button>
                  <Button variant="danger" icon={<Ban />} onClick={revokeOld} loading={busy} data-testid="revise-revoke-confirm">
                    Revoke old link
                  </Button>
                </div>
              </div>
            )}
            {revoked && <p className="text-small text-fg-secondary">The old link is revoked.</p>}
          </div>
        )}

        {err && (
          <p role="alert" className="text-small text-danger-fg" data-testid="revise-error">
            {err}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function Problems({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <div className="flex flex-col gap-1 rounded-md bg-warning-bg px-3 py-2 text-small text-warning-fg" data-testid="revise-problems">
      <p className="flex items-center gap-1.5 font-medium">
        <CircleAlert className="size-4" aria-hidden /> Fix before sending
      </p>
      {list.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

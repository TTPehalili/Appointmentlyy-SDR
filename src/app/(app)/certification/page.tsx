'use client';

import React, { useState } from 'react';
import {
  Award,
  Info,
  Sparkles,
  Send,
} from 'lucide-react';
import { Badge, Button, Card, PageHeader, Textarea, Tooltip } from '@/components/ui';
import { useSession } from '@/lib/session';
import { CERT_PASS_MARK } from '@/lib/certificates';

export default function CertificationGatePage() {
  const { repName: sessionRep } = useSession();
  // The signed-in rep (the server records the attempt under the session's own name anyway).
  const repName = sessionRep || '';
  // Answers submitted on this page (from the server's replies); there is no stored history to show yet.
  const [attempts, setAttempts] = useState<Array<{ number: number }>>([]);
  // What the server said about the last submission, or why it could not be sent.
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);

  const [repResponse, setRepResponse] = useState('');
  const borisPrompt =
    'I see your cold call, but we are under strict executive orders to cut 20% of outsourced spend this quarter. Why should I not hang up immediately?';

  const maxAttemptsPerDay = 10;

  // There is no automatic grading yet: an answer is submitted for review, and a manager issues certificates.
  const handleSubmit = async () => {
    if (!repResponse.trim()) return;
    setIsEvaluating(true);

    try {
      const res = await fetch('/api/certification/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rep_name: repName,
          rep_response: repResponse,
          boris_objection: borisPrompt
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status !== 'submitted') throw new Error(data.error || 'not submitted');
      setAttempts((prev) => [...prev, { number: prev.length + 1 }]);
      setResult({ ok: true, message: data.message || 'Submitted for review. Your manager issues certificates.' });
    } catch (e) {
      const msg = e instanceof Error && e.message && e.message !== 'not submitted' ? e.message : 'Your answer could not be submitted. Please try again.';
      setResult({ ok: false, message: msg });
    } finally {
      setIsEvaluating(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-1 w-full overflow-hidden bg-app font-sans antialiased text-fg">

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        <main className="flex-1 overflow-y-auto px-4 py-6 md:px-8 space-y-6">
          <PageHeader
            className="pb-0"
            title="Certification"
            description={`Answer the scenario and submit it for review. Your manager issues your certificate when you reach ${CERT_PASS_MARK}%.`}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left column: requirements and attempt history */}
            <div className="lg:col-span-4 flex flex-col gap-4">
              <Card className="p-5 space-y-4">
                <h2 className="text-h3 text-fg flex items-center gap-2">
                  <Award className="size-4 text-fg-secondary" aria-hidden />
                  <span>Requirements</span>
                </h2>

                <dl className="divide-y divide-line text-body">
                  <div className="flex items-center justify-between py-2 first:pt-0">
                    <dt className="text-fg-secondary">Pass mark</dt>
                    <dd className="text-fg tabular-nums">{CERT_PASS_MARK}% overall</dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-fg-secondary">Attempts allowed</dt>
                    <dd className="text-fg tabular-nums">{maxAttemptsPerDay} per day</dd>
                  </div>
                  <div className="flex items-center justify-between py-2 last:pb-0">
                    <dt className="text-fg-secondary">AI buyer voice</dt>
                    <dd className="text-fg">ElevenLabs</dd>
                  </div>
                </dl>

                {attempts.length > 0 && (
                <div className="pt-4 border-t border-line space-y-2">
                  <h3 className="text-small text-fg-tertiary">
                    Attempts this session
                  </h3>
                  <ul className="divide-y divide-line">
                    {attempts.map((att, idx) => (
                      <li key={idx} className="flex items-center justify-between py-2 text-body">
                        <span className="text-fg">Attempt {att.number}</span>
                        <Badge tone="neutral">Submitted for review</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
                )}
              </Card>
            </div>

            {/* Right column: evaluation bench */}
            <div className="lg:col-span-8 flex flex-col gap-4">
              <Card className="p-6 space-y-5">
                <div>
                  <span className="text-small text-fg-tertiary">
                    Scenario 1 of 3: executive budget skepticism
                  </span>
                  <h2 className="text-h2 text-fg mt-1">
                    Defend your value against an immediate cost-cutting objection
                  </h2>
                </div>

                {/* Buyer objection */}
                <div className="space-y-1.5">
                  <span className="text-small text-fg-tertiary">
                    AI Boris, VP of Operations
                  </span>
                  <blockquote className="border-l-2 border-line-strong pl-3 text-body-strong text-fg">
                    &ldquo;{borisPrompt}&rdquo;
                  </blockquote>
                </div>

                {/* Rep response input */}
                <div className="space-y-1.5">
                  <label htmlFor="cert-response" className="text-body-strong text-fg flex items-center gap-1.5">
                    <span>Your response</span>
                    <Tooltip content="Use the A.R.M. method: Acknowledge the objection, Respond with value, then Move to a next step.">
                      <Info className="size-3.5 text-fg-tertiary" aria-label="About the A.R.M. method" />
                    </Tooltip>
                  </label>
                  <Textarea
                    id="cert-response"
                    rows={4}
                    value={repResponse}
                    onChange={(e) => setRepResponse(e.target.value)}
                    placeholder="[Acknowledge tactical empathy] -> [Respond with ROI differentiator] -> [Move with micro-commitment CTA]..."
                  />
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setRepResponse('Completely understand the mandate to cut 20% in outsourced spend. The reason demand gen teams run our copilot is that it doubles booked meetings on existing headcount rather than adding agency seats. If we could show you a 5-minute diagnostic of how this eliminates rep ramp latency next Tuesday, would that be worth a quick look?');
                    }}
                    icon={<Sparkles aria-hidden />}
                  >
                    Insert example answer
                  </Button>

                  <Button
                    variant="brand"
                    onClick={handleSubmit}
                    disabled={isEvaluating || !repResponse.trim()}
                    loading={isEvaluating}
                    icon={<Send aria-hidden />}
                  >
                    {isEvaluating ? 'Submitting...' : 'Submit for review'}
                  </Button>
                </div>

                {/* Result: submitted for a manager's review (no automatic score) */}
                {result?.ok && (
                  <div data-testid="cert-submitted" className="rounded-lg border border-line bg-subtle p-4 space-y-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-body-strong text-fg">Answer submitted</span>
                      <Badge tone="neutral">Submitted for review</Badge>
                    </div>
                    <p className="text-body text-fg-secondary">{result.message}</p>
                  </div>
                )}
                {result && !result.ok && (
                  <p role="alert" className="text-small text-danger-fg">{result.message}</p>
                )}
              </Card>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

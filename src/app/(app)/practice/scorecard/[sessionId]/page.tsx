'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { 
  ArrowLeft, 
  CheckCircle2, 
  AlertTriangle, 
  RotateCcw, 
  Sparkles,
  Info
} from 'lucide-react';
import { Badge, Card, Meter, PageHeader, Tooltip, buttonClasses } from '@/components/ui';
import { QaEvaluationResult } from '@/lib/qaEvaluator';
import { findPracticeEvaluation } from '@/lib/practice';
import { CERT_PASS_MARK } from '@/lib/certificates';

/** A call with no scorecard (the scoring failed, the call was cut short, or the link is old). Never a sample score. */
function UnscoredCall() {
  return (
    <div className="flex h-full min-h-0 flex-1 w-full overflow-hidden bg-app font-sans antialiased text-fg">
      <main className="flex-1 overflow-y-auto px-4 py-6 md:px-8 space-y-6">
        <Link
          href="/practice"
          className="focus-ring inline-flex items-center gap-1.5 rounded-sm text-small text-fg-secondary hover:text-fg transition-colors duration-150"
        >
          <ArrowLeft className="size-4" aria-hidden />
          <span>Sparring Arena</span>
        </Link>
        <Card className="mx-auto max-w-xl p-8 text-center space-y-4" data-testid="scorecard-unscored">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning-bg text-warning-fg">
            <AlertTriangle className="size-6" aria-hidden />
          </div>
          <div className="space-y-1">
            <h1 className="text-h2 text-fg">We couldn&rsquo;t score this call</h1>
            <p className="text-body text-fg-secondary">
              The call ended before it could be scored, or the scoring didn&rsquo;t finish. Nothing was saved for this call. Try again.
            </p>
          </div>
          <Link href="/practice" className={buttonClasses('brand', 'md')}>
            <RotateCcw aria-hidden />
            <span>Try again</span>
          </Link>
        </Card>
      </main>
    </div>
  );
}

function ScorecardContent() {
  const params = useParams();
  const sessionId = (params?.sessionId as string) || 'session-fallback';

  // The scorecard of THIS call only: from this tab (sessionStorage) or the practice history. There is no sample or
  // fallback score: a call that wasn't scored (failed, aborted, or too short) shows the "couldn't score" state.
  // undefined = still reading storage; null = nothing to show.
  const [evaluation, setEvaluation] = useState<QaEvaluationResult | null | undefined>(undefined);

  useEffect(() => {
    // Practice calls from the Dialer also keep their scorecard in the practice history (other tabs, later visits).
    const saved = sessionStorage.getItem(`eval-${sessionId}`) ?? (() => {
      const fromHistory = findPracticeEvaluation(sessionId);
      return fromHistory ? JSON.stringify(fromHistory) : null;
    })();
    let found: QaEvaluationResult | null = null;
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.overallScore === 'number') found = parsed;
      } catch (e) {
        console.error('Failed to parse saved evaluation', e);
      }
    }
    setEvaluation(found);
  }, [sessionId]);

  if (evaluation === undefined) {
    return <div className="p-8 text-center text-small text-fg-secondary">Loading scorecard...</div>;
  }
  if (evaluation === null) return <UnscoredCall />;

  // The same pass mark as Certification and Reports.
  const passed = evaluation.overallScore >= CERT_PASS_MARK;

  return (
    <div className="flex h-full min-h-0 flex-1 w-full overflow-hidden bg-app font-sans antialiased text-fg">

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        {/* Content */}
        <main className="flex-1 overflow-y-auto px-4 py-6 md:px-8 space-y-6">
          <div className="space-y-3">
            <Link
              href="/practice"
              className="focus-ring inline-flex items-center gap-1.5 rounded-sm text-small text-fg-secondary hover:text-fg transition-colors duration-150"
            >
              <ArrowLeft className="size-4" aria-hidden />
              <span>Sparring Arena</span>
            </Link>
            <PageHeader
              className="pb-0"
              title="Call scorecard"
              description="How you handled the call, scored on the transcript, with feedback on each turn."
              meta={<span className="font-mono text-small text-fg-tertiary">{sessionId}</span>}
              primaryAction={
                <Link href="/practice" className={buttonClasses('brand', 'md')}>
                  <RotateCcw aria-hidden />
                  <span>Practice again</span>
                </Link>
              }
            />
          </div>

          {/* Score summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="flex flex-col gap-2 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-small text-fg-secondary">Overall score</span>
                <Badge tone={passed ? 'success' : 'danger'}>
                  {passed ? 'Pass' : 'Needs work'}
                </Badge>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-kpi tabular-nums text-fg">{evaluation.overallScore}</span>
                <span className="text-body tabular-nums text-fg-tertiary">/ 100</span>
              </div>
              <span className="text-small text-fg-tertiary">Grade {evaluation.overallGrade}</span>
            </Card>
            <Card className="flex flex-col gap-2 p-4">
              <span className="text-small text-fg-secondary flex items-center gap-1.5">
                <span>Objection handling</span>
                <Tooltip content="A.R.M. execution: how well you acknowledged, responded and moved to a next step.">
                  <Info className="size-3.5 text-fg-tertiary" aria-label="About objection handling" />
                </Tooltip>
              </span>
              <span className="text-kpi tabular-nums text-fg">{evaluation.armExecutionScore}%</span>
              <Meter value={evaluation.armExecutionScore / 100} label="Objection handling" />
            </Card>
            <Card className="flex flex-col gap-2 p-4">
              <span className="text-small text-fg-secondary">Script adherence</span>
              <span className="text-kpi tabular-nums text-fg">{evaluation.scriptAdherenceScore}%</span>
              <Meter value={evaluation.scriptAdherenceScore / 100} label="Script adherence" />
            </Card>
          </div>

          {/* Strengths and weaknesses */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="p-5 space-y-3">
              <h2 className="text-h3 text-fg flex items-center gap-2">
                <CheckCircle2 className="size-4 text-success-fg" aria-hidden />
                <span>What went well</span>
              </h2>
              <ul className="space-y-2 text-body text-fg">
                {evaluation.strengths.map((str, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-success-500" aria-hidden />
                    <span>{str}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-5 space-y-3">
              <h2 className="text-h3 text-fg flex items-center gap-2">
                <AlertTriangle className="size-4 text-warning-fg" aria-hidden />
                <span>What to work on</span>
              </h2>
              <ul className="space-y-2 text-body text-fg">
                {evaluation.weaknesses.map((wk, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-warning-400" aria-hidden />
                    <span>{wk}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {/* Annotated transcript */}
          <Card className="p-5 space-y-4">
            <h2 className="text-h3 text-fg">
              Transcript with feedback
            </h2>

            <div className="divide-y divide-line">
              {evaluation.annotatedTranscript.map((t, idx) => (
                <div key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption text-fg-tertiary">
                      {t.role === 'rep' ? 'You' : 'Buyer'}
                    </span>
                    <span className="text-caption tabular-nums text-fg-tertiary">{t.timestamp}</span>
                  </div>
                  <p className={t.role === 'rep' ? 'text-body-strong text-fg' : 'text-body text-fg-secondary'}>{t.content}</p>
                  {t.coachingFeedback && (
                    <div className="text-small text-fg-secondary flex items-start gap-2">
                      <Sparkles className="size-3.5 shrink-0 text-fg-tertiary mt-0.5" aria-hidden />
                      <span className="underline decoration-ai decoration-2 underline-offset-4">{t.coachingFeedback}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </main>
      </div>
    </div>
  );
}

export default function ScorecardPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-small text-fg-secondary">Loading scorecard...</div>}>
      <ScorecardContent />
    </Suspense>
  );
}

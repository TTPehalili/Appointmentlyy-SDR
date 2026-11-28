'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Select, buttonClasses } from '@/components/ui';
import { SPARRING_PERSONAS } from '@/lib/personas';
import type { QaEvaluationResult } from '@/lib/qaEvaluator';
import type { CallScript, DemoAccent } from '@/demo/contentSchema';
import { ScriptedCall } from './ScriptedCall';

const ACCENTS: DemoAccent[] = ['USA', 'UK', 'Australia'];
const ACCENT_KEY = 'sparring_country';

/** The file's score, in the scorecard page's shape (the existing score UI). */
export function scriptToEvaluation(script: CallScript, sessionId: string): QaEvaluationResult {
  const s = script.score;
  const grade: QaEvaluationResult['overallGrade'] = s.overall >= 95 ? 'A+' : s.overall >= 85 ? 'A' : s.overall >= 75 ? 'B' : s.overall >= 65 ? 'C' : s.overall >= 55 ? 'D' : 'F';
  const summary = s.summary.match(/[^.!?]+[.!?]+/g)?.map((x) => x.trim()) ?? [s.summary];
  const tags: ('A' | 'R' | 'M')[] = ['A', 'R', 'M'];
  let rep = 0;
  const repWords = script.turns.filter((t) => t.speaker === 'rep').reduce((n, t) => n + t.text.split(/\s+/).length, 0);
  const allWords = script.turns.reduce((n, t) => n + t.text.split(/\s+/).length, 0) || 1;
  const repPercent = Math.round((repWords / allWords) * 100);
  return {
    sessionId,
    overallScore: s.overall,
    overallGrade: grade,
    armExecutionScore: Math.round((s.acknowledge + s.respond + s.move) / 3),
    scriptAdherenceScore: s.respond,
    talkToListenRatio: { repPercent, prospectPercent: 100 - repPercent, isOptimal: repPercent >= 35 && repPercent <= 60 },
    annotatedTranscript: script.turns.map((t) => {
      if (t.speaker === 'buyer') return { role: 'prospect' as const, content: t.text.replace(/\[[a-z ]{2,24}\]\s*/gi, '') };
      const tag = tags[Math.min(rep++, tags.length - 1)];
      return { role: 'rep' as const, content: t.text, armTag: tag, ...(t.copilot ? { coachingFeedback: t.copilot } : {}) };
    }),
    strengths: [summary[0]].filter(Boolean),
    weaknesses: summary.slice(1),
    coachingActionItems: [`Acknowledge ${s.acknowledge}, respond ${s.respond}, move ${s.move}: practise the lowest one next.`],
  };
}

/** Sparring Arena call in the demo: the persona's scripted call with the accent picker, ending on the scorecard. */
export default function DemoSparringRoom() {
  const params = useParams();
  const search = useSearchParams();
  const router = useRouter();
  const personaId = (params?.personaId as string) || '';
  const persona = SPARRING_PERSONAS.find((p) => p.id === personaId) || SPARRING_PERSONAS[0];
  const [accent, setAccent] = React.useState<DemoAccent>('USA');
  const [callKey, setCallKey] = React.useState(0);

  React.useEffect(() => {
    const q = search.get('country');
    const saved = (() => {
      try {
        return localStorage.getItem(ACCENT_KEY);
      } catch {
        return null;
      }
    })();
    const pick = [q, saved].find((v): v is DemoAccent => ACCENTS.includes(v as DemoAccent));
    if (pick) setAccent(pick);
  }, [search]);

  const changeAccent = (a: DemoAccent) => {
    setAccent(a);
    setCallKey((k) => k + 1); // a new accent is a new call (its own audio folder)
    try {
      localStorage.setItem(ACCENT_KEY, a);
    } catch {}
  };

  const openScorecard = (script: CallScript) => {
    const id = `demo-${persona.id}-${Date.now()}`;
    try {
      sessionStorage.setItem(`eval-${id}`, JSON.stringify(scriptToEvaluation(script, id)));
    } catch {}
    router.push(`/practice/scorecard/${id}`);
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col bg-app text-fg">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/practice" aria-label="Back to Sparring Arena" className={buttonClasses('ghost', 'md', 'size-11 px-0')}>
            <ArrowLeft aria-hidden />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-h3 text-fg">{persona.name}</h1>
            <p className="truncate text-small text-fg-secondary">
              {persona.title}, {persona.companyType}
            </p>
          </div>
        </div>
        <div className="w-full sm:w-44">
          <Select value={accent} onChange={(e) => changeAccent(e.target.value as DemoAccent)} className="h-11 text-small" aria-label="Buyer accent" data-testid="demo-accent">
            <option value="USA">USA buyer</option>
            <option value="Australia">Australia buyer</option>
            <option value="UK">UK buyer</option>
          </Select>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-1 flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
        <p className="text-small text-fg-secondary">
          <span className="font-medium text-fg">Their objection: </span>&ldquo;{persona.coreObjection}&rdquo;
        </p>
        <ScriptedCall
          key={`${persona.id}-${accent}-${callKey}`}
          kind="sparring"
          personaId={persona.id}
          accent={accent}
          prospectName={persona.name}
          finishAction={{ label: 'Open scorecard', onClick: openScorecard }}
        />
      </div>
    </div>
  );
}

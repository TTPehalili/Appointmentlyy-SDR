'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Download,
  Eye,
  EyeOff,
  Lightbulb,
  Lock,
  Mic,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { NIGHTMARE_INTERVIEW_QUESTIONS } from '@/lib/nightmareInterviewData';
import { useCurrency } from '@/components/signals/CurrencyProvider';

interface Props {
  /** True on Unlimited Pro ($50) and BDM Demo; false unlocks Q1 as a teaser and locks Q2-Q4. */
  allUnlocked: boolean;
  onUpgradeClick?: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function NightmareInterviewSimulator({ allUnlocked, onUpgradeClick }: Props) {
  const { formatPrice } = useCurrency();
  const proPrice = formatPrice(50);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showTranscript, setShowTranscript] = useState(false);
  const [showCoaching, setShowCoaching] = useState(false);

  // Local browser mic recorder state (100% client-side, $0 server storage)
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [micError, setMicError] = useState('');
  const [recordings, setRecordings] = useState<Record<string, string>>({});

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const q = NIGHTMARE_INTERVIEW_QUESTIONS[activeIdx];
  const isLocked = !allUnlocked && activeIdx > 0;
  const currentAudioUrl = recordings[q.id] || '';

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const startRecording = async () => {
    setMicError('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicError('Your browser does not support microphone recording.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordings((prev) => {
          if (prev[q.id]) URL.revokeObjectURL(prev[q.id]);
          return { ...prev, [q.id]: url };
        });
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setRecording(true);
      timerRef.current = setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setMicError('Microphone permission denied. Allow mic access in your browser to record and replay your answer.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const clearRecording = () => {
    setRecordings((prev) => {
      if (prev[q.id]) URL.revokeObjectURL(prev[q.id]);
      const copy = { ...prev };
      delete copy[q.id];
      return copy;
    });
    setSeconds(0);
  };

  return (
    <div className="mt-5 space-y-5">
      {/* Editorial Header */}
      <div className="rounded-xl border border-stone-200/90 bg-white p-5 dark:border-white/10 dark:bg-[#141417]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              <Mic className="h-3.5 w-3.5 text-[#D90036]" />
              <span>Interview Simulator · ARM &amp; STAR</span>
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-stone-900 dark:text-stone-100 sm:text-xl">
              Practice the 4 Toughest US / UK / AU Hiring Questions
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              Listen to a realistic executive interviewer, record your spoken answer locally, replay and re-record unlimited times, then decode the interviewer using the <strong className="font-medium text-stone-900 dark:text-stone-200">ARM</strong> and <strong className="font-medium text-stone-900 dark:text-stone-200">STAR</strong> frameworks.
            </p>
          </div>
          {!allUnlocked && onUpgradeClick && (
            <button
              type="button"
              onClick={onUpgradeClick}
              className="inline-flex h-9 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#D90036] px-4 text-xs font-semibold text-white transition hover:bg-[#B3002C] sm:w-auto"
            >
              <Lock className="h-3.5 w-3.5" />
              Unlock All 4 Scenarios ({proPrice} Pro)
            </button>
          )}
        </div>
      </div>

      {/* 4 Scenario Selector Cards */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {NIGHTMARE_INTERVIEW_QUESTIONS.map((item, idx) => {
          const locked = !allUnlocked && idx > 0;
          const active = activeIdx === idx;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (recording) stopRecording();
                setActiveIdx(idx);
                setShowCoaching(false);
                setShowTranscript(false);
              }}
              className={`flex flex-col rounded-xl border p-3.5 text-left transition ${
                active
                  ? 'border-stone-900 bg-stone-900 text-white dark:border-white/25 dark:bg-white/[0.08] dark:text-stone-100'
                  : 'border-stone-200/90 bg-white text-stone-800 hover:border-stone-300 hover:bg-stone-50/70 dark:border-white/10 dark:bg-[#141417] dark:text-stone-200 dark:hover:border-white/20 dark:hover:bg-white/[0.03]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                    active
                      ? 'bg-white/15 text-stone-100'
                      : 'border border-stone-200/80 bg-stone-50 text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-400'
                  }`}
                >
                  {item.primaryMethod}
                </span>
                {locked ? (
                  <Lock className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-stone-300' : 'text-stone-400 dark:text-stone-500'}`} />
                ) : recordings[item.id] ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    Recorded
                  </span>
                ) : null}
              </div>
              <div className="mt-2 text-xs font-semibold leading-snug">
                <span className={`tabular-nums ${active ? 'text-stone-300 dark:text-stone-400' : 'text-stone-400 dark:text-stone-500'}`}>
                  0{item.number}
                </span>{' '}
                {item.title}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Scenario Content */}
      {isLocked ? (
        <div className="rounded-xl border border-stone-200/90 bg-white p-8 text-center dark:border-white/10 dark:bg-[#141417]">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-stone-200/90 bg-stone-50 text-stone-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-300">
            <Lock className="h-4 w-4" />
          </div>
          <h3 className="mt-3 text-base font-semibold text-stone-900 dark:text-stone-100">
            Unlock Scenario #{q.number}: {q.title}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-stone-600 dark:text-stone-400">
            Scenario #1 is unlocked as a free preview. Upgrade to <strong className="font-medium text-stone-900 dark:text-stone-200">Unlimited Pro ({proPrice})</strong> to practice all 4 ElevenLabs executive scenarios with full ARM &amp; STAR coaching breakdowns.
          </p>
          {onUpgradeClick && (
            <button
              type="button"
              onClick={onUpgradeClick}
              className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#D90036] px-5 text-xs font-semibold text-white transition hover:bg-[#B3002C]"
            >
              Upgrade to Unlimited Pro — {proPrice}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Main Practice Workspace Card */}
          <div className="divide-y divide-stone-200/80 rounded-xl border border-stone-200/90 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#141417]">
            {/* Step 1: Listen to the Interviewer */}
            <div className="p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#D90036] dark:text-rose-400">
                    <Volume2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{q.badge} · {q.interviewerLabel}</span>
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-stone-900 dark:text-stone-100 sm:text-lg">
                    {q.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTranscript((v) => !v)}
                  className="inline-flex h-8 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-3 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-stone-300 dark:hover:bg-white/[0.06] sm:w-auto"
                >
                  {showTranscript ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showTranscript ? 'Hide Transcript' : 'Show Transcript'}
                </button>
              </div>

              <div className="mt-4 rounded-lg border border-stone-200/80 bg-stone-50/80 p-3.5 dark:border-white/10 dark:bg-[#0B0B0D]">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Step 1 — Press Play &amp; Listen to the Interviewer
                </div>
                <audio key={q.audioUrl} src={q.audioUrl} controls preload="metadata" className="w-full max-w-full" />
                {showTranscript && (
                  <blockquote className="mt-3 border-l-2 border-stone-300 pl-3 text-sm italic leading-6 text-stone-700 dark:border-white/20 dark:text-stone-300">
                    “{q.spokenTranscript}”
                  </blockquote>
                )}
              </div>
            </div>

            {/* Step 2: Record Your Spoken Response */}
            <div className="p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Step 2 — Record Your Answer (Unlimited Retakes · Local Only)
                  </div>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                    Answer out loud as if you’re on Zoom, replay your voice, re-record until satisfied, or save the audio file locally.
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {!recording ? (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#D90036] px-4 text-xs font-semibold text-white transition hover:bg-[#B3002C] sm:w-auto"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      {currentAudioUrl ? 'Re-Record Answer' : 'Record My Answer'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 text-xs font-semibold tabular-nums text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 sm:w-auto"
                    >
                      <Square className="h-3 w-3 fill-current text-[#FF0943]" />
                      Stop ({formatTime(seconds)})
                    </button>
                  )}
                </div>
              </div>

              {micError && (
                <p className="mt-2.5 text-xs font-medium text-rose-600 dark:text-rose-400">{micError}</p>
              )}

              {currentAudioUrl && !recording && (
                <div className="mt-3.5 flex flex-col gap-2.5 rounded-lg border border-stone-200/90 border-l-2 border-l-emerald-500 bg-stone-50/80 p-3 dark:border-white/10 dark:border-l-emerald-400 dark:bg-[#0B0B0D] sm:flex-row sm:items-center">
                  <audio src={currentAudioUrl} controls className="h-9 w-full min-w-0 sm:flex-1" />
                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={currentAudioUrl}
                      download={`appointmentlyy-${q.id}-my-answer.webm`}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-3.5 text-xs font-semibold text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 sm:flex-initial"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Save to Computer
                    </a>
                    <button
                      type="button"
                      onClick={clearRecording}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-stone-200/90 bg-white px-3 text-xs font-medium text-stone-700 transition hover:bg-stone-100 dark:border-white/10 dark:bg-[#141417] dark:text-stone-300 dark:hover:bg-white/[0.06]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Redo
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Step 3: Reveal Coaching Pointers */}
            <div className="flex items-center justify-between bg-stone-50/50 px-4 py-3.5 dark:bg-white/[0.02] sm:px-5">
              <button
                type="button"
                onClick={() => setShowCoaching((v) => !v)}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 text-xs font-semibold text-white transition hover:bg-stone-800 dark:bg-white/[0.1] dark:text-stone-100 dark:hover:bg-white/[0.16] sm:w-auto"
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
                {showCoaching ? 'Hide ARM & STAR Coaching Guide' : 'Step 3 — Decode Interviewer & Reveal ARM + STAR Answer'}
              </button>
            </div>
          </div>

          {showCoaching && (
            <div className="space-y-4">
              {/* Decode + Trap Editorial Cards */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-stone-200/90 border-l-2 border-l-amber-500 bg-white p-4 dark:border-white/10 dark:border-l-amber-400 dark:bg-[#141417] sm:p-5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                    <span>What the Interviewer Actually Meant</span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-stone-700 dark:text-stone-300">{q.whatTheyMeant}</p>
                </div>

                <div className="rounded-xl border border-stone-200/90 border-l-2 border-l-[#D90036] bg-white p-4 dark:border-white/10 dark:border-l-rose-500 dark:bg-[#141417] sm:p-5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#D90036] dark:text-rose-400">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>Common Trap That Gets VAs Rejected</span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-stone-700 dark:text-stone-300">{q.trapToAvoid}</p>
                </div>
              </div>

              {/* ARM & STAR Side-by-Side */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417] sm:p-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    ARM Method · Handle Pushback &amp; Keep Control
                  </div>
                  <div className="mt-3.5 divide-y divide-stone-100 text-sm dark:divide-white/5">
                    <div className="pb-3">
                      <span className="inline-flex items-center rounded-md border border-stone-200 bg-stone-100 px-2 py-0.5 text-[11px] font-semibold text-stone-900 dark:border-white/15 dark:bg-white/[0.08] dark:text-stone-100">
                        A · Acknowledge
                      </span>
                      <p className="mt-1.5 leading-6 text-stone-700 dark:text-stone-300">{q.arm.acknowledge}</p>
                    </div>
                    <div className="py-3">
                      <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-[#D90036] dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-400">
                        R · Respond
                      </span>
                      <p className="mt-1.5 leading-6 text-stone-700 dark:text-stone-300">{q.arm.respond}</p>
                    </div>
                    <div className="pt-3">
                      <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400">
                        M · Move
                      </span>
                      <p className="mt-1.5 leading-6 text-stone-700 dark:text-stone-300">{q.arm.move}</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417] sm:p-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    STAR Method · Scenario-Based Proof Story
                  </div>
                  <div className="mt-3.5 divide-y divide-stone-100 text-sm dark:divide-white/5">
                    <div className="pb-2.5">
                      <span className="font-semibold text-stone-900 dark:text-stone-100">S — Situation: </span>
                      <span className="leading-6 text-stone-700 dark:text-stone-300">{q.star.situation}</span>
                    </div>
                    <div className="py-2.5">
                      <span className="font-semibold text-stone-900 dark:text-stone-100">T — Task: </span>
                      <span className="leading-6 text-stone-700 dark:text-stone-300">{q.star.task}</span>
                    </div>
                    <div className="py-2.5">
                      <span className="font-semibold text-stone-900 dark:text-stone-100">A — Action: </span>
                      <span className="leading-6 text-stone-700 dark:text-stone-300">{q.star.action}</span>
                    </div>
                    <div className="pt-2.5">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">R — Result: </span>
                      <span className="leading-6 text-stone-700 dark:text-stone-300">{q.star.result}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Word-for-Word Sample Answer */}
              <div className="rounded-xl border border-stone-200/90 border-l-2 border-l-stone-900 bg-stone-50/70 p-4 dark:border-white/10 dark:border-l-stone-300 dark:bg-[#141417] sm:p-5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Word-for-Word Sample Answer · Adapt With Your Own Numbers, Then Re-Record Above
                </div>
                <p className="mt-2 text-sm leading-6 text-stone-900 dark:text-stone-100">“{q.fullSampleAnswer}”</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Future Paid Add-On Upsell Teaser */}
      <div className="flex flex-col gap-4 rounded-xl border border-stone-200/90 bg-white p-4 dark:border-white/10 dark:bg-[#141417] sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0 max-w-xl">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <Lock className="h-3 w-3 shrink-0" />
            <span>Premium Add-On · Live AI Interview Sparring</span>
          </div>
          <h4 className="mt-1 text-sm font-semibold text-stone-900 dark:text-stone-100 sm:text-base">
            Want Real-Time Back-and-Forth AI Voice Interviews + Live Grading?
          </h4>
          <p className="mt-1 text-xs leading-5 text-stone-600 dark:text-stone-400">
            Upgrade to our upcoming Live AI Interview Sparring add-on where our AI Hiring Manager interrupts, asks follow-ups based on your exact answers, and scores your confidence &amp; ARM/STAR delivery.
          </p>
        </div>
        <a
          href={process.env.NEXT_PUBLIC_CALENDLY_URL || 'https://calendly.com/bpogtm/30min'}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-stone-900 px-4 text-xs font-semibold text-white transition hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200 sm:w-auto"
        >
          <Calendar className="h-3.5 w-3.5" />
          Request Live AI Add-On
        </a>
      </div>
    </div>
  );
}

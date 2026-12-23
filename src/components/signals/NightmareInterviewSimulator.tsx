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
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { NIGHTMARE_INTERVIEW_QUESTIONS } from '@/lib/nightmareInterviewData';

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
      {/* Header Banner */}
      <div className="rounded-2xl border border-stone-200 bg-stone-950 p-6 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D90036] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">
              <Mic className="h-3 w-3" /> Nightmare Interview Simulator · ARM &amp; STAR
            </span>
            <h2 className="mt-2.5 text-xl font-bold">Practice the 4 Toughest US / UK / AU Hiring Questions</h2>
            <p className="mt-1 max-w-2xl text-sm text-stone-300">
              Listen to a realistic executive interviewer, record your spoken answer locally, replay &amp; re-record unlimited times until you nail it, then decode the interviewer using the <strong>ARM</strong> &amp; <strong>STAR</strong> frameworks.
            </p>
          </div>
          {!allUnlocked && onUpgradeClick && (
            <button
              type="button"
              onClick={onUpgradeClick}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#D90036] px-5 text-xs font-semibold text-white hover:bg-[#B3002C]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Unlock All 4 Scenarios ($50 Pro)
            </button>
          )}
        </div>
      </div>

      {/* 4 Scenario Selector Tabs */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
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
                  ? 'border-stone-900 bg-stone-900 text-white shadow-xs'
                  : 'border-stone-200 bg-white text-stone-800 hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    active ? 'bg-white/15 text-white' : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {item.primaryMethod}
                </span>
                {locked ? (
                  <Lock className="h-3.5 w-3.5 text-stone-400" />
                ) : recordings[item.id] ? (
                  <span className="text-[10px] font-bold text-emerald-500">Recorded</span>
                ) : null}
              </div>
              <div className="mt-2 text-xs font-bold leading-snug">
                #{item.number}. {item.title}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Scenario Card */}
      {isLocked ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-[#D90036]">
            <Lock className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-lg font-bold text-stone-900">
            Unlock Nightmare #{q.number}: {q.title}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-stone-600">
            Nightmare #1 is unlocked as a free taste. Upgrade to <strong>Unlimited Pro ($50)</strong> to practice all 4 realistic ElevenLabs nightmare scenarios with full ARM &amp; STAR coaching breakdowns.
          </p>
          {onUpgradeClick && (
            <button
              type="button"
              onClick={onUpgradeClick}
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-[#D90036] px-6 text-sm font-semibold text-white hover:bg-[#B3002C]"
            >
              <Sparkles className="h-4 w-4" />
              Upgrade to Unlimited Pro — $50
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Step 1: Listen to the Interviewer */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-[#D90036]">
                  <Volume2 className="h-3 w-3" /> {q.badge} · {q.interviewerLabel}
                </span>
                <h3 className="mt-2 text-lg font-bold text-stone-900">{q.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowTranscript((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-stone-300 px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                {showTranscript ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showTranscript ? 'Hide Transcript' : 'Show Transcript'}
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3.5">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                Step 1 — Press Play &amp; Listen to the Interviewer
              </div>
              <audio key={q.audioUrl} src={q.audioUrl} controls preload="metadata" className="w-full" />
              {showTranscript && (
                <p className="mt-3 border-t border-stone-200 pt-3 text-sm italic leading-6 text-stone-700">
                  “{q.spokenTranscript}”
                </p>
              )}
            </div>

            {/* Step 2: Record Your Spoken Response (Unlimited Retakes + Save to PC) */}
            <div className="mt-4 rounded-xl border border-stone-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                    Step 2 — Record Your Answer (Unlimited Retakes · Saved Locally Only)
                  </div>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Answer out loud as if you’re on Zoom, replay your voice, re-record until satisfied, or save the audio to your computer.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!recording ? (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-[#D90036] px-5 text-xs font-semibold text-white hover:bg-[#B3002C]"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      {currentAudioUrl ? 'Re-Record Answer' : 'Record My Answer'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-stone-900 px-5 text-xs font-semibold text-white hover:bg-stone-800"
                    >
                      <Square className="h-3 w-3 fill-current text-[#FF0943]" />
                      Stop ({formatTime(seconds)})
                    </button>
                  )}
                </div>
              </div>

              {micError && <p className="mt-2.5 text-xs font-medium text-rose-600">{micError}</p>}

              {currentAudioUrl && !recording && (
                <div className="mt-3.5 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <audio src={currentAudioUrl} controls className="h-9 flex-1 min-w-[200px]" />
                  <a
                    href={currentAudioUrl}
                    download={`appointmentlyy-${q.id}-my-answer.webm`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-stone-900 px-4 text-xs font-semibold text-white hover:bg-stone-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Save to Computer
                  </a>
                  <button
                    type="button"
                    onClick={clearRecording}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Redo
                  </button>
                </div>
              )}
            </div>

            {/* Step 3: Reveal Coaching Pointers (Decode + ARM + STAR) */}
            <div className="mt-4 flex justify-between items-center">
              <button
                type="button"
                onClick={() => setShowCoaching((v) => !v)}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-stone-900 px-5 text-xs font-semibold text-white hover:bg-stone-800"
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
                {showCoaching ? 'Hide ARM & STAR Coaching Guide' : 'Step 3 — Decode Interviewer & Reveal ARM + STAR Answer'}
              </button>
            </div>
          </div>

          {showCoaching && (
            <div className="space-y-4">
              {/* Decode + Trap */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-900">
                    <Lightbulb className="h-3.5 w-3.5" /> What the Interviewer Actually Meant
                  </div>
                  <p className="mt-2 text-sm leading-6 text-amber-950">{q.whatTheyMeant}</p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-rose-900">
                    <AlertTriangle className="h-3.5 w-3.5" /> Common Trap That Gets VAs Rejected
                  </div>
                  <p className="mt-2 text-sm leading-6 text-rose-950">{q.trapToAvoid}</p>
                </div>
              </div>

              {/* ARM & STAR Side-by-Side */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
                  <div className="text-xs font-bold uppercase tracking-wide text-[#D90036]">
                    ARM Method (Handle Pushback &amp; Keep Control)
                  </div>
                  <div className="mt-3 space-y-3 text-sm">
                    <div>
                      <span className="inline-block rounded bg-stone-900 px-2 py-0.5 text-[11px] font-bold text-white">
                        A · Acknowledge
                      </span>
                      <p className="mt-1 text-stone-700">{q.arm.acknowledge}</p>
                    </div>
                    <div>
                      <span className="inline-block rounded bg-[#D90036] px-2 py-0.5 text-[11px] font-bold text-white">
                        R · Respond
                      </span>
                      <p className="mt-1 text-stone-700">{q.arm.respond}</p>
                    </div>
                    <div>
                      <span className="inline-block rounded bg-emerald-700 px-2 py-0.5 text-[11px] font-bold text-white">
                        M · Move
                      </span>
                      <p className="mt-1 text-stone-700">{q.arm.move}</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-stone-200 bg-white p-5 shadow-xs">
                  <div className="text-xs font-bold uppercase tracking-wide text-stone-900">
                    STAR Method (Scenario-Based Proof Story)
                  </div>
                  <div className="mt-3 space-y-2.5 text-sm">
                    <div>
                      <strong className="text-stone-900">S — Situation:</strong>{' '}
                      <span className="text-stone-700">{q.star.situation}</span>
                    </div>
                    <div>
                      <strong className="text-stone-900">T — Task:</strong>{' '}
                      <span className="text-stone-700">{q.star.task}</span>
                    </div>
                    <div>
                      <strong className="text-stone-900">A — Action:</strong>{' '}
                      <span className="text-stone-700">{q.star.action}</span>
                    </div>
                    <div>
                      <strong className="text-emerald-800">R — Result:</strong>{' '}
                      <span className="text-stone-700">{q.star.result}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Word-for-Word Sample Answer */}
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-5">
                <div className="text-xs font-bold uppercase tracking-wide text-stone-600">
                  Word-for-Word Winning Answer (Adapt With Your Own Numbers, Then Re-Record Above!)
                </div>
                <p className="mt-2 text-sm leading-6 text-stone-900">“{q.fullSampleAnswer}”</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Future Paid Add-On Upsell Teaser */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
            <Lock className="h-3 w-3" /> Premium Add-On · Live AI Interview Sparring
          </span>
          <h4 className="mt-2 text-base font-bold text-stone-900">
            Want Real-Time Back-and-Forth AI Voice Interviews + Live Grading?
          </h4>
          <p className="mt-1 text-xs leading-5 text-stone-600">
            Upgrade to our upcoming Live AI Interview Sparring add-on where our AI Hiring Manager interrupts, asks follow-ups based on your exact answers, and scores your confidence &amp; ARM/STAR delivery.
          </p>
        </div>
        <a
          href={process.env.NEXT_PUBLIC_CALENDLY_URL || 'https://calendly.com/bpogtm/30min'}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-stone-900 px-5 text-xs font-semibold text-white hover:bg-stone-800"
        >
          <Calendar className="h-3.5 w-3.5" />
          Request Live AI Add-On
        </a>
      </div>
    </div>
  );
}

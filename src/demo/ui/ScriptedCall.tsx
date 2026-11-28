'use client';

import * as React from 'react';
import { Lightbulb, Mic, MicOff, PhoneOff, Play, RotateCcw, SkipForward, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { stripAudioTags, turnText, type CallScript, type DemoAccent } from '@/demo/contentSchema';
import { DEFAULT_VAD, initialVad, rmsOf, stepVad, type VadState } from '@/demo/vad';
import { DemoSampleTag } from './DemoSampleTag';

/**
 * The demo's scripted call (Sparring Arena, the Dialer's AI test call, Live floor listen-in). No AI, no speech-to-text,
 * no voice service: buyer turns play pre-recorded audio from public/demo/audio/<...>/<accent>/<turnIndex>.mp3 (the
 * browser's own speech as a stand-in until the recordings exist), the rep reads the next line from the screen, and
 * the call moves on when the rep stops talking (microphone energy only, never sent anywhere) or taps Next.
 * Works without microphone permission (Next only), on iOS Safari and Android Chrome (audio unlocked by the Start tap).
 */

export interface ScriptedTurnOut {
  role: 'rep' | 'prospect';
  content: string;
}

type Phase = 'loading' | 'error' | 'ready' | 'buyer' | 'rep' | 'done';
type MicState = 'off' | 'asking' | 'on' | 'denied' | 'unsupported';

const SILENT_WAV = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
const LANG: Record<DemoAccent, string> = { USA: 'en-US', UK: 'en-GB', Australia: 'en-AU' };
const DEV = process.env.NODE_ENV !== 'production';

const wordsIn = (t: string) => t.split(/\s+/).filter(Boolean).length;

export interface ScriptedCallProps {
  kind: 'sparring' | 'dialer';
  personaId?: string;
  accent?: DemoAccent;
  /** practice: the rep reads each line (voice detection + Next); listen: a manager listens, rep lines play by themselves. */
  mode?: 'practice' | 'listen';
  prospectName?: string;
  /** Start as soon as the script loads (only after a user tap elsewhere, e.g. the Dialer's Call button). */
  autoStart?: boolean;
  onTurnsChange?: (turns: ScriptedTurnOut[]) => void;
  onFinished?: (script: CallScript, turns: ScriptedTurnOut[]) => void;
  /** Label of the end-panel action that calls onFinished's follow-up (e.g. "Open scorecard"). */
  finishAction?: { label: string; onClick: (script: CallScript) => void };
  className?: string;
}

export function ScriptedCall({
  kind,
  personaId,
  accent = 'USA',
  mode = 'practice',
  prospectName,
  autoStart = false,
  onTurnsChange,
  onFinished,
  finishAction,
  className,
}: ScriptedCallProps) {
  const [script, setScript] = React.useState<CallScript | null>(null);
  const [audioBase, setAudioBase] = React.useState('');
  const [phase, setPhase] = React.useState<Phase>('loading');
  const [index, setIndex] = React.useState(-1);
  const [mic, setMic] = React.useState<MicState>('off');
  const [placeholder, setPlaceholder] = React.useState(false);
  const [elapsed, setElapsed] = React.useState(0);
  const [transcript, setTranscript] = React.useState<ScriptedTurnOut[]>([]);
  const [audioStats, setAudioStats] = React.useState({ recorded: 0, fallback: 0 });

  const gen = React.useRef(0); // bumps on replay/unmount: stale callbacks do nothing
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const ctxRef = React.useRef<AudioContext | null>(null);
  const analyserRef = React.useRef<AnalyserNode | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const timersRef = React.useRef<ReturnType<typeof setTimeout>[]>([]);
  const levelRef = React.useRef<HTMLDivElement | null>(null);
  const scriptRef = React.useRef<CallScript | null>(null);
  const turnsRef = React.useRef<ScriptedTurnOut[]>([]);
  const listRef = React.useRef<HTMLOListElement | null>(null);
  const startedAt = React.useRef<number>(0);
  const floorRef = React.useRef<number>(0.01);
  const onTurnsRef = React.useRef(onTurnsChange);
  const onFinishedRef = React.useRef(onFinished);
  React.useEffect(() => {
    onTurnsRef.current = onTurnsChange;
    onFinishedRef.current = onFinished;
  }, [onTurnsChange, onFinished]);

  // Load this call's script (per call, never bundled).
  React.useEffect(() => {
    let live = true;
    const q = kind === 'dialer' ? 'kind=dialer' : `kind=sparring&id=${encodeURIComponent(personaId || '')}`;
    fetch(`/api/demo/script?${q}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { script: CallScript; audioBase: string }) => {
        if (!live) return;
        scriptRef.current = d.script;
        setScript(d.script);
        setAudioBase(d.audioBase);
        setPhase('ready');
      })
      .catch(() => live && setPhase('error'));
    return () => {
      live = false;
    };
  }, [kind, personaId]);

  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(fn, ms);
    timersRef.current.push(t);
  };
  const stopVad = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (levelRef.current) levelRef.current.style.setProperty('--lvl', '0');
  };
  const stopAudio = () => {
    const a = audioRef.current;
    if (a) {
      a.onended = null;
      a.onplaying = null;
      a.onerror = null;
      try {
        a.pause();
      } catch {}
    }
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  };
  const releaseMic = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    analyserRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
  };

  // Everything stops on unmount (hang up, navigation).
  React.useEffect(
    () => () => {
      gen.current++;
      clearTimers();
      stopVad();
      stopAudio();
      releaseMic();
    },
    [],
  );

  // Call timer.
  React.useEffect(() => {
    if (phase !== 'buyer' && phase !== 'rep') return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 500);
    return () => clearInterval(t);
  }, [phase]);

  // Keep the latest line in view.
  React.useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [transcript.length]);

  const record = (turn: ScriptedTurnOut) => {
    turnsRef.current = [...turnsRef.current, turn];
    setTranscript(turnsRef.current);
    onTurnsRef.current?.(turnsRef.current);
  };

  const finish = (g: number) => {
    if (g !== gen.current) return;
    clearTimers();
    stopVad();
    stopAudio();
    releaseMic();
    setPhase('done');
    if (scriptRef.current) onFinishedRef.current?.(scriptRef.current, turnsRef.current);
  };

  /** Speak a buyer line with the browser's own voice (stand-in until the recording exists). */
  const speakFallback = (text: string, g: number, done: () => void) => {
    if (g !== gen.current) return;
    setPlaceholder(true);
    setAudioStats((st) => ({ ...st, fallback: st.fallback + 1 }));
    let finished = false;
    const end = () => {
      if (finished || g !== gen.current) return;
      finished = true;
      done();
    };
    // Some browsers never fire `end` (no voices installed, headless): a reading-time timer always moves on.
    later(end, Math.max(1500, wordsIn(text) * 380) + 1200);
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = LANG[accent];
      u.rate = 1.02;
      u.onend = end;
      u.onerror = end;
      synth.cancel();
      synth.speak(u);
    } catch {
      /* the timer moves on */
    }
  };

  const playBuyer = (i: number, g: number, done: () => void) => {
    const s = scriptRef.current;
    if (!s) return;
    const text = stripAudioTags(turnText(s.turns[i], accent));
    const a = audioRef.current;
    if (!a || !audioBase) return speakFallback(text, g, done);
    let settled = false;
    const ok = () => {
      if (settled || g !== gen.current) return;
      settled = true;
      done();
    };
    const fail = () => {
      if (settled || g !== gen.current) return;
      settled = true;
      speakFallback(text, g, done);
    };
    a.onended = ok;
    a.onerror = fail;
    // Counted once per line when the recording actually starts playing (the browser voice is only a fallback).
    let counted = false;
    a.onplaying = () => {
      if (counted || g !== gen.current) return;
      counted = true;
      setAudioStats((st) => ({ ...st, recorded: st.recorded + 1 }));
    };
    a.preload = 'auto';
    a.src = `${audioBase}/${accent}/${i}.mp3`;
    a.play().catch(fail);
    // A stalled download never blocks the call.
    later(() => {
      if (!settled && a.paused) fail();
    }, 8000);
    // Warm the cache for the next buyer line while the rep reads.
    const next = s.turns.findIndex((t, k) => k > i + 1 && t.speaker === 'buyer');
    if (next > 0) {
      const pre = new Audio();
      pre.preload = 'auto';
      pre.src = `${audioBase}/${accent}/${next}.mp3`;
    }
  };

  const listenForRep = (g: number, advance: () => void) => {
    const analyser = analyserRef.current;
    const ctx = ctxRef.current;
    if (!analyser || !ctx) return;
    ctx.resume().catch(() => {});
    const buf = new Float32Array(analyser.fftSize);
    let vad: VadState = initialVad(floorRef.current);
    const tick = () => {
      if (g !== gen.current) return;
      analyser.getFloatTimeDomainData(buf);
      const lvl = rmsOf(buf);
      vad = stepVad(vad, lvl, performance.now(), DEFAULT_VAD);
      if (levelRef.current) levelRef.current.style.setProperty('--lvl', String(Math.min(1, lvl * 8)));
      if (vad.phase === 'done') {
        floorRef.current = vad.noiseFloor; // remember the room for the next line
        stopVad();
        advance();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const playTurn = (i: number, g: number) => {
    const s = scriptRef.current;
    if (!s || g !== gen.current) return;
    if (i >= s.turns.length) return finish(g);
    setIndex(i);
    const turn = s.turns[i];
    if (turn.speaker === 'buyer') {
      setPhase('buyer');
      record({ role: 'prospect', content: stripAudioTags(turnText(turn, accent)) });
      playBuyer(i, g, () => later(() => playTurn(i + 1, g), 250));
      return;
    }
    setPhase('rep');
    let moved = false;
    const advance = () => {
      if (moved || g !== gen.current) return;
      moved = true;
      stopVad();
      record({ role: 'rep', content: turn.text });
      later(() => playTurn(i + 1, g), 300);
    };
    nextRef.current = advance;
    if (mode === 'listen') {
      later(advance, Math.max(2200, wordsIn(turn.text) * 330));
      return;
    }
    listenForRep(g, advance);
  };

  /** "Next": ends the rep's line now (or skips the buyer line). */
  const nextRef = React.useRef<(() => void) | null>(null);
  const next = () => {
    if (phase === 'rep') nextRef.current?.();
    else if (phase === 'buyer') {
      stopAudio();
      clearTimers();
      const g = gen.current;
      later(() => playTurn(index + 1, g), 50);
    }
  };

  /** Must run inside the Start tap: unlocks audio (iOS), asks for the microphone, then the buyer picks up. */
  const start = () => {
    if (!scriptRef.current) return;
    const g = ++gen.current;
    clearTimers();
    turnsRef.current = [];
    setTranscript([]);
    setAudioStats({ recorded: 0, fallback: 0 });
    setPlaceholder(false);
    setElapsed(0);
    startedAt.current = Date.now();
    if (!audioRef.current) audioRef.current = new Audio();
    const a = audioRef.current;
    a.src = SILENT_WAV;
    a.play().catch(() => {});
    try {
      window.speechSynthesis?.speak(new SpeechSynthesisUtterance(' '));
    } catch {}
    if (mode === 'practice') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!navigator.mediaDevices?.getUserMedia || !AC) setMic('unsupported');
      else if (!streamRef.current) {
        let ctx: AudioContext | null = null;
        try {
          ctx = new AC();
        } catch {
          ctx = null;
        }
        ctxRef.current = ctx;
        setMic('asking');
        navigator.mediaDevices
          .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
          .then((stream) => {
            if (g !== gen.current || !ctx) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            streamRef.current = stream;
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 1024;
            src.connect(analyser);
            analyserRef.current = analyser;
            setMic('on');
            // The rep may already be on their line.
            if (nextRef.current && phaseRef.current === 'rep') listenForRep(g, nextRef.current);
          })
          .catch(() => setMic('denied'));
      }
    }
    playTurn(0, g);
  };

  const phaseRef = React.useRef<Phase>(phase);
  React.useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Auto-start after a tap that happened elsewhere (the Dialer's Call button).
  const autoStarted = React.useRef(false);
  React.useEffect(() => {
    if (autoStart && phase === 'ready' && !autoStarted.current) {
      autoStarted.current = true;
      start();
    }
    // start() only reads refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, phase]);

  const hangUp = () => finish(gen.current);
  const replay = () => {
    gen.current++;
    clearTimers();
    stopAudio();
    setIndex(-1);
    setPhase('ready');
  };

  const current = script && index >= 0 ? script.turns[index] : null;
  const repLine = current?.speaker === 'rep' ? current : null;
  const upcomingRep = script && phase === 'buyer' ? script.turns.slice(index + 1).find((t) => t.speaker === 'rep') ?? null : null;
  const buyerName = prospectName || script?.title || 'Buyer';
  const mmss = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;

  if (phase === 'loading') {
    return <div className={cn('rounded-lg border border-line bg-surface p-6 text-center text-small text-fg-secondary', className)}>Loading the call…</div>;
  }
  if (phase === 'error' || !script) {
    return <div className={cn('rounded-lg border border-line bg-surface p-6 text-center text-small text-danger-fg', className)}>This call could not be loaded. Refresh to try again.</div>;
  }

  return (
    <section
      data-testid="scripted-call"
      data-phase={phase}
      data-turn={index}
      data-mic={mic}
      data-audio-recorded={audioStats.recorded}
      data-audio-fallback={audioStats.fallback}
      aria-label={`Scripted call with ${buyerName}`}
      className={cn('flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surface p-3 sm:p-4', className)}
    >
      <header className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            'inline-flex h-6 items-center gap-1.5 rounded-full px-2 text-caption font-medium',
            phase === 'buyer' ? 'bg-selected-soft text-selected-soft-fg' : phase === 'rep' ? 'bg-success-bg text-success-fg' : 'bg-subtle text-fg-secondary',
          )}
          aria-live="polite"
        >
          {phase === 'buyer' && <Volume2 className="size-3.5" aria-hidden />}
          {phase === 'rep' && <Mic className="size-3.5" aria-hidden />}
          {phase === 'ready' ? 'Ready' : phase === 'buyer' ? `${buyerName.split(' ')[0]} is speaking` : phase === 'rep' ? (mode === 'listen' ? 'Rep is speaking' : 'Your line') : 'Call ended'}
        </span>
        {(phase === 'buyer' || phase === 'rep') && <span className="font-mono text-caption text-fg-tertiary tabular-nums">{mmss}</span>}
        <DemoSampleTag className="ml-auto" label="Scripted demo call" />
      </header>

      {phase === 'ready' && (
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-body-strong text-fg">{script.title}</p>
            {script.scenario && <p className="mt-1 text-small text-fg-secondary">{script.scenario}</p>}
          </div>
          <p className="text-small text-fg-secondary">
            {mode === 'listen'
              ? 'Listen in on a scripted call between a rep and a buyer.'
              : 'The buyer speaks first. Read your line from the screen; the call moves on when you pause, or tap Next.'}
          </p>
          <Button variant="brand" size="lg" className="min-h-12 w-full sm:w-auto" icon={<Play aria-hidden />} onClick={start} data-testid="scripted-start">
            {mode === 'listen' ? 'Start listening' : 'Start call'}
          </Button>
        </div>
      )}

      {(phase === 'buyer' || phase === 'rep' || phase === 'done') && (
        <ol ref={listRef} className="flex max-h-64 min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain pr-1" aria-label="Call transcript">
          {transcript.map((t, k) => (
            <li key={k} className={cn('flex', t.role === 'rep' ? 'justify-end' : 'justify-start')}>
              <p
                data-testid={t.role === 'rep' ? 'scripted-rep-said' : 'scripted-buyer-line'}
                className={cn(
                  'max-w-[85%] rounded-lg px-3 py-2 text-small break-words',
                  t.role === 'rep' ? 'bg-selected text-selected-fg' : 'bg-subtle text-fg',
                )}
              >
                <span className="sr-only">{t.role === 'rep' ? 'Rep: ' : `${buyerName}: `}</span>
                {t.content}
              </p>
            </li>
          ))}
        </ol>
      )}

      {DEV && placeholder && phase !== 'done' && (
        <p className="text-caption text-warning-fg" data-testid="scripted-placeholder">
          Audio placeholder: this buyer line uses the browser voice until its recording is added.
        </p>
      )}

      {(repLine || upcomingRep) && (
        <div className={cn('rounded-md border p-3', repLine ? 'border-success-fg/40 bg-success-bg/40' : 'border-line bg-subtle/60')}>
          <p className="text-caption uppercase tracking-wide text-fg-tertiary">{repLine ? (mode === 'listen' ? 'Rep says' : 'Read this line') : 'Your next line'}</p>
          <p data-testid="scripted-rep-line" className={cn('mt-1 break-words text-fg', repLine ? 'text-h3' : 'text-body text-fg-secondary')}>
            {(repLine ?? upcomingRep)!.text}
          </p>
          {(repLine ?? upcomingRep)!.copilot && (
            <div data-testid="scripted-copilot" className="mt-2 flex gap-2 rounded-md border border-line bg-surface p-2 text-small text-fg-secondary">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-ai" aria-hidden />
              <span>
                <span className="font-medium text-fg">Copilot: </span>
                {(repLine ?? upcomingRep)!.copilot}
              </span>
            </div>
          )}
        </div>
      )}

      {(phase === 'buyer' || phase === 'rep') && (
        <div className="flex flex-col gap-2">
          {mode === 'practice' && phase === 'rep' && (
            <div className="flex items-center gap-2 text-caption text-fg-secondary" data-testid="scripted-mic-hint">
              {mic === 'on' ? <Mic className="size-4 shrink-0 text-success-fg" aria-hidden /> : <MicOff className="size-4 shrink-0" aria-hidden />}
              <span className="min-w-0 flex-1">
                {mic === 'on'
                  ? 'Listening. Read the line; the call continues when you pause.'
                  : mic === 'asking'
                    ? 'Allow the microphone to continue hands-free, or tap Next.'
                    : 'Microphone off. Tap Next when you have read the line.'}
              </span>
              {mic === 'on' && (
                <div ref={levelRef} aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-subtle [--lvl:0]">
                  <div className="h-full origin-left rounded-full bg-success-fg transition-transform duration-75" style={{ transform: 'scaleX(var(--lvl))' }} />
                </div>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="primary" size="lg" className="min-h-12 flex-1" icon={<SkipForward aria-hidden />} onClick={next} data-testid="scripted-next">
              Next
            </Button>
            <Button variant="secondary" size="lg" className="min-h-12" icon={<PhoneOff aria-hidden />} onClick={hangUp} data-testid="scripted-hangup" aria-label="End call">
              <span className="hidden sm:inline">End call</span>
            </Button>
          </div>
        </div>
      )}

      {phase === 'done' && (
        <div className="flex flex-col gap-3 border-t border-line pt-3" data-testid="scripted-score">
          <div className="flex items-baseline gap-3">
            <span className="text-display tabular-nums text-fg">{script.score.overall}</span>
            <span className="text-small text-fg-secondary">
              Call score ·{' '}
              {script.outcome === 'booked' ? 'Meeting booked' : script.outcome === 'callback' ? 'Callback set' : 'Not now'}
            </span>
          </div>
          <dl className="grid grid-cols-3 gap-2">
            {(['acknowledge', 'respond', 'move'] as const).map((k) => (
              <div key={k} className="rounded-md bg-subtle p-2">
                <dt className="text-caption capitalize text-fg-tertiary">{k}</dt>
                <dd className="text-body-strong tabular-nums text-fg">{script.score[k]}</dd>
              </div>
            ))}
          </dl>
          <p className="text-small text-fg-secondary">{script.score.summary}</p>
          <div className="flex flex-wrap gap-2">
            {finishAction && (
              <Button variant="primary" size="lg" className="min-h-11" onClick={() => finishAction.onClick(script)} data-testid="scripted-finish-action">
                {finishAction.label}
              </Button>
            )}
            <Button variant="secondary" size="lg" className="min-h-11" icon={<RotateCcw aria-hidden />} onClick={replay} data-testid="scripted-replay">
              Replay call
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

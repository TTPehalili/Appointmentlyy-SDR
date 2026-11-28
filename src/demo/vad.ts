/**
 * Voice-activity detection for the scripted demo calls: decides when the rep has finished reading their line, from
 * microphone energy alone (no speech-to-text, nothing leaves the browser). Pure state machine: the caller feeds one
 * RMS level (0..1) per animation frame with a timestamp; the unit tests feed synthetic levels.
 *
 *   waiting --(level above threshold for attackMs)--> speaking
 *   speaking --(level below threshold)--> trailing
 *   trailing --(back above threshold)--> speaking
 *   trailing --(silent for endSilenceMs, and spoke for at least minSpeechMs)--> done
 *   trailing --(silent for endSilenceMs, spoke too briefly: a cough or a click)--> waiting
 *
 * The threshold adapts to the room: it sits `margin` above a slowly tracked noise floor (but never below
 * minThreshold), so a fan or a busy floor does not count as speech. maxTurnMs ends a turn that never goes quiet.
 */

export type VadPhase = 'waiting' | 'speaking' | 'trailing' | 'done';

export interface VadOptions {
  /** Silence after speech that ends the turn (ms). */
  endSilenceMs: number;
  /** Minimum total speaking time before silence can end the turn (ms). */
  minSpeechMs: number;
  /** Continuous loudness needed to start counting speech (ms). */
  attackMs: number;
  /** Absolute floor for the threshold (RMS). */
  minThreshold: number;
  /** Multiplier over the noise floor. */
  margin: number;
  /** Hard cap on one turn (ms); 0 = none. */
  maxTurnMs: number;
  /** Start of each turn spent learning the room's noise before speech can count (ms). */
  calibrateMs: number;
}

export const DEFAULT_VAD: VadOptions = {
  endSilenceMs: 1000,
  minSpeechMs: 700,
  attackMs: 120,
  minThreshold: 0.02,
  margin: 2.5,
  maxTurnMs: 45_000,
  calibrateMs: 300,
};

export interface VadState {
  phase: VadPhase;
  noiseFloor: number;
  /** When the level first went above the threshold in the current attack window. */
  aboveSince: number | null;
  /** When the current silence started (trailing). */
  quietSince: number | null;
  /** Total time spent above the threshold in this turn. */
  spokenMs: number;
  /** Timestamp of the previous frame. */
  lastAt: number | null;
  /** When this turn started (first frame). */
  startedAt: number | null;
  /** Why the turn ended. */
  reason: 'silence' | 'max' | null;
}

/** A fresh turn. Pass the previous turn's noise floor to keep what was learned about the room. */
export function initialVad(noiseFloor = 0.01): VadState {
  return { phase: 'waiting', noiseFloor, aboveSince: null, quietSince: null, spokenMs: 0, lastAt: null, startedAt: null, reason: null };
}

export function vadThreshold(s: VadState, o: VadOptions = DEFAULT_VAD): number {
  return Math.max(o.minThreshold, s.noiseFloor * o.margin);
}

/** One frame: the next state. Once done, it stays done (call initialVad() for the next turn). */
export function stepVad(s: VadState, level: number, now: number, o: VadOptions = DEFAULT_VAD): VadState {
  if (s.phase === 'done') return s;
  const lvl = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  const dt = s.lastAt === null ? 0 : Math.max(0, Math.min(250, now - s.lastAt));
  const startedAt = s.startedAt ?? now;
  // Calibration: the first moments of a turn teach the room's noise (the rep has not started reading yet).
  if (s.phase === 'waiting' && now - startedAt < o.calibrateMs) {
    // The quietest moment of the window is the room (speech that starts early only raises the loud moments).
    const floor = Math.max(0.002, Math.min(0.2, s.lastAt === null ? lvl : Math.min(s.noiseFloor, lvl)));
    return { ...s, noiseFloor: floor, lastAt: now, startedAt, aboveSince: null };
  }
  const threshold = vadThreshold(s, o);
  const loud = lvl >= threshold;
  // Track the room's noise only while nobody is speaking (slow up, faster down).
  let noiseFloor = s.noiseFloor;
  if (s.phase === 'waiting' && !loud) noiseFloor = lvl > noiseFloor ? noiseFloor * 0.98 + lvl * 0.02 : noiseFloor * 0.9 + lvl * 0.1;
  noiseFloor = Math.max(0.002, Math.min(0.2, noiseFloor));
  const next: VadState = { ...s, noiseFloor, lastAt: now, startedAt };

  if (o.maxTurnMs > 0 && now - startedAt >= o.maxTurnMs && s.spokenMs >= o.minSpeechMs) {
    return { ...next, phase: 'done', reason: 'max' };
  }

  switch (s.phase) {
    case 'waiting': {
      if (!loud) return { ...next, aboveSince: null };
      const since = s.aboveSince ?? now;
      if (now - since >= o.attackMs) return { ...next, phase: 'speaking', aboveSince: since, spokenMs: s.spokenMs + (now - since), quietSince: null };
      return { ...next, aboveSince: since };
    }
    case 'speaking': {
      if (loud) return { ...next, spokenMs: s.spokenMs + dt };
      return { ...next, phase: 'trailing', quietSince: now };
    }
    case 'trailing': {
      if (loud) return { ...next, phase: 'speaking', quietSince: null, spokenMs: s.spokenMs + dt };
      const quietFor = now - (s.quietSince ?? now);
      if (quietFor >= o.endSilenceMs) {
        if (s.spokenMs >= o.minSpeechMs) return { ...next, phase: 'done', reason: 'silence' };
        // Too short to be the rep's line (a cough, a click): keep waiting for real speech.
        return { ...next, phase: 'waiting', aboveSince: null, quietSince: null, spokenMs: 0 };
      }
      return next;
    }
  }
  return next;
}

/** RMS of a time-domain buffer from AnalyserNode.getFloatTimeDomainData (-1..1). */
export function rmsOf(buf: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return buf.length ? Math.sqrt(sum / buf.length) : 0;
}

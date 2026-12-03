import { showBundledSamples } from '@/lib/demoMode';
import { companySize } from '@/lib/companySize';

export interface CallTelemetryState {
  roleVerified: boolean;
  roleTitleStatus: string;
  directoryDiscussed: boolean;
  sharedLeadConfirmed: boolean;
  sharedLeadComment: string;
  problemFixDiscussed: boolean;
  primaryService: string;
  painPointIdentified: string;
  screenSharePitched: boolean;
  screenShareSlot: string;
  zeroPrepConfirmed: boolean;
  attendanceVerified: boolean;
  directMobileCaptured: string;
  /**
   * Script-pack beats (demo script packs only): the answer the rep picked per beat (beat id -> answer id),
   * and the matching CRM lines ("<label>: <answer>") in script order for the QUALIFICATION section.
   */
  beatAnswers?: Record<string, string>;
  qualifyNotes?: string[];
  /** Script-pack meeting answer that isn't a booked slot, e.g. "Other time requested (to confirm)". */
  meetingNote?: string;
}

export const INITIAL_TELEMETRY_STATE: CallTelemetryState = {
  roleVerified: false,
  roleTitleStatus: 'Role verification pending',
  directoryDiscussed: false,
  sharedLeadConfirmed: false,
  sharedLeadComment: '',
  problemFixDiscussed: false,
  // Nothing is recorded until the rep clicks it on the call (no default service).
  primaryService: '',
  painPointIdentified: '',
  screenSharePitched: false,
  screenShareSlot: '',
  zeroPrepConfirmed: false,
  attendanceVerified: false,
  directMobileCaptured: ''
};

/**
 * The CRM call summary is saved to the lead's History when an outcome is logged, so it holds only what the rep
 * entered or clicked and what the lead record holds. Nothing is filled in with a made-up default: a field the lead
 * doesn't have is left out (company size, cadence day) or shown as "-" / "Not recorded".
 */
export interface NoteSynthesizerParams {
  contactName: string;
  companyName: string;
  title: string;
  /** The lead record's headcount, as stored (empty: the COMPANY SIZE line is left out). */
  headcount: string;
  phone: string;
  /** The lead record's cadence day, when it has one (otherwise the step line has no "Day N"). */
  cadenceDay?: number | null;
  /** The script step open on screen (empty: left out). */
  stepName: string;
  timestamp?: string;
  telemetry: CallTelemetryState;
  disposition: string | null;
  customRepNotes?: string;
  /**
   * 'workspace' (default): the demo workspace's own talk track there, the generic call log elsewhere.
   * 'neutral': always the generic call log, with a QUALIFICATION section listing every answered
   * script beat (demo script packs).
   */
  template?: 'workspace' | 'neutral';
}

/**
 * "CADENCE TOUCH: Day N (<step>)" when the lead record has a cadence day, else "SCRIPT STEP: <step>"; nothing when
 * neither is known. Always ends with a newline when present (the templates put it straight before TIMESTAMP).
 */
export function cadenceStepLine(cadenceDay: number | null | undefined, stepName: string): string {
  const step = (stepName || '').trim();
  const day = typeof cadenceDay === 'number' && Number.isFinite(cadenceDay) && cadenceDay > 0 ? Math.floor(cadenceDay) : null;
  if (day) return `CADENCE TOUCH: Day ${day}${step ? ` (${step})` : ''}\n`;
  return step ? `SCRIPT STEP: ${step}\n` : '';
}

export function synthesizeCrmNotes({
  contactName,
  companyName,
  title,
  headcount,
  phone,
  cadenceDay,
  stepName,
  timestamp,
  telemetry,
  disposition,
  customRepNotes,
  template = 'workspace'
}: NoteSynthesizerParams): string {
  const ts = timestamp || 'LIVE CALL IN PROGRESS (Active Session)';
  const forceNeutral = template === 'neutral';
  const stepLine = cadenceStepLine(cadenceDay, stepName);

  // The lead-quality / founder-demo talk track below is the platform owner's own pitch: only the demo
  // workspace uses it. Client workspaces get a neutral call log built from the lead's fields.
  if (forceNeutral || !showBundledSamples()) {
    const outcome = disposition
      ? disposition.toUpperCase()
      : telemetry.screenShareSlot
      ? 'MEETING BOOKED'
      : 'IN PROGRESS';
    const roleLine = telemetry.roleVerified
      ? (telemetry.roleTitleStatus || 'Verified in role')
      : 'Pending verification';
    const meetingLine = telemetry.screenShareSlot
      ? `Booked: ${telemetry.screenShareSlot}`
      : telemetry.screenSharePitched
      ? 'Meeting proposed'
      : 'Not booked yet';
    if (forceNeutral) {
      // Script packs (demo workspace): every beat the rep recorded an answer for, in script order.
      const qualifyLines = telemetry.qualifyNotes && telemetry.qualifyNotes.length > 0
        ? telemetry.qualifyNotes.map((n) => `- ${n}`)
        : ['- No answers recorded yet'];
      const packMeetingLine = telemetry.screenShareSlot
        ? `Booked: ${telemetry.screenShareSlot}`
        : telemetry.meetingNote || (telemetry.screenSharePitched ? 'Meeting proposed' : 'Not booked yet');
      let generic = `=== CALL LOG ===
PROSPECT: ${contactName || '-'}${companyName ? ` | ${companyName}` : ''}
ROLE: ${title || '-'}
${companySize(headcount) ? `COMPANY SIZE: ${companySize(headcount)!.exact}
` : ''}PHONE: ${phone || '-'}
${stepLine}TIMESTAMP: ${ts}

1. QUALIFICATION:
${qualifyLines.join('\n')}

2. MEETING:
- Status: ${packMeetingLine}
- Direct mobile: ${telemetry.directMobileCaptured || phone || 'Not provided'}

OUTCOME / DISPOSITION: ${outcome}`;
      if (customRepNotes && customRepNotes.trim()) {
        generic += `\n\nREP NOTES:\n${customRepNotes.trim()}`;
      }
      return generic;
    }
    let neutral = `=== CALL LOG ===
PROSPECT: ${contactName || '-'}${companyName ? ` | ${companyName}` : ''}
ROLE: ${title || '-'}
${companySize(headcount) ? `COMPANY SIZE: ${companySize(headcount)!.exact}
` : ''}PHONE: ${phone || '-'}
${stepLine}TIMESTAMP: ${ts}

1. ROLE VERIFICATION:
- Status: ${roleLine}

2. MEETING:
- Status: ${meetingLine}
- Direct mobile: ${telemetry.directMobileCaptured || phone || 'Not provided'}

OUTCOME / DISPOSITION: ${outcome}`;
    if (customRepNotes && customRepNotes.trim()) {
      neutral += `\n\nREP NOTES:\n${customRepNotes.trim()}`;
    }
    return neutral;
  }

  const roleStatusText = telemetry.roleVerified
    ? (telemetry.roleTitleStatus || '✓ Verified active in role')
    : (telemetry.roleTitleStatus || 'Pending verification');

  const directoryStatusText = telemetry.directoryDiscussed
    ? 'Lead data quality discussed'
    : 'Pending lead quality check';

  const sharedLeadFrictionSummary = telemetry.sharedLeadConfirmed
    ? '✓ Confirmed: Thin, unpredictable pipeline (reps burn dials on stale or bad-fit leads)'
    : telemetry.directoryDiscussed
    ? '• Says pipeline is healthy / data is clean'
    : 'Pending pipeline health check';

  const sharedLeadComment = telemetry.sharedLeadComment || (
    telemetry.sharedLeadConfirmed
      ? 'Confirmed bounced emails, wrong numbers and deals stalling between stages'
      : telemetry.directoryDiscussed
      ? 'Says contact data is accurate'
      : 'No additional lead quality notes'
  );

  const problemFixStatusText = telemetry.problemFixDiscussed
    ? 'Pitched Claude AI Private Lists + AI Voice Sparring Dojo (Zero lead burn warm-ups)'
    : 'Pending solution discussion';

  const screenShareStatusText = telemetry.screenSharePitched && telemetry.screenShareSlot
    ? `📅 Locked: ${telemetry.screenShareSlot} (20-min Founder Screen Share with Emil)`
    : telemetry.screenSharePitched
    ? 'Pitched 20-min screen share with Founder Emil'
    : 'Pending demo booking';

  const attendanceStatusText = telemetry.attendanceVerified
    ? 'Laptop / Desktop screen share confirmed (Zero prep needed guaranteed)'
    : 'Unspecified attendance mode';

  const directMobileCaptured = telemetry.directMobileCaptured || phone || 'Not provided';

  const callDispositionUppercase = disposition
    ? disposition.toUpperCase()
    : telemetry.screenShareSlot
    ? 'MEETING BOOKED'
    : 'IN PROGRESS';

  let log = `=== APPOINTMENTLYY SDR CALL LOG ===
PROSPECT: ${contactName || '-'}${companyName ? ` | ${companyName}` : ''}
ROLE: ${title || '-'}
${companySize(headcount) ? `COMPANY SIZE: ${companySize(headcount)!.exact}
` : ''}PHONE: ${phone || '-'}
${stepLine}TIMESTAMP: ${ts}

1. ROLE VERIFICATION:
- Status: ${roleStatusText}
- Title: ${title || '-'}

2. LEAD QUALITY & PIPELINE HEALTH:
- Data Quality: ${directoryStatusText}
- Pipeline Health: ${sharedLeadFrictionSummary}
- Additional Intel: ${sharedLeadComment}

3. DIAGNOSTIC PROFILE:
- Primary Revenue Driver: ${telemetry.primaryService || 'Not recorded'}
- Practice Swings & Ramp: ${problemFixStatusText}

4. DEMO / MEETING OUTCOME:
- Screen Share with Emil: ${screenShareStatusText}
- Attendance Verification: ${attendanceStatusText}
- Direct Heads-Up Mobile: ${directMobileCaptured}

OUTCOME / DISPOSITION: ${callDispositionUppercase}`;

  if (customRepNotes && customRepNotes.trim()) {
    log += `\n\nREP NOTES:\n${customRepNotes.trim()}`;
  }

  return log;
}

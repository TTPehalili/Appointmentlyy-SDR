/**
 * The History (lead footprint) title for an email touch. "Email sent" only after a real, successful send; the demo
 * deployment's send succeeds locally without sending anything (the server answers notSent: true), so it is logged as
 * a draft that was not sent.
 */
export function emailTouchTitle(subject: string, notSent: boolean): string {
  const s = (subject || '').trim() || '(no subject)';
  return notSent ? `Email drafted (demo: not sent): ${s}` : `Email sent: ${s}`;
}

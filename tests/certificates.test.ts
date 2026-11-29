import { describe, it } from 'node:test';
import assert from 'node:assert';
// Run with: node --test tests/certificates.test.ts (Node 22.18+ strips the types itself).
// Imported by URL so Node gets the .ts extension it needs while tsc keeps checking the types.
type CertModule = typeof import('../src/lib/certificates');
const { isCertificateId, CERT_ID_RE, LEGACY_CERT_ID_RE, formatIssueDate } = (await import(
  new URL('../src/lib/certificates.ts', import.meta.url).href
)) as CertModule;

describe('certificate ids', () => {
  it('accepts the new 100-bit format', () => {
    assert.ok(CERT_ID_RE.test('CERT-2026-WDJ6F-9MHPT-BFMQH-7KLSZ'));
    assert.ok(isCertificateId('CERT-2027-AAAAA-22222-ZZZZZ-99999'));
  });
  it('still accepts old links (CERT-BORIS-<year>-XXXXXX)', () => {
    assert.ok(LEGACY_CERT_ID_RE.test('CERT-BORIS-2026-X98HF2'));
    assert.ok(isCertificateId('CERT-BORIS-2026-P5HHXV'));
  });
  it('rejects malformed ids and look-alike letters (I, O, 0, 1)', () => {
    for (const bad of [
      '',
      'CERT-8849-BPO-Q4',
      'CERT-BORIS-2026-X981F',
      'CERT-2026-AAAAA-BBBBB-CCCCC',
      'CERT-2026-AAAAI-BBBBB-CCCCC-DDDDD',
      'CERT-2026-AAAA0-BBBBB-CCCCC-DDDDD',
      'cert-2026-aaaaa-bbbbb-ccccc-ddddd',
      'CERT-2026-AAAAA-BBBBB-CCCCC-DDDDD/../x',
      'not-a-real-id<script>',
    ]) {
      assert.equal(isCertificateId(bad), false, bad);
    }
  });
  it('formats the issue date in words', () => {
    assert.match(formatIssueDate('2026-11-29T05:00:00.000Z'), /^November \d{1,2}, 2026$/);
  });
});

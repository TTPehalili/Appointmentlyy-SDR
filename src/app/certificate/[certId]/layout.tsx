import type { Metadata } from 'next';

/** Certificate links name a person: never indexed or followed, and the id is not sent on as a referrer. */
export const metadata: Metadata = {
  title: 'Certificate · Appointmentlyy',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: 'no-referrer',
};

export default function CertificateLayout({ children }: { children: React.ReactNode }) {
  return children;
}

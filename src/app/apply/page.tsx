import type { Metadata } from 'next';
import ApplyForm from './ApplyForm';

export const metadata: Metadata = {
  title: 'Hiring: 100% Remote US Real Estate SDR | Appointmentlyy Careers',
  description:
    'No 6-round interviews. We move fast. Hiring a 100% remote US Real Estate SDR based in Pampanga or Metro Manila with competitive base + comms.',
  openGraph: {
    title: 'Hiring: 100% Remote US Real Estate SDR | Appointmentlyy',
    description:
      'Ever get hung up on by a grumpy US property owner at 2 AM and still smile? Apply in 2 minutes. Pampanga & Metro Manila based.',
    siteName: 'Appointmentlyy Careers',
    type: 'website',
  },
};

export default function ApplyPage() {
  return <ApplyForm />;
}

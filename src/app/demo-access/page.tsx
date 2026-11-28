import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { DEMO_UI } from '@/lib/demoDeployment';
import DemoAccessForm from './DemoAccessForm';

export const metadata: Metadata = {
  title: 'Appointmentlyy demo',
  robots: { index: false, follow: false },
};

/** The demo's shared-password page (demo deployment only; a 404 everywhere else). */
export default function DemoAccessPage() {
  if (!DEMO_UI) notFound();
  return (
    <Suspense fallback={<div className="min-h-dvh bg-app" />}>
      <DemoAccessForm />
    </Suspense>
  );
}

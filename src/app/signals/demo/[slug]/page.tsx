import { notFound } from 'next/navigation';
import { DemoSignalsWorkspace } from '@/components/signals/DemoSignalsWorkspace';
import { findBdmBySlug } from '@/lib/bdmDemoRoster';

export default async function BdmPersonalDemoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const bdm = findBdmBySlug(slug);
  if (!bdm) notFound();
  return <DemoSignalsWorkspace bdm={bdm} />;
}

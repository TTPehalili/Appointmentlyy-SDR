'use client';

import { DEMO_UI } from '@/lib/demoDeployment';
import { cn } from '@/lib/cn';

/** The small, unobtrusive "Demo sample" tag on every pre-written result. Renders nothing outside the demo. */
export function DemoSampleTag({ className, label = 'Demo sample' }: { className?: string; label?: string }) {
  if (!DEMO_UI) return null;
  return (
    <span
      data-testid="demo-sample-tag"
      title="Pre-written sample for the demo. The live product writes this with AI."
      className={cn('inline-flex h-5 shrink-0 items-center rounded-sm border border-line px-1.5 text-caption font-normal text-fg-tertiary', className)}
    >
      {label}
    </span>
  );
}

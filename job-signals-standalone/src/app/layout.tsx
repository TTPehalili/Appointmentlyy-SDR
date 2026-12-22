import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Job Signals — VA & Freelancer Edition',
  description: 'Manual job role signals, 441 LinkedIn industry filters, automated Gmail alerts, and decision-maker enrichment.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

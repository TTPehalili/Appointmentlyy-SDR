import type { ReactNode } from 'react';
import { SignalsThemeProvider } from '@/components/signals/SignalsThemeProvider';

export default function SignalsLayout({ children }: { children: ReactNode }) {
  return <SignalsThemeProvider>{children}</SignalsThemeProvider>;
}

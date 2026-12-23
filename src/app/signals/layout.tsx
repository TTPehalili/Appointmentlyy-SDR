import type { ReactNode } from 'react';
import { SignalsThemeProvider } from '@/components/signals/SignalsThemeProvider';
import { CurrencyProvider } from '@/components/signals/CurrencyProvider';

export default function SignalsLayout({ children }: { children: ReactNode }) {
  return (
    <SignalsThemeProvider>
      <CurrencyProvider>{children}</CurrencyProvider>
    </SignalsThemeProvider>
  );
}

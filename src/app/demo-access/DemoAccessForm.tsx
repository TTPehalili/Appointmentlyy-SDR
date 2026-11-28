'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Button } from '@/components/ui';
import AuthBackdrop from '@/components/auth/AuthBackdrop';
import { claimTenantStorage } from '@/lib/tenantStorage';
import { setStoredSession } from '@/lib/session';

/** Shared demo password -> the seeded demo workspace (as the demo Manager). Light and dark, 390 px friendly. */
export default function DemoAccessForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError('Enter the demo password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/demo/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, next: params.get('next') || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; next?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not open the demo. Try again.');
        return;
      }
      const me = await fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
      const user = me?.identity;
      if (user?.email) {
        claimTenantStorage(user.email, user.tenantCode);
        setStoredSession({ email: user.email, role: user.role, tenantName: user.tenantName, tenantCode: user.tenantCode, repName: user.repName, isAuthenticated: true });
      }
      router.replace(data.next || '/dialer');
    } catch {
      setError('Network error. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative isolate overflow-hidden min-h-dvh bg-app text-fg flex flex-col justify-between font-sans px-4">
      <AuthBackdrop />
      <header className="w-full max-w-md mx-auto pt-10 pb-3 flex items-center justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/appointmentlyy-logo.png" alt="Appointmentlyy" width={160} height={32} className="h-8 w-auto object-contain" />
      </header>
      <main className="w-full max-w-md mx-auto my-auto py-6">
        <div className="bg-surface rounded-xl p-6 sm:p-8 border border-line shadow-xs">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div>
              <p className="text-caption uppercase tracking-wide text-brand-text">Product demo</p>
              <h1 className="text-h1 text-fg mt-1">See Appointmentlyy in action</h1>
              <p className="text-body text-fg-secondary mt-1">Enter the demo password your Appointmentlyy contact gave you. Everything inside is sample data.</p>
            </div>
            <div>
              <label htmlFor="demo-password" className="block mb-1.5 text-small font-medium text-fg">
                Demo password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-tertiary" aria-hidden />
                <input
                  id="demo-password"
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'demo-password-error' : undefined}
                  className="focus-ring w-full h-11 rounded-sm border border-line-strong bg-surface pl-9 pr-12 text-body text-fg placeholder:text-fg-disabled focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  className="focus-ring absolute right-0 top-0 h-11 w-11 flex items-center justify-center rounded-sm text-fg-tertiary hover:text-fg"
                >
                  {show ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
                </button>
              </div>
              {error && (
                <p id="demo-password-error" role="alert" className="mt-1.5 text-small text-danger-fg">
                  {error}
                </p>
              )}
            </div>
            <Button type="submit" size="lg" className="w-full min-h-11" disabled={busy}>
              {busy ? 'Opening the demo…' : 'Open the demo'}
            </Button>
          </form>
        </div>
      </main>
      <footer className="w-full max-w-md mx-auto pb-8 text-center text-small text-fg-tertiary">
        A sample workspace for demonstrations. No calls are dialed and no emails are sent.
      </footer>
    </div>
  );
}

'use client';

import { useState, type FormEvent } from 'react';
import { Bell, Mail, Sparkles } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    const supabase = createClient();
    const { error: authErr } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (authErr) {
      setError(authErr.message);
      setLoading(false);
    }
  };

  const handleMagicLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError('');
    setLoading(true);
    const supabase = createClient();
    const { error: authErr } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setLoading(false);
    if (authErr) setError(authErr.message);
    else setSent(true);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAF9F5] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-[#D90036]">
          <Bell className="h-3.5 w-3.5" />
          Job Signals · VA &amp; Freelancer Edition
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-stone-900">Sign in to your dashboard</h1>
        <p className="mt-1.5 text-sm text-stone-600">
          Use your Gmail account so we can deliver daily hiring signal alerts straight to your inbox.
        </p>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={loading}
          className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-stone-900 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" />
          Continue with Google (Gmail)
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-stone-400">
          <div className="h-px flex-1 bg-stone-200" />
          <span>or sign in with magic link</span>
          <div className="h-px flex-1 bg-stone-200" />
        </div>

        {sent ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            Check <strong>{email}</strong> for your 1-click sign-in link.
          </div>
        ) : (
          <form onSubmit={handleMagicLink} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="h-11 w-full rounded-xl border border-stone-300 px-3.5 text-sm outline-none focus:border-stone-900"
            />
            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-stone-300 text-sm font-semibold text-stone-800 transition hover:bg-stone-100 disabled:opacity-60"
            >
              <Mail className="h-4 w-4" />
              Send Magic Link
            </button>
          </form>
        )}

        {error && <p className="mt-4 text-xs font-medium text-red-600">{error}</p>}
      </div>
    </div>
  );
}

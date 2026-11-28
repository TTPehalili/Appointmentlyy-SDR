'use client';

import * as React from 'react';
import { MoreHorizontal, RotateCcw } from 'lucide-react';
import { Button, Dialog, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { DEMO_SEED_ID_KEY, ensureDemoBrowserSeed } from '@/lib/leadStore';
import { wipeAllWorkspaceData } from '@/lib/tenantStorage';

type View = 'Manager' | 'Rep';
interface Profile {
  seedId: string;
  view: View;
  people: { manager: string; rep: string };
  company: { name: string };
}

const SEND_PATHS = ['/api/email/send', '/api/cadence/send-email'];

/**
 * Demo deployment bar (top of every app screen): it says this is the demo, switches between the Rep and Manager
 * views, and holds the owner's "Reset demo data". It also makes sure this browser has the seeded sample data, drops
 * stale local data after a reset, and turns every simulated send into a clear "Demo: not sent" toast.
 */
export function DemoBar() {
  const toast = useToast();
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const [switching, setSwitching] = React.useState<View | null>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [resetOpen, setResetOpen] = React.useState(false);
  const [adminPassword, setAdminPassword] = React.useState('');
  const [resetBusy, setResetBusy] = React.useState(false);
  const [resetError, setResetError] = React.useState<string | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  // Sample data for this browser, and a clean slate after "Reset demo data" (a new seed id).
  React.useEffect(() => {
    let live = true;
    fetch('/api/demo/profile', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((p: (Profile & { ok?: boolean }) | null) => {
        if (!live || !p?.ok) return;
        setProfile(p);
        let had: string | null = null;
        try {
          had = localStorage.getItem(DEMO_SEED_ID_KEY);
        } catch {}
        if (had && had !== p.seedId) {
          wipeAllWorkspaceData();
          try {
            localStorage.setItem(DEMO_SEED_ID_KEY, p.seedId);
          } catch {}
          window.location.reload();
          return;
        }
        ensureDemoBrowserSeed();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // Every simulated send says plainly that nothing left the demo.
  React.useEffect(() => {
    const w = window as typeof window & { __appyDemoFetch?: boolean };
    if (w.__appyDemoFetch) return;
    w.__appyDemoFetch = true;
    const real = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await real(input, init);
      try {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const path = new URL(url, window.location.origin).pathname;
        if (SEND_PATHS.includes(path) && res.ok) {
          res
            .clone()
            .json()
            .then((d: { notSent?: boolean }) => {
              if (d?.notSent) toast({ message: 'Demo: not sent. Nothing leaves the demo.' });
            })
            .catch(() => {});
        }
      } catch {}
      return res;
    };
  }, [toast]);

  React.useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const switchTo = async (view: View) => {
    if (!profile || view === profile.view || switching) return;
    setSwitching(view);
    try {
      const res = await fetch('/api/demo/role', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: view }) });
      if (!res.ok) throw new Error();
      // A full load: the other person's screens, data and permissions from scratch.
      window.location.assign('/dialer');
    } catch {
      setSwitching(null);
      toast({ message: 'Could not switch views. Try again.' });
    }
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetBusy(true);
    setResetError(null);
    try {
      const res = await fetch('/api/demo/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adminPassword }) });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; seedId?: string };
      if (!res.ok || !d.ok) {
        setResetError(d.error || 'Could not reset the demo.');
        return;
      }
      wipeAllWorkspaceData();
      try {
        if (d.seedId) localStorage.setItem(DEMO_SEED_ID_KEY, d.seedId);
      } catch {}
      window.location.assign('/dialer');
    } catch {
      setResetError('Network error. Try again.');
    } finally {
      setResetBusy(false);
    }
  };

  const view = profile?.view ?? 'Manager';
  return (
    <div
      data-testid="demo-bar"
      className="flex min-h-12 shrink-0 items-center gap-2 border-b border-line bg-subtle px-2 sm:px-4"
      role="region"
      aria-label="Demo controls"
    >
      <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-action-brand px-2 text-caption font-medium text-action-brand-fg">Demo</span>
      <span className="hidden min-w-0 truncate text-small text-fg-secondary md:inline">
        Sample workspace{profile ? `: ${profile.company.name}` : ''}. Nothing is dialed or sent.
      </span>
      <div role="radiogroup" aria-label="Demo view" className="ml-auto inline-flex shrink-0 items-center rounded-md border border-line bg-surface p-0.5">
        {(['Manager', 'Rep'] as View[]).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={view === v}
            disabled={!profile || Boolean(switching)}
            onClick={() => switchTo(v)}
            data-testid={`demo-view-${v.toLowerCase()}`}
            className={cn(
              'focus-ring inline-flex min-h-11 items-center rounded-[6px] px-3 text-small font-medium transition-colors duration-150 disabled:opacity-60',
              view === v ? 'bg-selected text-selected-fg shadow-xs' : 'text-fg-secondary hover:bg-subtle hover:text-fg',
            )}
          >
            {switching === v ? 'Switching…' : `${v} view`}
          </button>
        ))}
      </div>
      <div ref={menuRef} className="relative shrink-0">
        <button
          type="button"
          aria-label="Demo options"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
          data-testid="demo-menu"
          className="focus-ring inline-flex size-11 items-center justify-center rounded-md text-fg-secondary hover:bg-surface hover:text-fg"
        >
          <MoreHorizontal className="size-5" aria-hidden />
        </button>
        {menuOpen && (
          <div role="menu" className="absolute right-0 top-12 z-50 w-56 rounded-md border border-line bg-surface p-1 shadow-lg">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setResetOpen(true);
              }}
              data-testid="demo-reset-open"
              className="focus-ring flex min-h-11 w-full items-center gap-2 rounded-sm px-2 text-left text-body text-fg hover:bg-subtle"
            >
              <RotateCcw className="size-4" aria-hidden />
              Reset demo data
            </button>
          </div>
        )}
      </div>
      <Dialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset demo data"
        description="Puts every screen back to the original sample data for everyone using the demo. Owner only."
      >
        <form onSubmit={reset} className="flex flex-col gap-3">
          <label htmlFor="demo-admin-password" className="text-small font-medium text-fg">
            Admin password
          </label>
          <input
            id="demo-admin-password"
            type="password"
            autoComplete="off"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            className="focus-ring h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-body text-fg"
          />
          {resetError && (
            <p role="alert" className="text-small text-danger-fg">
              {resetError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="lg" className="min-h-11" onClick={() => setResetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" size="lg" className="min-h-11" disabled={resetBusy || !adminPassword} data-testid="demo-reset-submit">
              {resetBusy ? 'Resetting…' : 'Reset demo data'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

'use client';

import { DEMO_LOGIN, canViewAsRoles, setViewAsRole, signOutOnServer, useServerAuth } from '@/lib/authClient';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Camera, Check, ChevronsUpDown, KeyRound, LogOut, Settings } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useSession, type UserRole } from '@/lib/session';
import { Avatar } from '@/components/ui';
import { AvatarDialog } from '@/components/profile/AvatarDialog';
import { useMyAvatar } from '@/lib/avatarClient';

const ROLE_LABELS: Record<UserRole, string> = {
  Rep: 'Rep',
  Supervisor: 'Supervisor',
  Manager: 'Manager',
  Admin: 'Org admin',
  'Super Admin': 'Super admin',
};

const TEST_ROLES: UserRole[] = ['Rep', 'Supervisor', 'Manager', 'Admin', 'Super Admin'];

export function ProfileMenu({ collapsed }: { collapsed: boolean }) {
  const router = useRouter();
  const { repName, email, role, updateSession, logout } = useSession();
  const server = useServerAuth();
  // Staff demos: preview what each role sees (display only; the server keeps the real role).
  const canViewAs = DEMO_LOGIN || canViewAsRoles(server.identity);
  const [open, setOpen] = React.useState(false);
  const [photoOpen, setPhotoOpen] = React.useState(false);
  // Your photo in this workspace (the server applies defaults such as the founder's photo).
  const photo = useMyAvatar().src;
  const signedIn = server.status === 'signed-in';
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const item =
    'flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left text-body outline-none hover:bg-subtle focus-visible:bg-subtle [&_svg]:size-4';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        data-profile-menu
        title={collapsed ? `${repName} · ${ROLE_LABELS[role]}` : undefined}
        className={cn(
          'focus-ring flex h-11 w-full items-center gap-2.5 rounded-md transition-colors duration-150 hover:bg-subtle',
          collapsed ? 'justify-center' : 'px-2',
        )}
      >
        <Avatar name={repName} src={photo} size="sm" decorative={!collapsed} />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate text-body-strong text-fg">{repName}</span>
              <span className="block truncate text-small text-fg-tertiary">{ROLE_LABELS[role]}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-fg-tertiary" aria-hidden />
          </>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute bottom-full left-0 z-50 mb-1 w-64 animate-fade-in rounded-lg border border-line bg-surface p-1 shadow-md"
        >
          <div className="flex items-center gap-2.5 border-b border-line px-2 pb-2 pt-1.5">
            {signedIn ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setPhotoOpen(true);
                }}
                className="focus-ring group relative shrink-0 rounded-full"
                aria-label="Change photo"
                title="Change photo"
              >
                <Avatar name={repName} src={photo} decorative />
                <span className="absolute inset-0 hidden items-center justify-center rounded-full bg-ink-950/45 text-white group-hover:flex" aria-hidden>
                  <Camera className="size-3.5" />
                </span>
              </button>
            ) : (
              <Avatar name={repName} src={photo} decorative />
            )}
            <div className="min-w-0">
              <p className="truncate text-body-strong text-fg">{repName}</p>
              <p className="truncate text-small text-fg-tertiary">{email}</p>
            </div>
          </div>

          {/* Role switching is a demo/testing aid only; real roles come from the server. */}
          {canViewAs && <p className="px-2 pb-0.5 pt-2 text-group text-fg-tertiary">View as</p>}
          {canViewAs && TEST_ROLES.map((r) => (
            <button
              key={r}
              type="button"
              role="menuitemradio"
              aria-checked={role === r}
              onClick={() => {
                if (!DEMO_LOGIN) setViewAsRole(r === 'Super Admin' ? null : r);
                updateSession({ role: r });
                setOpen(false);
              }}
              className={cn(item, 'text-fg', role === r && 'bg-selected-soft font-medium text-selected-soft-fg hover:bg-selected-soft')}
            >
              <span className="flex-1">{ROLE_LABELS[r]}</span>
              {role === r && <Check className="text-selected-soft-fg" aria-hidden />}
            </button>
          ))}

          <div className="mt-1 border-t border-line pt-1">
            {signedIn && (
              <button
                type="button"
                role="menuitem"
                data-change-photo
                onClick={() => {
                  setOpen(false);
                  setPhotoOpen(true);
                }}
                className={cn(item, 'text-fg')}
              >
                <Camera className="text-fg-secondary" aria-hidden />
                Change photo
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                router.push('/settings');
              }}
              className={cn(item, 'text-fg')}
            >
              <Settings className="text-fg-secondary" aria-hidden />
              Settings
            </button>
            {/* Passwords are only ever changed on the server (Settings › Password). */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                router.push('/settings#password');
              }}
              className={cn(item, 'text-fg')}
            >
              <KeyRound className="text-fg-secondary" aria-hidden />
              Password
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                await signOutOnServer();
                logout();
                router.push('/login');
              }}
              className={cn(item, 'text-fg')}
            >
              <LogOut className="text-fg-secondary" aria-hidden />
              Sign out
            </button>
          </div>
        </div>
      )}

      {signedIn && <AvatarDialog open={photoOpen} onClose={() => setPhotoOpen(false)} name={repName} currentSrc={photo} />}
    </div>
  );
}

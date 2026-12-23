'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ThemeMode = 'light' | 'system' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'signals_theme_mode';
const ROOT_ID = 'signals-theme-root';
const MEDIA_QUERY = '(prefers-color-scheme: dark)';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'system' || value === 'dark';
}

function readStoredMode(): ThemeMode {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isThemeMode(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    return window.matchMedia(MEDIA_QUERY).matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function resolveTheme(mode: ThemeMode, systemTheme: ResolvedTheme): ResolvedTheme {
  return mode === 'system' ? systemTheme : mode;
}

/**
 * Inline boot script placed inside #signals-theme-root so the saved or OS theme
 * is applied synchronously during HTML parsing before first paint (zero flash).
 * Must also update document.documentElement because globals.css defines
 * `@custom-variant dark (&:where(.dark, .dark *));` — leaving `.dark` on <html>
 * would force all dark:* utilities to stay active even when Light mode is selected.
 */
const SIGNALS_THEME_BOOT_SCRIPT = `(function(){try{var el=document.getElementById('${ROOT_ID}');var h=document.documentElement;var m=localStorage.getItem('${STORAGE_KEY}');if(m!=='light'&&m!=='dark')m='system';var d=m==='dark'||(m==='system'&&window.matchMedia('${MEDIA_QUERY}').matches);if(h){h.classList.toggle('dark',d);h.setAttribute('data-theme',d?'dark':'light');h.style.colorScheme=d?'dark':'light';}if(el){el.classList.toggle('dark',d);el.setAttribute('data-theme',d?'dark':'light');el.style.colorScheme=d?'dark':'light';}}catch(e){}})();`;

interface SignalsThemeContextValue {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  setMode: (m: ThemeMode) => void;
}

const SignalsThemeContext = createContext<SignalsThemeContextValue>({
  mode: 'system',
  resolved: 'light',
  setMode: () => {},
});

export function SignalsThemeProvider({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>('light');

  const resolved: ResolvedTheme = resolveTheme(mode, systemTheme);

  // Sync initial preference & OS color scheme before browser paint.
  useIsomorphicLayoutEffect(() => {
    const stored = readStoredMode();
    const sys = getSystemTheme();
    setModeState(stored);
    setSystemTheme(sys);
  }, []);

  // Keep <html> in sync with Signals' resolved theme so Tailwind's
  // `@custom-variant dark (&:where(.dark, .dark *));` actually turns OFF in Light mode.
  useIsomorphicLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const isDark = resolved === 'dark';
    html.classList.toggle('dark', isDark);
    html.setAttribute('data-theme', resolved);
    html.style.colorScheme = resolved;
  }, [resolved]);

  // Listen for OS prefers-color-scheme changes (used when mode === 'system').
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(MEDIA_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light');
    };
    setSystemTheme(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Sync across browser tabs when localStorage changes.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      setModeState(readStoredMode());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage quota / privacy mode errors; theme still updates in memory.
    }
  }, []);

  const value = useMemo<SignalsThemeContextValue>(
    () => ({ mode, resolved, setMode }),
    [mode, resolved, setMode]
  );

  return (
    <SignalsThemeContext.Provider value={value}>
      <div
        id={ROOT_ID}
        data-theme={resolved}
        data-signals-theme={mode}
        suppressHydrationWarning
        className={
          resolved === 'dark'
            ? 'dark min-h-screen bg-[#FAF9F5] text-stone-900 dark:bg-[#0B0B0D] dark:text-stone-100'
            : 'min-h-screen bg-[#FAF9F5] text-stone-900 dark:bg-[#0B0B0D] dark:text-stone-100'
        }
        style={{ colorScheme: resolved }}
      >
        <script
          dangerouslySetInnerHTML={{ __html: SIGNALS_THEME_BOOT_SCRIPT }}
        />
        {children}
      </div>
    </SignalsThemeContext.Provider>
  );
}

export function useSignalsTheme(): {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  setMode: (m: ThemeMode) => void;
} {
  return useContext(SignalsThemeContext);
}

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemeMode;
  label: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}> = [
  { value: 'light', label: 'Light theme', Icon: Sun },
  { value: 'system', label: 'System theme', Icon: Monitor },
  { value: 'dark', label: 'Dark theme', Icon: Moon },
];

export function SignalsThemeToggle(): React.JSX.Element {
  const { mode, setMode } = useSignalsTheme();

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="inline-flex shrink-0 items-center rounded-lg border border-stone-200/90 bg-stone-100/80 p-0.5 dark:border-white/10 dark:bg-white/[0.04]"
    >
      {THEME_OPTIONS.map(({ value, label, Icon }) => {
        const active = mode === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            aria-pressed={active}
            aria-label={label}
            title={label}
            className={
              active
                ? 'inline-flex h-7 w-7 items-center justify-center rounded-md bg-white text-stone-900 shadow-xs ring-1 ring-stone-900/5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D90036]/40 dark:bg-[#232329] dark:text-stone-100 dark:ring-white/10'
                : 'inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-500 transition-colors duration-150 hover:text-stone-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D90036]/40 dark:text-stone-400 dark:hover:text-stone-100'
            }
          >
            <Icon className="h-3.5 w-3.5" aria-hidden={true} />
          </button>
        );
      })}
    </div>
  );
}

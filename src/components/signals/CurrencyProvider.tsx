'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Globe } from 'lucide-react';
import {
  FALLBACK_USD_RATES,
  formatConvertedPrice,
  getSelectableCurrencies,
  type CurrencyMeta,
} from '@/lib/currency';

const STORAGE_KEY = 'signals_currency_override';

interface CurrencyContextValue {
  currency: string;
  detectedCurrency: string;
  country: string;
  rate: number;
  rates: Record<string, number>;
  isAuto: boolean;
  loading: boolean;
  setCurrency: (code: string) => void;
  resetToAuto: () => void;
  formatPrice: (amountUsd: number, options?: { decimalsForUsd?: boolean }) => string;
  currencies: CurrencyMeta[];
}

const defaultFormatPrice = (amountUsd: number, options?: { decimalsForUsd?: boolean }) =>
  formatConvertedPrice(amountUsd, 'USD', 1, options);

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: 'USD',
  detectedCurrency: 'USD',
  country: 'US',
  rate: 1,
  rates: FALLBACK_USD_RATES,
  isAuto: true,
  loading: false,
  setCurrency: () => {},
  resetToAuto: () => {},
  formatPrice: defaultFormatPrice,
  currencies: getSelectableCurrencies('USD'),
});

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [country, setCountry] = useState('US');
  const [detectedCurrency, setDetectedCurrency] = useState('USD');
  const [overrideCurrency, setOverrideCurrency] = useState<string | null>(null);
  const [rates, setRates] = useState<Record<string, number>>(FALLBACK_USD_RATES);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && /^[A-Z]{3}$/.test(saved)) {
        setOverrideCurrency(saved);
      }
    } catch {
      // ignore storage errors
    }

    let cancelled = false;
    fetch('/api/currency', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            country?: string;
            detectedCurrency?: string;
            rates?: Record<string, number>;
          } | null
        ) => {
          if (cancelled || !data) return;
          if (data.country) setCountry(data.country);
          if (data.detectedCurrency) setDetectedCurrency(data.detectedCurrency);
          if (data.rates && typeof data.rates === 'object') {
            setRates({ ...FALLBACK_USD_RATES, ...data.rates, USD: 1 });
          }
        }
      )
      .catch(() => {
        // stay on USD fallback
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const currency = overrideCurrency || detectedCurrency || 'USD';
  const rate = currency === 'USD' ? 1 : (rates[currency] ?? FALLBACK_USD_RATES[currency] ?? 1);
  const isAuto = overrideCurrency === null;

  const setCurrency = (code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return;
    setOverrideCurrency(normalized);
    try {
      window.localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // ignore
    }
  };

  const resetToAuto = () => {
    setOverrideCurrency(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      detectedCurrency,
      country,
      rate,
      rates,
      isAuto,
      loading,
      setCurrency,
      resetToAuto,
      formatPrice: (amountUsd: number, options?: { decimalsForUsd?: boolean }) =>
        formatConvertedPrice(amountUsd, currency, rate, options),
      currencies: getSelectableCurrencies(detectedCurrency),
    }),
    [currency, detectedCurrency, country, rate, rates, isAuto, loading]
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

export function CurrencySwitcher({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const { currency, detectedCurrency, isAuto, setCurrency, resetToAuto, currencies } = useCurrency();

  return (
    <label
      className={`inline-flex h-8 items-center gap-1.5 rounded-md border border-stone-200/90 bg-white px-2 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-stone-200 dark:hover:bg-white/[0.08] ${className}`}
      title={isAuto ? `Auto-detected currency (${currency})` : `Manual currency (${currency})`}
    >
      <Globe className="h-3.5 w-3.5 shrink-0 text-stone-400 dark:text-stone-400" />
      <select
        aria-label="Select display currency"
        value={currency}
        onChange={(e) => {
          const val = e.target.value;
          if (val === '__AUTO__') {
            resetToAuto();
          } else {
            setCurrency(val);
          }
        }}
        className="cursor-pointer bg-transparent pr-1 text-xs font-medium text-stone-800 outline-none dark:bg-[#141417] dark:text-stone-100"
      >
        {!isAuto && (
          <option value="__AUTO__">
            Auto ({detectedCurrency})
          </option>
        )}
        {currencies.map((c) => (
          <option key={c.code} value={c.code}>
            {compact ? `${c.code} (${c.symbol})` : `${c.code} · ${c.symbol} — ${c.name}`}
          </option>
        ))}
      </select>
    </label>
  );
}

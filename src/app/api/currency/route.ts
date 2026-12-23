import { NextRequest, NextResponse } from 'next/server';
import { countryToCurrency, FALLBACK_USD_RATES } from '@/lib/currency';

export const dynamic = 'force-dynamic';

interface RatesCache {
  rates: Record<string, number>;
  updatedAt: string;
  expiresAt: number;
}

const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
let ratesCache: RatesCache | null = null;

async function getUsdRates(): Promise<{ rates: Record<string, number>; updatedAt: string; isFallback: boolean }> {
  const now = Date.now();
  if (ratesCache && ratesCache.expiresAt > now) {
    return { rates: ratesCache.rates, updatedAt: ratesCache.updatedAt, isFallback: false };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal,
      next: { revalidate: 43200 },
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as { result?: string; rates?: Record<string, number>; time_last_update_utc?: string };
      if (data?.rates && typeof data.rates === 'object' && typeof data.rates.USD === 'number') {
        const merged = { ...FALLBACK_USD_RATES, ...data.rates, USD: 1 };
        const updatedAt = data.time_last_update_utc || new Date().toISOString();
        ratesCache = {
          rates: merged,
          updatedAt,
          expiresAt: now + CACHE_TTL_MS,
        };
        return { rates: merged, updatedAt, isFallback: false };
      }
    }
  } catch {
    // Fall through to cached or static fallback rates
  }

  if (ratesCache) {
    return { rates: ratesCache.rates, updatedAt: ratesCache.updatedAt, isFallback: false };
  }

  return {
    rates: FALLBACK_USD_RATES,
    updatedAt: new Date().toISOString(),
    isFallback: true,
  };
}

function isPrivateOrLocalIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  return (
    !clean ||
    clean === '::1' ||
    clean === '127.0.0.1' ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('172.16.') ||
    clean.startsWith('172.17.') ||
    clean.startsWith('172.18.') ||
    clean.startsWith('172.19.') ||
    clean.startsWith('172.2') ||
    clean.startsWith('172.30.') ||
    clean.startsWith('172.31.') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('::ffff:127.')
  );
}

async function detectCountryFromIp(req: NextRequest): Promise<{ country: string; source: string }> {
  const queryCountry = req.nextUrl.searchParams.get('country');
  if (queryCountry && /^[a-zA-Z]{2}$/.test(queryCountry)) {
    return { country: queryCountry.toUpperCase(), source: 'query' };
  }

  const vercelCountry = req.headers.get('x-vercel-ip-country');
  if (vercelCountry && /^[a-zA-Z]{2}$/.test(vercelCountry) && vercelCountry.toUpperCase() !== 'XX') {
    return { country: vercelCountry.toUpperCase(), source: 'vercel-header' };
  }

  const cfCountry = req.headers.get('cf-ipcountry');
  if (cfCountry && /^[a-zA-Z]{2}$/.test(cfCountry) && cfCountry.toUpperCase() !== 'XX' && cfCountry.toUpperCase() !== 'T1') {
    return { country: cfCountry.toUpperCase(), source: 'cf-header' };
  }

  // Fallback IP geolocation lookup (used on non-Vercel hosts or local dev)
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip')?.trim() || '';
  const lookupUrl = isPrivateOrLocalIp(forwarded)
    ? 'https://ipwho.is/?fields=success,country_code'
    : `https://ipwho.is/${encodeURIComponent(forwarded)}?fields=success,country_code`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(lookupUrl, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as { success?: boolean; country_code?: string };
      if (data?.success && data.country_code && /^[a-zA-Z]{2}$/.test(data.country_code)) {
        return { country: data.country_code.toUpperCase(), source: 'ip-lookup' };
      }
    }
  } catch {
    // Fallback to US
  }

  return { country: 'US', source: 'fallback' };
}

export async function GET(req: NextRequest) {
  const [{ country, source }, { rates, updatedAt, isFallback }] = await Promise.all([
    detectCountryFromIp(req),
    getUsdRates(),
  ]);

  const rawCurrency = countryToCurrency(country);
  const detectedCurrency = typeof rates[rawCurrency] === 'number' ? rawCurrency : 'USD';

  return NextResponse.json(
    {
      country,
      detectedCurrency,
      rates,
      source,
      ratesUpdatedAt: updatedAt,
      isFallbackRates: isFallback,
    },
    {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
      },
    }
  );
}

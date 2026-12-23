export interface CurrencyMeta {
  code: string;
  symbol: string;
  name: string;
}

export const POPULAR_CURRENCIES: readonly CurrencyMeta[] = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'PHP', symbol: '₱', name: 'Philippine Peso' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar' },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham' },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit' },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah' },
  { code: 'THB', symbol: '฿', name: 'Thai Baht' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real' },
  { code: 'MXN', symbol: 'MX$', name: 'Mexican Peso' },
  { code: 'PKR', symbol: 'Rs', name: 'Pakistani Rupee' },
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc' },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar' },
] as const;

export const COUNTRY_TO_CURRENCY: Record<string, string> = {
  // North America
  US: 'USD',
  CA: 'CAD',
  MX: 'MXN',
  // Europe (Eurozone)
  AT: 'EUR',
  BE: 'EUR',
  CY: 'EUR',
  DE: 'EUR',
  EE: 'EUR',
  ES: 'EUR',
  FI: 'EUR',
  FR: 'EUR',
  GR: 'EUR',
  HR: 'EUR',
  IE: 'EUR',
  IT: 'EUR',
  LT: 'EUR',
  LU: 'EUR',
  LV: 'EUR',
  MT: 'EUR',
  NL: 'EUR',
  PT: 'EUR',
  SI: 'EUR',
  SK: 'EUR',
  // Europe (Non-Euro)
  GB: 'GBP',
  UK: 'GBP',
  CH: 'CHF',
  SE: 'SEK',
  NO: 'NOK',
  DK: 'DKK',
  PL: 'PLN',
  CZ: 'CZK',
  HU: 'HUF',
  RO: 'RON',
  BG: 'BGN',
  UA: 'UAH',
  TR: 'TRY',
  // Asia-Pacific
  PH: 'PHP',
  AU: 'AUD',
  NZ: 'NZD',
  SG: 'SGD',
  IN: 'INR',
  PK: 'PKR',
  BD: 'BDT',
  LK: 'LKR',
  MY: 'MYR',
  ID: 'IDR',
  TH: 'THB',
  VN: 'VND',
  JP: 'JPY',
  KR: 'KRW',
  HK: 'HKD',
  TW: 'TWD',
  CN: 'CNY',
  // Middle East & Africa
  AE: 'AED',
  SA: 'SAR',
  QA: 'QAR',
  IL: 'ILS',
  ZA: 'ZAR',
  NG: 'NGN',
  KE: 'KES',
  EG: 'EGP',
  MA: 'MAD',
  GH: 'GHS',
  // Latin America
  BR: 'BRL',
  CO: 'COP',
  AR: 'ARS',
  CL: 'CLP',
  PE: 'PEN',
};

/** Fallback USD exchange rates used if the live rate API is temporarily unavailable. */
export const FALLBACK_USD_RATES: Record<string, number> = {
  USD: 1,
  PHP: 58.0,
  AUD: 1.54,
  GBP: 0.79,
  EUR: 0.92,
  CAD: 1.38,
  SGD: 1.34,
  INR: 84.5,
  NZD: 1.69,
  AED: 3.67,
  ZAR: 18.2,
  MYR: 4.45,
  IDR: 15800,
  THB: 34.5,
  VND: 25400,
  JPY: 154,
  KRW: 1400,
  BRL: 5.8,
  MXN: 20.1,
  PKR: 278,
  NGN: 1650,
  KES: 129,
  CHF: 0.88,
  HKD: 7.78,
  TWD: 32.5,
  SEK: 10.8,
  NOK: 11.0,
  DKK: 6.9,
  PLN: 4.05,
  CZK: 23.6,
  HUF: 385,
  RON: 4.6,
  BGN: 1.8,
  UAH: 41.5,
  TRY: 34.5,
  SAR: 3.75,
  QAR: 3.64,
  ILS: 3.7,
  EGP: 49.5,
  MAD: 10.0,
  GHS: 15.8,
  BDT: 119.5,
  LKR: 292,
  CNY: 7.24,
  COP: 4350,
  ARS: 1000,
  CLP: 970,
  PEN: 3.78,
};

const ROUND_TO_100_CURRENCIES = new Set(['IDR', 'VND', 'COP', 'ARS', 'KRW', 'CLP']);

export function countryToCurrency(countryCode: string | null | undefined): string {
  if (!countryCode) return 'USD';
  const normalized = countryCode.trim().toUpperCase();
  return COUNTRY_TO_CURRENCY[normalized] ?? 'USD';
}

export function getCurrencySymbol(currencyCode: string): string {
  const known = POPULAR_CURRENCIES.find((c) => c.code === currencyCode);
  if (known) return known.symbol;
  try {
    const parts = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? currencyCode;
  } catch {
    return currencyCode;
  }
}

export function convertUsdAmount(amountUsd: number, currencyCode: string, rate: number): number {
  if (currencyCode === 'USD' || !Number.isFinite(rate) || rate <= 0) {
    return amountUsd;
  }
  const raw = amountUsd * rate;
  if (ROUND_TO_100_CURRENCIES.has(currencyCode) && raw >= 1000) {
    return Math.round(raw / 100) * 100;
  }
  return Math.round(raw);
}

export function formatConvertedPrice(
  amountUsd: number,
  currencyCode: string,
  rate: number,
  options?: { decimalsForUsd?: boolean }
): string {
  const code = (currencyCode || 'USD').toUpperCase();
  if (code === 'USD' || !Number.isFinite(rate) || rate <= 0) {
    if (options?.decimalsForUsd) {
      return `$${amountUsd.toFixed(2)}`;
    }
    return `$${amountUsd}`;
  }

  const converted = convertUsdAmount(amountUsd, code, rate);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'symbol',
      maximumFractionDigits: 0,
    }).format(converted);
  } catch {
    return `${code} ${converted.toLocaleString('en-US')}`;
  }
}

export function getSelectableCurrencies(detectedCurrency?: string): CurrencyMeta[] {
  const list = [...POPULAR_CURRENCIES];
  if (detectedCurrency && !list.some((c) => c.code === detectedCurrency)) {
    list.unshift({
      code: detectedCurrency,
      symbol: getCurrencySymbol(detectedCurrency),
      name: detectedCurrency,
    });
  }
  return list;
}

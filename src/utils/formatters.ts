import { CurrencyCode, ExchangeRateSource } from '../types/finance';

const CURRENCY_CACHE_KEY = 'bk_currency_pref';
const CURRENCY_CONFIG_KEY = 'bk_currency_config_v2';

export const DEFAULT_EXCHANGE_RATE = 280;

export interface CurrencyConfigCache {
  currency: CurrencyCode;
  exchangeRate: number;
  exchangeRateUpdatedAt?: string;
  exchangeRateSource: ExchangeRateSource;
}

let activeExchangeRate: number = DEFAULT_EXCHANGE_RATE;

export function normalizeExchangeRate(rate?: number): number {
  if (typeof rate === 'number' && Number.isFinite(rate) && rate >= 1 && rate <= 100000) {
    return Number(rate.toFixed(4));
  }
  return DEFAULT_EXCHANGE_RATE;
}

export function setActiveExchangeRate(rate?: number): void {
  activeExchangeRate = normalizeExchangeRate(rate);
}

export function getActiveExchangeRate(): number {
  return activeExchangeRate;
}

export function getCurrencySymbol(currency: CurrencyCode = 'Rs'): string {
  return currency === 'USD' ? '$' : 'Rs';
}

export function getCurrencyCodeLabel(currency: CurrencyCode = 'Rs'): string {
  return currency === 'USD' ? 'USD' : 'PKR';
}

export function getCurrencyFullLabel(currency: CurrencyCode = 'Rs'): string {
  return currency === 'USD' ? 'USD ($)' : 'PKR (Rs)';
}

export function getExcelCurrencyFormat(currency: CurrencyCode = 'Rs'): string {
  return currency === 'USD'
    ? '"$"#,##0.00;-"$"#,##0.00;"$"0.00'
    : '"Rs "#,##0;-"Rs "#,##0;"Rs "0';
}

export function loadCachedCurrencyConfig(): CurrencyConfigCache {
  const fallback: CurrencyConfigCache = {
    currency: 'Rs',
    exchangeRate: DEFAULT_EXCHANGE_RATE,
    exchangeRateUpdatedAt: undefined,
    exchangeRateSource: 'Manual',
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const rawJson = window.localStorage.getItem(CURRENCY_CONFIG_KEY);
    if (rawJson) {
      const parsed = JSON.parse(rawJson) as Partial<CurrencyConfigCache>;
      const currency: CurrencyCode = parsed.currency === 'USD' ? 'USD' : 'Rs';
      const exchangeRate = normalizeExchangeRate(parsed.exchangeRate);
      const exchangeRateSource: ExchangeRateSource =
        parsed.exchangeRateSource === 'Auto' ? 'Auto' : 'Manual';
      const exchangeRateUpdatedAt =
        typeof parsed.exchangeRateUpdatedAt === 'string' && parsed.exchangeRateUpdatedAt.length <= 64
          ? parsed.exchangeRateUpdatedAt
          : undefined;
      activeExchangeRate = exchangeRate;
      return { currency, exchangeRate, exchangeRateUpdatedAt, exchangeRateSource };
    }
    const legacy = window.localStorage.getItem(CURRENCY_CACHE_KEY);
    if (legacy === 'USD' || legacy === 'Rs') {
      return { ...fallback, currency: legacy };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function cacheCurrencyConfig(patch: Partial<CurrencyConfigCache>): CurrencyConfigCache {
  const current = loadCachedCurrencyConfig();
  const next: CurrencyConfigCache = {
    currency: patch.currency === 'USD' || patch.currency === 'Rs' ? patch.currency : current.currency,
    exchangeRate:
      patch.exchangeRate !== undefined
        ? normalizeExchangeRate(patch.exchangeRate)
        : current.exchangeRate,
    exchangeRateUpdatedAt:
      patch.exchangeRateUpdatedAt !== undefined
        ? patch.exchangeRateUpdatedAt
        : current.exchangeRateUpdatedAt,
    exchangeRateSource:
      patch.exchangeRateSource === 'Auto' || patch.exchangeRateSource === 'Manual'
        ? patch.exchangeRateSource
        : current.exchangeRateSource,
  };
  activeExchangeRate = next.exchangeRate;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CURRENCY_CONFIG_KEY, JSON.stringify(next));
      window.localStorage.setItem(CURRENCY_CACHE_KEY, next.currency);
    }
  } catch {
    // Ignore storage quota/access errors
  }
  return next;
}

export function loadCachedCurrencyPreference(): CurrencyCode {
  return loadCachedCurrencyConfig().currency;
}

export function cacheCurrencyPreference(currency: CurrencyCode): void {
  cacheCurrencyConfig({ currency });
}

/** Convert a PKR database amount into the selected display currency */
export function convertPkrToDisplay(
  pkrValue: number,
  currency: CurrencyCode = 'Rs',
  exchangeRate?: number
): number {
  const safe = Number.isFinite(pkrValue) ? pkrValue : 0;
  if (currency === 'USD') {
    const rate = normalizeExchangeRate(exchangeRate ?? activeExchangeRate);
    return safe / rate;
  }
  return safe;
}

/** Reverse-convert a user-entered display amount back into PKR base storage */
export function convertDisplayToPkr(
  displayValue: number,
  currency: CurrencyCode = 'Rs',
  exchangeRate?: number
): number {
  const safe = Number.isFinite(displayValue) ? displayValue : 0;
  if (currency === 'USD') {
    const rate = normalizeExchangeRate(exchangeRate ?? activeExchangeRate);
    return Math.round(safe * rate);
  }
  return Math.round(safe);
}

/** Format a PKR amount for pre-filling a numeric form input in the active currency */
export function formatInputFromPkr(
  pkrValue: number,
  currency: CurrencyCode = 'Rs',
  exchangeRate?: number
): string {
  const safe = Number.isFinite(pkrValue) ? pkrValue : 0;
  if (currency === 'USD') {
    return convertPkrToDisplay(safe, 'USD', exchangeRate).toFixed(2);
  }
  return String(Math.round(safe));
}

/** Format an already-converted display-currency value (for live form previews/ticks) */
export function formatRawMoney(displayValue: number, currency: CurrencyCode = 'Rs'): string {
  const safe = Number.isFinite(displayValue) ? displayValue : 0;
  if (currency === 'USD') {
    const abs = Math.abs(safe);
    const formatted = abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return safe < 0 ? `-$${formatted}` : `$${formatted}`;
  }
  const abs = Math.abs(Math.round(safe));
  const formatted = abs.toLocaleString('en-US');
  return safe < 0 ? `-Rs ${formatted}` : `Rs ${formatted}`;
}

/**
 * Format a PKR base amount from the database into the selected display currency.
 * - USD: divides PKR by exchangeRate and formats as $535.00 (2 decimals)
 * - Rs (PKR): formats directly as Rs 149,800 (0 decimals)
 */
export function formatMoney(
  pkrValue: number,
  currency: CurrencyCode = 'Rs',
  exchangeRate?: number
): string {
  const converted = convertPkrToDisplay(pkrValue, currency, exchangeRate);
  return formatRawMoney(converted, currency);
}

export function formatExchangeRateLabel(exchangeRate?: number): string {
  const rate = normalizeExchangeRate(exchangeRate ?? activeExchangeRate);
  return `1 USD = Rs ${rate.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRateUpdatedAt(iso?: string): string {
  if (!iso) return 'Not updated yet (default 280)';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Fetch the live USD -> PKR exchange rate on explicit user action only.
 * Uses free keyless endpoints (open.er-api.com primary, exchangerate-api v4 fallback).
 */
export async function fetchLiveUsdToPkrRate(): Promise<number> {
  const endpoints = [
    'https://open.er-api.com/v6/latest/USD',
    'https://api.exchangerate-api.com/v4/latest/USD',
  ];

  let lastError: Error | null = null;
  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { rates?: Record<string, unknown> };
      const pkrRaw = data?.rates?.PKR;
      const pkr = typeof pkrRaw === 'number' ? pkrRaw : Number(pkrRaw);
      if (Number.isFinite(pkr) && pkr > 1 && pkr < 100000) {
        return Number(pkr.toFixed(2));
      }
      throw new Error('Invalid PKR rate received');
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Failed to fetch live rate');
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw lastError ?? new Error('Could not fetch live rate');
}

export function getTodayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDisplayDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  return `${d}/${m}/${y}`;
}

export function formatTimestamp(ts: unknown, fallbackDate?: string): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    const dt = (ts as { toDate: () => Date }).toDate();
    return dt.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return formatDisplayDate(fallbackDate);
}

export function daysUntil(isoDate: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(target.getTime())) return 0;
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function isDateInRange(isoDate: string, start: string, end: string): boolean {
  if (!isoDate) return false;
  return isoDate >= start && isoDate <= end;
}

export function getDateRangeForPreset(
  preset: 'today' | 'week' | 'month' | 'year' | 'custom',
  customStart: string,
  customEnd: string
): { start: string; end: string } {
  const today = new Date();
  const toISO = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (preset === 'today') {
    const t = toISO(today);
    return { start: t, end: t };
  }
  if (preset === 'week') {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    return { start: toISO(start), end: toISO(today) };
  }
  if (preset === 'month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { start: toISO(start), end: toISO(today) };
  }
  if (preset === 'year') {
    const start = new Date(today.getFullYear(), 0, 1);
    return { start: toISO(start), end: toISO(today) };
  }
  return { start: customStart || '2000-01-01', end: customEnd || toISO(today) };
}

export function getMonthKey(isoDate: string): string {
  return isoDate && isoDate.length >= 7 ? isoDate.slice(0, 7) : 'Unknown';
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  if (!y || !m) return monthKey;
  const dt = new Date(Number(y), Number(m) - 1, 1);
  return dt.toLocaleString('en-US', { month: 'short', year: '2-digit' });
}

export async function hashPin(pin: string): Promise<string> {
  const enc = new TextEncoder().encode(`brandkrafte:${pin}`);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Compress an uploaded receipt/screenshot/logo image to stay well under
 * Firestore's 1MB document limit (typically 25–80KB JPEG data URL).
 */
export function compressImageFile(file: File, maxWidth = 640, maxChars = 160000): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        let quality = 0.72;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > maxChars && quality > 0.25) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > maxChars) {
          const small = document.createElement('canvas');
          small.width = Math.max(1, Math.round(canvas.width * 0.6));
          small.height = Math.max(1, Math.round(canvas.height * 0.6));
          const sctx = small.getContext('2d');
          sctx?.drawImage(canvas, 0, 0, small.width, small.height);
          dataUrl = small.toDataURL('image/jpeg', 0.55);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

import type { SupabaseClient } from '@supabase/supabase-js';
import type { MobileScreen, PageTone } from '@/lib/mobile/pageContract';
import { getCurrency } from '@/lib/currencies';
import { formatDate, formatDateTime, formatNumber, normalizeDigits } from '@/lib/locale';

export type PageLang = 'ar' | 'en' | 'fr';

/** A problem the reader can act on. `text` is already in their language. */
export class PageProblem extends Error {
  constructor(public code: string, public status: number, public text: string) { super(code); }
}

export type PageOwner = { userId: string; email?: string | null; client: SupabaseClient };

export type PageContext = {
  request: Request;
  lang: PageLang;
  params: URLSearchParams;
  /** Present on a POST. Every form value arrives as text. */
  action: string | null;
  id: string | null;
  reason: string | null;
  values: Record<string, string>;
  /** Signs the reader in with their own token, or stops with a clear message. */
  owner: () => Promise<PageOwner>;
};

export type PageBuilder = (context: PageContext) => Promise<MobileScreen>;

export function say(lang: PageLang, ar: string, en: string, fr: string) {
  return lang === 'ar' ? ar : lang === 'fr' ? fr : en;
}

export function money(value: number, currency: string, lang: PageLang) {
  const { decimals, symbolAr, symbolEn } = getCurrency(currency);
  const amount = signed(value, lang, decimals);
  return lang === 'en' ? `${symbolEn} ${amount}` : `${amount} ${lang === 'ar' ? symbolAr : symbolEn}`;
}

function signed(value: number, lang: PageLang, digits: number) {
  const text = formatNumber(Math.abs(value), lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return value < 0 && /[1-9]/.test(text) ? `−${text}` : text;
}

export function plain(value: number, lang: PageLang, digits = 2) {
  const text = formatNumber(Math.abs(value), lang, { maximumFractionDigits: digits });
  return value < 0 && /[1-9]/.test(text) ? `−${text}` : text;
}

/** A change with its sign, such as +1.9%. */
export function change(value: number, lang: PageLang, digits = 1) {
  const text = formatNumber(Math.abs(value), lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const sign = !/[1-9]/.test(text) ? '' : value < 0 ? '−' : '+';
  return `${sign}${text}%`;
}

export function toneOf(value: number): PageTone | undefined {
  return value > 0 ? 'rise' : value < 0 ? 'fall' : undefined;
}

export const day = (value: unknown, lang: PageLang) => formatDate(value, lang, { year: 'numeric', month: 'long', day: 'numeric' });
export const monthName = (value: unknown, lang: PageLang) => formatDate(value, lang, { year: 'numeric', month: 'long' });
/** Phones ask in one time zone; Kuwait is where the platform's readers are. */
export const moment = (value: unknown, lang: PageLang) => formatDateTime(value, lang, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuwait' });

export function numberFrom(value: string | undefined) {
  const text = normalizeDigits(value ?? '').replace(/[,٬\s]/g, '').replace('٫', '.');
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

export function invalid(lang: PageLang, ar: string, en: string, fr: string) {
  return new PageProblem('INVALID_REQUEST', 400, say(lang, ar, en, fr));
}

export function unavailable(lang: PageLang) {
  return new PageProblem('LOAD_UNAVAILABLE', 503, say(lang, 'تعذر تحميل البيانات. أعد المحاولة بعد قليل.', 'The data could not be loaded. Try again shortly.', 'Impossible de charger les données. Réessayez bientôt.'));
}

export function notSaved(lang: PageLang) {
  return new PageProblem('SAVE_UNAVAILABLE', 503, say(lang, 'ما انحفظ التغيير. أعد المحاولة.', 'The change was not saved. Try again.', 'La modification n’a pas été enregistrée. Réessayez.'));
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CURRENCY = /^[A-Z]{3}$/;
export const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

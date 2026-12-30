import { getCurrency } from '@/lib/currencies';
import { formatNumber } from '@/lib/locale';

/** The figure alone, so its unit can be set smaller beside it. */
export function amountText(value: number, currency: string, lang: string) {
  const { decimals } = getCurrency(currency);
  const text = formatNumber(Math.abs(value), lang, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  // A rounded zero carries no sign.
  return value < 0 && /[1-9]/.test(text) ? `−${text}` : text;
}

export function currencyUnit(currency: string, lang: string) {
  const { symbolAr, symbolEn } = getCurrency(currency);
  return lang === 'ar' ? symbolAr : symbolEn;
}

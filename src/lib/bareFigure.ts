const MAX_FIGURE_LENGTH = 40;
const CURRENCY = '(?:[$€£¥]|[A-Z]{3})';
const NUMBER = '\\d[\\d,]*(?:\\.\\d+)?';
const SIGN = '[+\\-\u2212]';
const BARE_FIGURE = new RegExp(
  `^(?:${SIGN}\\s?)?(?:${CURRENCY}\\s?)?(?:${SIGN}\\s?)?${NUMBER}\\s?(?:%|[KMBT]|${CURRENCY})?$`,
);

/**
 * True for a value made only of a number with its sign, percent, unit or
 * currency (`-1.30%`, `$3,556.20`, `KWD 12.500`). Dates, ranges and any value
 * that carries words are left to the surrounding text direction.
 */
export function isBareFigure(value: string | null | undefined): boolean {
  if (!value || value.length > MAX_FIGURE_LENGTH) return false;
  return BARE_FIGURE.test(value.trim());
}

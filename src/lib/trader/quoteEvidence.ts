import type { SfmMarketQuote } from '@/lib/sfm-market/types';

export function isCurrentSfmQuote(quote: SfmMarketQuote) {
  return quote.quality.state !== 'stale' && quote.quality.state !== 'unavailable'
    && quote.provenance.observation?.precision !== 'date'
    && quote.provenance.observation?.precision !== 'unknown'
    && quote.provenance.observation?.marketOpen !== false;
}

const NEW_YORK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Regular New York hours. On a holiday this says open, and the price is then named old rather than closed. */
function newYorkOpen(now: number) {
  const parts = Object.fromEntries(NEW_YORK.formatToParts(new Date(now)).map(part => [part.type, part.value])), minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return !['Sat', 'Sun'].includes(parts.weekday) && minutes >= 570 && minutes < 960;
}
/** A US stock's last price between sessions is the latest there is. Three days cover a weekend. */
function betweenUsSessions(quote: SfmMarketQuote, now: number) {
  const age = now - Date.parse(quote.provenance.observedAt ?? '');
  return quote.currency === 'USD' && /^[A-Z][A-Z.-]{0,9}$/.test(quote.symbol) && !quote.symbol.endsWith('-USD') && age >= 0 && age < 3.75 * 86_400_000 && !newYorkOpen(now);
}

export function referenceQuote(quote: SfmMarketQuote, now = Date.now()) {
  if (isCurrentSfmQuote(quote) || !quote.price || quote.price <= 0) return null;
  const observation = quote.provenance.observation;
  const kind = !quote.provenance.observedAt ? 'time_unknown'
    : observation?.precision === 'date' ? 'daily'
      : observation?.marketOpen === false || betweenUsSessions(quote, now) ? 'market_closed' : 'stale';
  return {
    kind, price: quote.price, change: quote.change, changePercent: quote.changePercent,
    volume: quote.volume, previousClose: quote.previousClose,
    observedAt: quote.provenance.observedAt, precision: observation?.precision ?? 'instant',
    quality: quote.quality.state,
  };
}

type EvidenceRow = {
  available?: boolean;
  price?: number | null;
  lastKnownPrice?: number | null;
  technicalAvailable?: boolean;
  chartAvailable?: boolean;
  signalAvailable?: boolean;
  dataSufficiency?: { sufficient?: boolean };
};

/** Count evidence separately from executable recommendations and directory placeholders. */
export function recommendationEvidence(rows: EvidenceRow[]) {
  const valid = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
  const current = (row: EvidenceRow) => row.available === true && valid(row.price);
  return {
    referencePriceCount: rows.filter(row => !current(row) && valid(row.lastKnownPrice)).length,
    historicalAnalysisCount: rows.filter(row => row.technicalAvailable === true).length,
    evidenceCount: rows.filter(row => current(row) || valid(row.lastKnownPrice) || row.chartAvailable === true || row.technicalAvailable === true).length,
    sufficientRecommendationCount: rows.filter(row => current(row) && row.signalAvailable === true && row.dataSufficiency?.sufficient === true).length,
  };
}

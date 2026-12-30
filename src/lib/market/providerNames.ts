const PROVIDER_NAMES: Record<string, string> = {
  gold_api: 'Gold API',
  fmp: 'Financial Modeling Prep',
  finnhub: 'Finnhub',
  twelve_data: 'Twelve Data',
  eodhd: 'EODHD',
  marketstack: 'Marketstack',
  kraken: 'Kraken',
  yahoo: 'Yahoo Finance',
};

/** The name shown next to a price or history. Unknown providers have none. */
export function marketProviderName(provider: string | null | undefined): string | null {
  return (provider && PROVIDER_NAMES[provider]) || null;
}

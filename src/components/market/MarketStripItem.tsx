'use client';

import { TrendingDown, TrendingUp } from 'lucide-react';
import { AssetIdentity } from '@/components/asset/AssetIdentity';
import type { GlobalMarketSector, GlobalMarketStripKind } from '@/lib/market/globalMarketStrips';
import { SECTOR_LABEL } from '@/lib/market/globalMarketStrips';
import type { Lang } from '@/lib/translations';
import { t } from '@/lib/translations';

export type MarketStripItemData = {
  symbol: string;
  name: string;
  sector?: GlobalMarketSector;
  assetType?: GlobalMarketStripKind;
  price: number | null;
  currency: string | null;
  changePercent: number | null;
  available: boolean;
  loading?: boolean;
  priceUnit?: 'fils';
};

type MarketStripItemProps = {
  item: MarketStripItemData;
  lang: Lang;
};

function localeWithLatinDigits(lang: Lang) {
  const base = lang === 'ar' ? 'ar' : lang === 'fr' ? 'fr' : 'en-US';
  return `${base}-u-nu-latn`;
}

const NUMBER_FORMATTERS = new Map<string, Intl.NumberFormat>();

function cachedNumberFormatter(key: string, options: Intl.NumberFormatOptions) {
  const existing = NUMBER_FORMATTERS.get(key);
  if (existing) return existing;
  const formatter = new Intl.NumberFormat(key.split('|')[0], options);
  NUMBER_FORMATTERS.set(key, formatter);
  return formatter;
}

function formatValue(value: number, currency: string | null, lang: Lang) {
  if (!currency) {
    // Forex rates and index points are not "an amount of a currency" --
    // render the bare formatted number so a EUR/USD rate never gets
    // stamped with a misleading currency symbol.
    const locale = localeWithLatinDigits(lang);
    return cachedNumberFormatter(`${locale}|number|${value >= 100 ? 'large' : 'small'}`, {
      numberingSystem: 'latn',
      maximumFractionDigits: value >= 100 ? 2 : 4,
    }).format(value);
  }
  try {
    const locale = localeWithLatinDigits(lang);
    return cachedNumberFormatter(`${locale}|currency|${currency}|${value >= 100 ? 'large' : 'small'}`, {
      style: 'currency',
      currency,
      numberingSystem: 'latn',
      maximumFractionDigits: value >= 100 ? 2 : 3,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(value >= 100 ? 2 : 3)}`;
  }
}

function formatPercent(value: number, lang: Lang) {
  const locale = localeWithLatinDigits(lang);
  const formatted = cachedNumberFormatter(`${locale}|percent`, {
    numberingSystem: 'latn',
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format(value);
  return `${value > 0 ? '+' : ''}${formatted}%`;
}

export function MarketStripItem({ item, lang }: MarketStripItemProps) {
  const unavailableLabel = t('global_markets_price_unavailable', lang);
  const missingLabel = item.loading ? (lang === 'ar' ? 'جارٍ التحميل…' : lang === 'fr' ? 'Chargement…' : 'Loading…') : unavailableLabel;
  const available = item.available && item.price !== null;
  const tone = !available || item.changePercent === null
    ? 'neutral'
    : item.changePercent > 0 ? 'up' : item.changePercent < 0 ? 'down' : 'neutral';
  const TrendIcon = tone === 'up' ? TrendingUp : tone === 'down' ? TrendingDown : null;
  const assetTypeLabels: Record<GlobalMarketStripKind, Record<Lang, string>> = {
    equity: { ar: 'سهم', en: 'Equity', fr: 'Action' },
    forex: { ar: 'فوركس', en: 'Forex', fr: 'Forex' },
    commodity: { ar: 'سلعة', en: 'Commodity', fr: 'Matière première' },
    crypto: { ar: 'عملة رقمية', en: 'Crypto', fr: 'Crypto' },
    index: { ar: 'مؤشر', en: 'Index', fr: 'Indice' },
  };
  const sectorLabel = item.sector
    ? SECTOR_LABEL[item.sector][lang]
    : item.assetType ? assetTypeLabels[item.assetType][lang] : '';

  return (
    <article className={`gm-strip-item is-${tone}`} dir="ltr">
      <div className="gm-strip-item-head">
        <AssetIdentity
          variant="avatar"
          symbol={item.symbol}
          name={item.name}
          size="xs"
          showName={false}
          className="gm-strip-item-logo"
        />
        <strong dir="ltr">{item.symbol}</strong>
      </div>
      <span className="gm-strip-item-name" dir="auto">{item.name}</span>
      <div className="gm-strip-item-values">
        <b dir="ltr">
          {available && item.price !== null ? (item.priceUnit === 'fils' ? `${formatValue(item.price, null, lang)} ${lang === 'ar' ? 'فلس' : 'fils'}` : formatValue(item.price, item.currency, lang)) : missingLabel}
        </b>
        <em className={`gm-strip-item-change is-${tone}`} dir="ltr">
          {TrendIcon ? <TrendIcon size={10} /> : null}
          {available && item.changePercent !== null ? formatPercent(item.changePercent, lang) : unavailableLabel}
        </em>
      </div>
      <span className="gm-strip-item-sector" dir="auto">{sectorLabel || '\u00a0'}</span>

      <style jsx>{`
        .gm-strip-item {
          inline-size: 150px;
          block-size: var(--gm-strip-item-height, 130px);
          min-block-size: var(--gm-strip-item-height, 130px);
          font-variant-numeric: tabular-nums;
          min-inline-size: min(136px, 100%);
          max-inline-size: min(150px, 100%);
          display: grid;
          align-content: start;
          gap: 4px;
          padding: 7px 8px 8px;
          border: 1px solid var(--border);
          border-radius: var(--radius-card);
          background: var(--surface);
          color: var(--foreground);
          box-shadow: var(--shadow-card);
          overflow: hidden;
          unicode-bidi: isolate;
        }

        .gm-strip-item-head {
          display: flex;
          align-items: center;
          gap: 6px;
          min-width: 0;
          block-size: 24px;
        }

        .gm-strip-item-head :global(.gm-strip-item-logo) {
          flex: 0 0 24px;
          inline-size: 24px;
          block-size: 24px;
        }

        .gm-strip-item-head strong {
          color: var(--foreground);
          font-size: var(--fs-caption, 12px);
          font-weight: 700;
          font-family: var(--font-data);
          line-height: var(--lh-caption, 18px);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .gm-strip-item-name {
          color: var(--foreground-muted);
          font-size: var(--fs-caption, 12px);
          font-weight: 400;
          line-height: var(--lh-caption, 18px);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .gm-strip-item-values {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          min-width: 0;
          margin-top: 2px;
        }

        .gm-strip-item-values b {
          min-width: 0;
          color: var(--foreground);
          font-size: var(--fs-caption, 12px);
          font-weight: 600;
          font-family: var(--font-data);
          line-height: var(--lh-caption, 18px);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .gm-strip-item-change {
          flex: 0 1 auto;
          min-inline-size: 0;
          overflow: hidden;
          text-overflow: ellipsis;
          display: inline-flex;
          align-items: center;
          gap: 2px;
          border-radius: var(--radius-pill);
          padding: 2px 5px;
          font-size: var(--fs-caption, 12px);
          font-style: normal;
          font-weight: 600;
          font-family: var(--font-data);
          line-height: var(--lh-caption, 18px);
          white-space: nowrap;
        }

        .gm-strip-item-change.is-up {
          background: var(--success-soft);
          color: var(--success);
        }

        .gm-strip-item-change.is-down {
          background: var(--danger-soft);
          color: var(--danger);
        }

        .gm-strip-item-change.is-neutral {
          background: var(--surface-muted);
          color: var(--foreground-secondary);
        }

        .gm-strip-item-sector {
          margin-top: 2px;
          color: var(--foreground-secondary);
          font-size: var(--fs-caption, 12px);
          font-weight: 500;
          line-height: var(--lh-caption, 18px);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .gm-strip-item-sector.is-unavailable {
          color: var(--foreground-muted);
          font-style: italic;
        }

        @media (max-width: 430px) {
          .gm-strip-item {
            inline-size: min(136px, 100%);
            block-size: var(--gm-strip-item-height, 110px);
            min-block-size: var(--gm-strip-item-height, 110px);
            gap: 2px;
            padding: 5px 7px;
          }
          .gm-strip-item-head { block-size: 20px; }
          .gm-strip-item-name { font-size: var(--fs-caption, 12px);line-height:var(--lh-caption, 18px); }
          .gm-strip-item-values { margin-top: 0; }
          .gm-strip-item-sector { margin-top: 0; font-size: var(--fs-caption, 12px);line-height:var(--lh-caption, 18px); }
          .gm-strip-item-change { padding: 1px 4px; }
          .gm-strip-item-head :global(.gm-strip-item-logo) {
            flex-basis: 20px;
            inline-size: 20px;
            block-size: 20px;
          }
        }
      `}</style>
    </article>
  );
}

export default MarketStripItem;

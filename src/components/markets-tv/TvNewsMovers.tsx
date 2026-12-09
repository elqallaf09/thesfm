'use client';
import { ChartNoAxesColumnDecreasing, ChartNoAxesColumnIncreasing, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { NEWS_MOVER_KEYS, emptyNewsMoverText, moverValue, newsMoverText, newsMoversPath, parseNewsMovers } from '@/lib/markets-tv/newsMovers';
import type { TvReceiverNewsChannel } from '@/lib/markets-tv/newsReceiver';
import type { TvLanguage } from '@/lib/markets-tv/types';
import { useTvResource } from './useTvResource';
import { TvAssetIcon } from './TvAssetIcon';
import './news-movers.css';

const categoryIcons = {
  gainers: TrendingUp,
  losers: TrendingDown,
  mostTraded: ChartNoAxesColumnIncreasing,
  leastTraded: ChartNoAxesColumnDecreasing,
};

const priceFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });

export function TvNewsMovers({ channel, language, revision, tickerPath = null, separate = false, expanded = false, onAvailable }: {
  channel: TvReceiverNewsChannel; language: TvLanguage; revision: number; tickerPath?: string | null;
  separate?: boolean; expanded?: boolean; onAvailable?: (available: boolean) => void;
}) {
  const path = newsMoversPath(channel, tickerPath);
  const resource = useTvResource<unknown>(path, 180000, '', revision);
  const data = useMemo(() => parseNewsMovers(resource.data, channel), [resource.data, channel]);
  const hasMovers = Boolean(data && NEWS_MOVER_KEYS.some(key => data.lists[key].length));
  useEffect(() => { onAvailable?.(hasMovers); }, [hasMovers, onAvailable]);
  return <section id="tv-news-movers-board" className="tv-news-movers" data-movers-channel={channel} data-expanded={expanded}
    hidden={separate && !expanded} aria-label={newsMoverText(language,'movers')} aria-busy={resource.loading}>
    <div className="tv-news-movers-grid">
      {NEWS_MOVER_KEYS.map(key => {
        const Icon = categoryIcons[key];
        const items = data?.lists[key];
        return <section key={key} className="tv-news-mover-card" data-mover-kind={key}>
          <h2><Icon aria-hidden="true" focusable="false" /><span>{newsMoverText(language, key)}</span></h2>
          {items?.length ? <ol>{items.map(item => <li key={[item.symbol, item.exchange, item.currency].join(':')}>
            <TvAssetIcon quote={{ symbol: item.symbol, name: item.name, exchange: item.exchange || null }}
              group={channel === 'cryptoNews' ? 'crypto' : undefined} />
            <span className="tv-news-mover-identity">
              <span className="tv-news-mover-quote">
                <strong title={item.name}><bdi>{item.name}</bdi></strong>
                <bdi className="tv-news-mover-price" dir="ltr">{priceFormat.format(item.price)} {item.currency}</bdi>
              </span>
              <span className="tv-news-mover-details">
                <small><bdi>{item.symbol}</bdi></small>
                <span className="tv-news-mover-metric"><bdi dir="ltr">{moverValue(item, key)}</bdi></span>
              </span>
            </span>
          </li>)}</ol> : <p className="tv-news-movers-empty">{emptyNewsMoverText(language, key, data, resource.loading, Boolean(resource.error))}</p>}
        </section>;
      })}
    </div>
    <p className="tv-news-movers-note">{newsMoverText(language,'partial')} · {newsMoverText(language,channel==='cryptoNews'?'cryptoVolume':'stocksVolume')}
      {data?.source && <span> · {data.source}</span>}
      {data?.updatedAt && <span> · <time dateTime={data.updatedAt}>{new Intl.DateTimeFormat('en-GB', {dateStyle:'short',timeStyle:'short',timeZone:'Asia/Kuwait'}).format(new Date(data.updatedAt))}</time></span>}
      {resource.error && <span> · {newsMoverText(language,'unavailable')}</span>}
    </p>
  </section>;
}

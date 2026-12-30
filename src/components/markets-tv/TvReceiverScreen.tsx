'use client';
import './receiver.css';
import './tv-list-screens.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RefreshCw } from 'lucide-react';
import type { TvLanguage, TvMarket, TvNews, TvQuote, TvSnapshot } from '@/lib/markets-tv/types';
import type { TvReceiverChannel } from '@/lib/markets-tv/receiver';
import { TvPageTicker } from './TvPageTicker';
import { TvNewsMovers } from './TvNewsMovers';
import { newsMoverText } from '@/lib/markets-tv/newsMovers';
import { TvReceiverNews } from './TvReceiverNews';
import { receiverText } from '@/lib/markets-tv/receiver';
import { TV_BROADCAST_PAGE_MS } from '@/lib/markets-tv/broadcast';
import { tvText } from '@/lib/markets-tv/i18n';
import { tvStripSourceCooling } from '@/lib/markets-tv/scene-display';
import { useTvResource } from './useTvResource';
import { TvStripQuote } from './TvStripQuote';

type Channel = Exclude<TvReceiverChannel, 'sessions' | 'investments'>;
type Props = { channel: Channel; language: TvLanguage; now: number; revision: number; playing: boolean;
  togglePlay: () => void; onQuote: (quote: TvQuote) => void; onStory: (story: TvNews) => void; onRefresh: () => void; onNewsTopics: () => void; onPaginationAvailable?: (available: boolean) => void };
const EMPTY_MARKETS: TvMarket[] = [];
const FOREX: TvMarket = { id: 'forex', group: 'forex', labelAr: 'أزواج العملات', labelEn: 'Currency pairs', labelFr: 'Paires de devises', count: 0, status: 'unknown' };
const KUWAIT: TvMarket = { id: 'BOURSA_KUWAIT', group: 'gulf', labelAr: 'بورصة الكويت', labelEn: 'Boursa Kuwait', labelFr: 'Bourse du Koweït', count: 0, status: 'unknown' };

export default function TvReceiverScreen({ channel, language, now, revision, playing, togglePlay, onQuote, onStory, onRefresh, onNewsTopics, onPaginationAvailable }: Props) {
  const newsOnly = channel !== 'allStocks' && channel !== 'kuwait' && channel !== 'forex';
  const catalog = useTvResource<{ markets: TvMarket[] }>(channel === 'allStocks' ? '/api/tv/catalog' : null, 300000, '', revision);
  const sourceMarkets = catalog.data?.markets || EMPTY_MARKETS;
  const markets = useMemo(() => sourceMarkets.filter(m => ['world','us','gulf','europe','asia'].includes(m.group)
    && !/XTAE|ISRAEL/i.test(m.id)), [sourceMarkets]);
  const [selected, setSelected] = useState(''), [marketIndex, setMarketIndex] = useState(0);
  const [cursors, setCursors] = useState<Record<string, number>>({});
  const [pageSize, setPageSize] = useState(6);
  const [compactNews, setCompactNews] = useState(false);
  const [moversExpanded, setMoversExpanded] = useState(false);
  const [moversAvailable, setMoversAvailable] = useState(false);
  const separateMovers = channel === 'kuwait' || compactNews;
  const hasNews = newsOnly || channel === 'kuwait';
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1200px), (max-height: 900px)');
    const fit = () => setCompactNews(query.matches);
    fit(); query.addListener(fit); return () => query.removeListener(fit);
  }, []);
  useEffect(() => {
    if (!hasNews || !separateMovers || !playing || !moversAvailable) return;
    const timer = setInterval(() => {
      if (document.hidden || document.querySelector('[data-tv-dialog]')) return;
      const focus = document.activeElement;
      if (focus?.closest('.tv-receiver-content, .tv-receiver-news-body, [data-tv-focus-key="news-movers-toggle"]')) return;
      setMoversExpanded(value => !value);
    }, TV_BROADCAST_PAGE_MS);
    return () => clearInterval(timer);
  }, [hasNews, separateMovers, playing, moversAvailable]);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 761px) and (max-height: 650px)');
    const fit = () => { setPageSize(query.matches ? 4 : 6); setCursors({}); };
    fit(); query.addListener(fit); return () => query.removeListener(fit);
  }, []);
  const market = channel === 'kuwait' ? KUWAIT : channel === 'forex' ? FOREX : markets.find(m => m.id === selected) || markets[marketIndex % Math.max(1, markets.length)];
  const page = market ? cursors[market.id] || 0 : 0;
  const snapshot = useTvResource<TvSnapshot>(!newsOnly && market
    ? `/api/tv/snapshot?group=${market.group}&market=${market.id}&page=${page}&pageSize=${pageSize}` : null, 30000, '', revision);
  const pages = Math.max(1, Math.ceil((snapshot.data?.directoryTotal ?? market?.count ?? 0) / pageSize));
  const sourceCooling = tvStripSourceCooling(snapshot.data?.quotes || [], snapshot.data?.retryAt, now);
  const canRotate = Boolean(!newsOnly && market && (pages > 1 || (channel === 'allStocks' && !selected && markets.length > 1)));
  useEffect(() => { if (!newsOnly) onPaginationAvailable?.(canRotate); }, [newsOnly, canRotate, onPaginationAvailable]);
  const step = useCallback((direction: number) => {
    if (!market) return;
    setCursors(current => ({ ...current, [market.id]: ((current[market.id] || 0) + direction + pages) % pages }));
    // In the all-markets broadcast each exchange gets airtime every cycle;
    // remember its batch instead of waiting hours to finish one large exchange.
    if (channel === 'allStocks' && !selected) setMarketIndex(value => (value + direction + markets.length) % Math.max(1, markets.length));
  }, [market, pages, channel, selected, markets.length]);
  useEffect(() => {
    if (!playing || moversExpanded || snapshot.error || sourceCooling || newsOnly || !market || (pages < 2 && (selected || markets.length < 2))) return;
    const timer = setInterval(() => { if (!document.hidden) step(1); }, TV_BROADCAST_PAGE_MS);
    return () => clearInterval(timer);
  }, [playing, moversExpanded, snapshot.error, sourceCooling, newsOnly, market, pages, selected, markets.length, step]);
  const t = (key: Parameters<typeof tvText>[1]) => tvText(language, key);
  const label = market ? language === 'ar' ? market.labelAr : language === 'fr' ? market.labelFr : market.labelEn : '—';
  const quotes = snapshot.data?.quotes || [];
  // Rows show when each price was seen; the header names where they came from.
  const sources = [...new Set(quotes.map(quote => quote.price === null ? null : quote.source).filter(Boolean))].join(' · ');
  return <main className={`tv-receiver-screen tv-receiver-${channel}${newsOnly ? ' tv-receiver-news-only' : ''}`}>
    <header className="tv-receiver-heading"><div><h1>{receiverText(language, channel)}</h1><p>{receiverText(language, channel === 'allStocks' ? 'allHelp' : channel === 'kuwait' ? 'kuwaitHelp' : channel === 'forex' ? 'forexHelp' : channel === 'shariaNews' ? 'shariaHelp' : 'newsHelp')}</p></div>
      <div className="tv-receiver-actions">
        {newsOnly && <button type="button" data-tv-focus-key="news-topics" aria-haspopup="dialog" onClick={onNewsTopics}>{receiverText(language, 'newsTopics')}</button>}
        {channel === 'allStocks' && <label>{receiverText(language, 'market')}<select value={selected} onChange={event => { setSelected(event.target.value); setCursors({}); }}>
          <option value="">{t('allMarkets')}</option>{markets.map(m => <option key={m.id} value={m.id}>{language === 'ar' ? m.labelAr : language === 'fr' ? m.labelFr : m.labelEn}</option>)}
        </select></label>}
        {hasNews && <button type="button" className="tv-news-movers-toggle" data-tv-focus-key="news-movers-toggle" aria-expanded={moversExpanded} aria-controls="tv-news-movers-board" onClick={() => setMoversExpanded(value => !value)}>{newsMoverText(language, moversExpanded ? 'backToNews' : 'movers')}</button>}
        <button aria-label={t(playing ? 'pause' : 'resume')} aria-pressed={playing} onClick={togglePlay}>{playing ? <Pause aria-hidden="true"/> : <Play aria-hidden="true"/>}</button>
        <button aria-label={t('refresh')} onClick={onRefresh}><RefreshCw aria-hidden="true"/></button>
      </div>
    </header>
    {newsOnly ? <TvReceiverNews language={language} channel={channel} now={now} revision={revision} onStory={onStory} onRefresh={onRefresh} playing={playing && !moversExpanded} onPaginationAvailable={onPaginationAvailable} separateMovers={separateMovers} moversExpanded={moversExpanded} onMoversAvailable={setMoversAvailable}/> : <div className="tv-receiver-content" hidden={moversExpanded}>
      <section className="tv-receiver-market" aria-busy={snapshot.loading || catalog.loading}>
        <header><h2>{label}</h2>{channel === 'kuwait' && sources && <span><bdi>{sources}</bdi></span>}<span>{t('coverage')}: <bdi>{snapshot.data ? `${snapshot.data.available} / ${snapshot.data.total}` : '—'}</bdi></span>
          <div><button aria-label={t('previous')} onClick={() => step(-1)} disabled={!market}><ChevronLeft aria-hidden="true"/></button><bdi>{page + 1} / {pages}</bdi><button aria-label={t('next')} onClick={() => step(1)} disabled={!market}><ChevronRight aria-hidden="true"/></button></div>
        </header>
        {(snapshot.error || catalog.error) && <p className="tv-receiver-notice" role="status">{t('error')} <button onClick={onRefresh}>{t('retry')}</button></p>}
        {quotes.length ? <div className="tv-receiver-quotes">{quotes.slice(0, pageSize).map(quote => <TvStripQuote key={`${quote.exchange}:${quote.symbol}`} quote={quote} group={market?.group || 'world'} language={language} now={now} duplicate={false} onQuote={onQuote}/>)}</div>
          : <div className="tv-receiver-empty" role="status">{t(snapshot.loading || catalog.loading ? 'loading' : 'noPrices')}</div>}
      </section>
      {channel === 'kuwait' && <TvReceiverNews language={language} channel={channel} now={now} revision={revision} onStory={onStory} onRefresh={onRefresh} playing={playing}/>}
    </div>}
    {channel === 'kuwait' && <TvNewsMovers channel="kuwait" language={language} revision={revision} separate expanded={moversExpanded} onAvailable={setMoversAvailable}/>}
    {!newsOnly && <TvPageTicker quotes={quotes} loading={snapshot.loading}/>}
  </main>;
}


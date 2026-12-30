'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';
import type { OverviewReading } from '@/lib/ai-analyst/overviewReadings';
import { aiAnalystLocale, aiAnalystNumber, aiAnalystTimestamp, type AiAnalystLocale } from './copy';
import { assetName, INDICES, marketSentence, OVERVIEW_COPY, readingSentence } from './overviewCopy';
import { parseEvents, parseMarket, parseNews, parseReadings, useFeed, type Feed } from './overviewFeeds';
import styles from './AiAnalystOverview.module.css';

const LOCALE_TAG = { ar: 'ar-KW-u-nu-latn', en: 'en-GB', fr: 'fr-FR' } as const;

function useOverviewCopy() {
  const { lang } = useLanguage();
  const locale = aiAnalystLocale(lang);
  return { locale, copy: OVERVIEW_COPY[locale] };
}

function price(locale: AiAnalystLocale, value: number) {
  const digits = value < 10 ? 3 : 2;
  return new Intl.NumberFormat(LOCALE_TAG[locale], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

function Percent({ locale, value }: { locale: AiAnalystLocale; value: number | null }) {
  if (value === null) return <span className={styles.muted}>—</span>;
  const shown = new Intl.NumberFormat(LOCALE_TAG[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(value);
  return <bdi dir="ltr" className={styles.change} data-direction={value > 0 ? 'up' : value < 0 ? 'down' : 'flat'}>{shown}%</bdi>;
}

function day(locale: AiAnalystLocale, value: string) {
  return new Intl.DateTimeFormat(LOCALE_TAG[locale], { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(value));
}

function Panel({ id, title, body, action, children }: { id: string; title: string; body?: string; action?: ReactNode; children: ReactNode }) {
  return <section className={styles.panel} aria-labelledby={id}>
    <header className={styles.panelHeader}><div><h2 id={id}>{title}</h2>{body ? <p>{body}</p> : null}</div>{action}</header>
    {children}
  </section>;
}

/** Keeps the room of the finished panel while it loads, so nothing below it moves when data arrives. */
function FeedState({ feed, slot, children }: { feed: Feed<unknown> & { reload: () => void }; slot?: 'market' | 'readings'; children: ReactNode }) {
  const { copy } = useOverviewCopy();
  return <div className={styles.slot} data-slot={slot} data-status={feed.status}>
    {feed.status === 'loading' ? <p className={styles.state} role="status">{copy.loading}</p>
      : feed.status === 'failed' ? <p className={styles.state} role="status">{copy.failed}<button type="button" onClick={feed.reload}><RefreshCw size={16} aria-hidden="true" />{copy.retry}</button></p>
        : children}
  </div>;
}

export function MarketPanel() {
  const { locale, copy } = useOverviewCopy();
  const feed = useFeed('/api/market-strips?ids=global_indices', parseMarket);
  const moves = INDICES.flatMap(index => {
    const move = feed.data?.moves.find(item => item.symbol === index.symbol);
    return move ? [{ ...move, name: index[locale] }] : [];
  });
  return <Panel id="ai-analyst-market-title" title={copy.market} body={marketSentence(locale, moves) || '\u00a0'}>
    <FeedState feed={feed} slot="market">
      <ul className={styles.indices}>{moves.map(item => <li key={item.symbol}>
        <span>{item.name}</span><strong dir="ltr">{price(locale, item.price)}</strong><Percent locale={locale} value={item.change} />
      </li>)}</ul>
      {feed.data?.updatedAt ? <p className={styles.footnote}>{copy.updated} {aiAnalystTimestamp(locale, feed.data.updatedAt)}</p> : null}
    </FeedState>
  </Panel>;
}

function ReadingDetails({ item }: { item: OverviewReading }) {
  const { locale, copy } = useOverviewCopy();
  const name = assetName(locale, item.symbol);
  const number = (value: number | null, digits = 1, suffix = '') => (value === null ? '—' : `${aiAnalystNumber(locale, value, digits)}${suffix}`);
  const { support, resistance, price: last } = item;
  const position = support !== null && resistance !== null && last !== null && resistance > support
    ? Math.min(100, Math.max(0, ((last - support) / (resistance - support)) * 100)) : null;
  const regime = item.regime && item.regime in copy.regimes ? copy.regimes[item.regime as keyof typeof copy.regimes] : '—';
  const facts: Array<[string, string]> = [
    [copy.regime, regime], [copy.agreement, number(item.agreementPercent, 0, '%')], [copy.risk, item.risk ? copy.risks[item.risk] : '—'],
    [copy.volatility, number(item.volatilityPercent, 1, '%')], [copy.drawdown, number(item.drawdownPercent, 1, '%')], [copy.rsi, number(item.rsi)],
  ];
  const evidence = [
    item.samples ? `${aiAnalystNumber(locale, item.samples)} ${copy.days}` : '',
    item.readingAsOf ? `${copy.asOf} ${day(locale, item.readingAsOf)}` : '',
    item.source ?? '',
  ].filter(Boolean).join(' · ');
  return <div className={styles.detailGrid} data-testid="ai-analyst-reading-details" aria-live="polite">
    <Panel id="ai-analyst-reading-title" title={name} body={[item.symbol, item.exchange].filter(Boolean).join(' · ')} action={<span className={styles.tone} data-tone={item.tone}>{copy.tones[item.tone]}</span>}>
      {item.tone === 'unavailable' ? <p>{copy.noHistory}</p> : <>
        <p>{readingSentence(locale, item)}</p>
        {position !== null ? <div className={styles.range}>
          <h3>{copy.range}</h3>
          <div className={styles.rangeTrack} dir="ltr" aria-hidden="true"><span style={{ left: `${position}%` }} /></div>
          <dl dir="ltr">
            <div><dt>{copy.support}</dt><dd>{price(locale, support!)}</dd></div>
            <div data-current="true"><dt>{copy.price}</dt><dd>{price(locale, last!)}</dd></div>
            <div><dt>{copy.resistance}</dt><dd>{price(locale, resistance!)}</dd></div>
          </dl>
        </div> : null}
        <dl className={styles.facts}>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>
        <p className={styles.footnote}>{evidence}</p>
      </>}
      <Link className={styles.action} prefetch={false} href={`/ai-analyst/analyze/${encodeURIComponent(item.symbol)}?assetType=${item.assetType}`}>{copy.open}</Link>
    </Panel>
    {item.strategies.length ? <Panel id="ai-analyst-strategies-title" title={copy.strategies} body={copy.strategiesBody}>
      <ul className={styles.scores}>{item.strategies.map(({ id, score }) => <li key={id}>
        <span>{copy.strategy[id as keyof typeof copy.strategy] ?? id}</span>
        <span className={styles.scoreTrack} aria-hidden="true"><span style={{ inlineSize: `${Math.min(100, Math.max(0, score))}%` }} /></span>
        <strong>{aiAnalystNumber(locale, score)}</strong>
      </li>)}</ul>
    </Panel> : null}
  </div>;
}

export function ReadingsPanel() {
  const { locale, copy } = useOverviewCopy();
  const feed = useFeed('/api/ai-analyst/readings', parseReadings);
  const [selected, setSelected] = useState('');
  const readings = feed.data ?? [];
  const current = readings.find(item => item.symbol === selected) ?? readings[0];
  return <>
    <Panel id="ai-analyst-readings-title" title={copy.readings} body={copy.readingsBody}>
      <FeedState feed={feed} slot="readings">
        <table className={styles.table}>
          <thead><tr>{[copy.asset, copy.price, copy.change, copy.trend, 'RSI', copy.risk, copy.reading].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{readings.map(item => <tr key={item.symbol} data-selected={item === current || undefined}>
            <td role="rowheader"><button type="button" aria-current={item === current || undefined} onClick={() => setSelected(item.symbol)}><strong>{assetName(locale, item.symbol)}</strong> <span dir="ltr">{item.symbol}</span></button></td>
            <td><bdi dir="ltr">{item.price === null ? '—' : price(locale, item.price)}</bdi> <span className={styles.currency}>{item.currency}</span></td>
            <td><Percent locale={locale} value={item.changePercent} /></td>
            <td data-label={copy.trend}>{item.trend ? copy.trends[item.trend] : '—'}</td>
            <td data-label="RSI"><bdi>{item.rsi === null ? '—' : aiAnalystNumber(locale, item.rsi, 1)}</bdi></td>
            <td data-label={copy.risk}>{item.risk ? copy.risks[item.risk] : '—'}</td>
            <td><span className={styles.tone} data-tone={item.tone}>{copy.tones[item.tone]}</span></td>
          </tr>)}</tbody>
        </table>
        <p className={styles.footnote}>{copy.note}</p>
      </FeedState>
    </Panel>
    {current ? <ReadingDetails item={current} /> : feed.status === 'loading' ? <div className={`${styles.panel} ${styles.detailsPending}`} aria-hidden="true" /> : null}
  </>;
}

export function NewsPanel() {
  const { locale, copy } = useOverviewCopy();
  const feed = useFeed(`/api/market-news?scope=general&impact=high&limit=20&lang=${locale}`, parseNews);
  return <Panel id="ai-analyst-news-title" title={copy.news} action={<Link className={styles.more} prefetch={false} href="/ai-analyst/news">{copy.allNews}</Link>}>
    <FeedState feed={feed}>
      {feed.data?.length ? <ul className={styles.lines}>{feed.data.map(item => <li key={item.id}>
        <a href={item.url} target="_blank" rel="noopener noreferrer" dir="auto">{item.title}</a>
        <span><bdi>{item.source}</bdi> · {aiAnalystTimestamp(locale, item.publishedAt)}</span>
      </li>)}</ul> : <p className={styles.state}>{copy.newsEmpty}</p>}
    </FeedState>
  </Panel>;
}

export function EventsPanel() {
  const { locale, copy } = useOverviewCopy();
  const feed = useFeed('/api/market/economic-calendar?impact=high', parseEvents);
  const country = (code: string) => {
    try { return new Intl.DisplayNames([LOCALE_TAG[locale]], { type: 'region' }).of(code) ?? code; } catch { return code; }
  };
  return <Panel id="ai-analyst-events-title" title={copy.events} action={<Link className={styles.more} prefetch={false} href="/ai-analyst/calendar">{copy.allEvents}</Link>}>
    <FeedState feed={feed}>
      {feed.data?.length ? <ul className={styles.lines}>{feed.data.map(item => <li key={item.id}>
        <strong dir="auto">{item.kind ? copy[item.kind] : item.title}</strong>
        <span>{[item.country ? country(item.country) : '', day(locale, item.at)].filter(Boolean).join(' · ')}</span>
      </li>)}</ul> : <p className={styles.state}>{copy.eventsEmpty}</p>}
    </FeedState>
  </Panel>;
}

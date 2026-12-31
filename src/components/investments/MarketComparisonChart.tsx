'use client';

import { useState, type PointerEvent } from 'react';
import type { MarketComparison } from '@/hooks/useLivePortfolio';
import { formatDate } from '@/lib/format';
import styles from './InvestmentCenter.module.css';

const WIDTH = 600, HEIGHT = 200, EDGE = 6;
export const signedPercent = (value: number, digits = 1) => { const text = Math.abs(value).toFixed(digits); return `${!/[1-9]/.test(text) ? '' : value < 0 ? '−' : '+'}${text}%`; };

/** Two lines of change in percent, oldest on the left in every language. */
export function MarketComparisonChart({ comparison, lang }: { comparison: MarketComparison; lang: 'ar' | 'en' | 'fr' }) {
  const [picked, setPicked] = useState<number | null>(null);
  const { days, mine, market, words } = comparison, last = days.length - 1, at = picked ?? last;
  const all = [0, ...mine, ...market], low = Math.min(...all), high = Math.max(...all), span = high - low || 1;
  const x = (index: number) => EDGE + (WIDTH - EDGE * 2) * index / Math.max(1, last), y = (value: number) => EDGE + (HEIGHT - EDGE * 2) * (high - value) / span;
  const path = (values: number[]) => values.map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join('');
  const pick = (event: PointerEvent<SVGSVGElement>) => { const box = event.currentTarget.getBoundingClientRect(); setPicked(Math.max(0, Math.min(last, Math.round((event.clientX - box.left) / box.width * last)))); };
  const line = (label: string, value: number, kind: string) => <li><i className={kind} aria-hidden="true" /><span dir="auto">{label}</span><bdi dir="ltr" className={value > 0 ? styles.up : value < 0 ? styles.down : undefined}>{signedPercent(value)}</bdi></li>;
  return (
    <section className={styles.panel}>
      <h2>{words.title}</h2>
      <ul className={styles.legend}>{line(words.mine, mine[at], styles.mineKey)}{line(words.market, market[at], styles.marketKey)}<li className={styles.day}>{formatDate(days[at], lang)}</li></ul>
      <svg className={styles.chart} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={`${words.title}: ${words.mine} ${signedPercent(mine[last])}، ${words.market} ${signedPercent(market[last])}`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setPicked(null)}>
        <line className={styles.zero} x1="0" x2={WIDTH} y1={y(0)} y2={y(0)} />
        {picked === null ? null : <line className={styles.cursor} x1={x(picked)} x2={x(picked)} y1="0" y2={HEIGHT} />}
        <path className={styles.marketLine} d={path(market)} />
        <path className={styles.mineLine} d={path(mine)} />
      </svg>
      <div className={styles.span} dir="ltr"><bdi dir={lang === 'ar' ? 'rtl' : 'ltr'}>{formatDate(days[0], lang)}</bdi><bdi dir={lang === 'ar' ? 'rtl' : 'ltr'}>{formatDate(days[last], lang)}</bdi></div>
      <p className={styles.note}>{words.note}</p>
    </section>
  );
}

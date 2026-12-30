'use client';

import { useCallback, useEffect, useState } from 'react';
import type { OverviewReading } from '@/lib/ai-analyst/overviewReadings';

export type Feed<T> = { status: 'loading' | 'failed'; data: null } | { status: 'ready'; data: T };

const record = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
const list = (value: unknown) => (Array.isArray(value) ? value.map(record) : []);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const finite = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Loads one public endpoint; `parse` returns null when the payload is unusable. */
export function useFeed<T>(url: string, parse: (payload: unknown) => T | null): Feed<T> & { reload: () => void } {
  const [feed, setFeed] = useState<Feed<T>>({ status: 'loading', data: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFeed({ status: 'loading', data: null });
    fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } })
      .then(async response => (response.ok ? parse(await response.json()) : null))
      .then(data => { if (!controller.signal.aborted) setFeed(data === null ? { status: 'failed', data: null } : { status: 'ready', data }); })
      .catch(() => { if (!controller.signal.aborted) setFeed({ status: 'failed', data: null }); });
    return () => controller.abort();
  }, [url, parse, attempt]);
  const reload = useCallback(() => setAttempt(value => value + 1), []);
  return { ...feed, reload };
}

export type MarketMove = { symbol: string; price: number; change: number };
export function parseMarket(payload: unknown): { updatedAt: string; moves: MarketMove[] } | null {
  const root = record(payload);
  const moves = Object.values(record(root.prices)).map(record).flatMap(item => {
    const price = finite(item.price);
    const change = finite(item.changePercent);
    return item.available === true && price !== null && change !== null ? [{ symbol: text(item.symbol), price, change }] : [];
  });
  return moves.length ? { updatedAt: text(root.lastUpdated), moves } : null;
}

export function parseReadings(payload: unknown): OverviewReading[] | null {
  const root = record(payload);
  return root.ok === true && Array.isArray(root.readings) && root.readings.length ? root.readings as OverviewReading[] : null;
}

export type NewsLine = { id: string; title: string; source: string; url: string; publishedAt: string };
export function parseNews(payload: unknown): NewsLine[] | null {
  const root = record(payload);
  if (root.ok !== true) return null;
  // Exchanges file routine notices, such as daily fund values, as high impact
  // without a reason. Only stories with a stated reason belong in this list.
  return list(root.items)
    .filter(item => text(item.whyItMatters) !== 'materiality_not_established')
    .map(item => ({ id: text(item.id), title: text(item.title), source: text(item.sourceName), url: text(item.url), publishedAt: text(item.publishedAt) }))
    .filter(item => item.id && item.title && /^https?:\/\//.test(item.url))
    .slice(0, 4);
}

const EVENT_KINDS = [
  ['gdp', /^gdp monthly/i], ['cpi', /^consumer price (?:inflation|index)/i], ['ppi', /^producer price (?:inflation|index)/i],
  ['jobs', /^employment situation/i], ['fed', /^federal reserve interest rate/i], ['ecb', /^european central bank interest rate/i],
] as const;
export type EventKind = (typeof EVENT_KINDS)[number][0] | null;
export type EventLine = { id: string; title: string; kind: EventKind; country: string; at: string };
export function parseEvents(payload: unknown): EventLine[] | null {
  const root = record(payload);
  if (root.ok !== true) return null;
  const seen = new Set<string>();
  return list(root.items).flatMap(item => {
    const title = text(item.title);
    const at = text(item.dateTimeUtc);
    // The statistics office lists the data file and methodology notes as
    // separate releases next to the headline number.
    if (!title || !Number.isFinite(Date.parse(at)) || /time series$|^research and developments/i.test(title)) return [];
    const kind: EventKind = EVENT_KINDS.find(([, pattern]) => pattern.test(title))?.[0] ?? null;
    const country = text(item.country);
    const key = `${kind ?? title}|${country}|${at}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ id: text(item.id) || key, title, kind, country, at }];
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 4);
}

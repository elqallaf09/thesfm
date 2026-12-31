import { beforeEach, expect, it, vi } from 'vitest';
import type { NormalizedNewsItem } from '@/lib/market-news/types';

type Row = Record<string, unknown>;
const store: Record<string, Map<string, Row>> = {}, writes: Array<{ table: string; op: string; rows: number }> = [];
const KEYS: Record<string, string> = { market_news_sources: 'source_id', market_news_story_clusters: 'id', market_news_articles: 'id' };
vi.mock('@/lib/server/adminAccess', () => ({ createServerSupabaseAdmin: () => ({
  from(table: string) {
    const rows = store[table] ??= new Map();
    const keyOf = (row: Row) => KEYS[table] ? String(row[KEYS[table]]) : JSON.stringify([row.cluster_id, row.article_id, row.symbol, row.market_code, row.sector]);
    return {
      select: (columns: string) => ({ in: async (column: string, values: string[]) => ({ data: [...rows.values()].filter(row => values.includes(String(row[column]))).map(row => Object.fromEntries(columns.split(',').map(name => [name, row[name] ?? null]))), error: null }) }),
      // Postgres answers with its own time format and key order.
      upsert: (batch: Row[]) => { writes.push({ table, op: 'upsert', rows: batch.length }); for (const row of batch) rows.set(keyOf(row), { ...rows.get(keyOf(row)), ...JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(row).reverse())).replace(/\.000Z"/g, '+00:00"')) }); return { select: async () => ({ data: batch, error: null }) }; },
      update: (values: Row) => ({ eq: async (_: string, id: string) => { writes.push({ table, op: 'update', rows: 1 }); rows.set(id, { ...rows.get(id), ...values }); return { error: null }; } }),
    };
  },
}) }));
import { persistNewsItems } from '@/lib/market-news/persistence';

const item = (id: string, change: Partial<NormalizedNewsItem> = {}) => ({
  id, providerId: 'rss', sourceId: 'publisher-a', sourceName: 'A', sourceType: 'financial_publication', sourceDomain: 'a.example', sourceReliability: 0.84567, sourcePriority: 2, isOfficial: false,
  title: `Story ${id}`, normalizedTitle: `story ${id}`, summary: 's', originalUrl: `https://a.example/${id}`, canonicalUrl: `https://a.example/${id}`, originalLanguage: 'en',
  publishedAt: '2026-12-30T08:00:00.000Z', updatedAt: null, fetchedAt: new Date().toISOString(), marketCodes: ['US'], exchangeCodes: ['NYSE'], countries: ['US'], sectors: ['tech'], industries: [], symbols: ['AAPL'], companyNames: ['Apple'],
  assetTypes: [], currencies: [], eventType: 'earnings', relevanceScore: 60, importanceScore: 70, confidenceScore: 0.123456, entityConfidenceScore: 0.9, entityConfidence: 0.9, sentiment: 'unknown', expectedImpact: 'medium', impactHorizon: 'short_term', impactReason: null,
  verificationStatus: 'single_source', corroboratingSourceCount: 0, duplicateGroupId: `story:${id}`, contentHash: id, processingStatus: 'completed', processingVersion: 'v1', ...change,
}) as unknown as NormalizedNewsItem;
const total = (table: string) => writes.filter(write => write.table === table).reduce((sum, write) => sum + write.rows, 0);

beforeEach(() => { for (const key of Object.keys(store)) delete store[key]; writes.length = 0; });

it('writes a story once, and nothing when the same feed returns', async () => {
  expect(await persistNewsItems([item('1'), item('2')], [], 'run-1')).toMatchObject({ saved: 2, available: true });
  expect(store.market_news_story_clusters.get('story:1')?.primary_article_id).toBe('1');
  expect([...store.market_news_article_symbols.values()]).toHaveLength(2);
  writes.length = 0;
  expect(await persistNewsItems([item('1', { fetchedAt: '2026-12-31T09:15:00.000Z' }), item('2')], [], 'run-2')).toMatchObject({ saved: 2, available: true });
  expect(writes).toEqual([]);
});

it('writes only the story that changed, with its links', async () => {
  await persistNewsItems([item('1'), item('2')]);
  writes.length = 0;
  await persistNewsItems([item('1', { symbols: ['AAPL', 'MSFT'] }), item('2')]);
  expect([total('market_news_story_clusters'), total('market_news_articles'), total('market_news_article_symbols')]).toEqual([1, 1, 2]);
  expect(store.market_news_articles.get('1')?.symbols).toEqual(['AAPL', 'MSFT']);
});

it('writes the links again when an earlier run was cut short', async () => {
  await persistNewsItems([item('1')]);
  store.market_news_processing_results.clear(); store.market_news_article_symbols.clear(); writes.length = 0;
  await persistNewsItems([item('1')]);
  expect([total('market_news_articles'), total('market_news_article_symbols'), total('market_news_processing_results')]).toEqual([0, 1, 1]);
});

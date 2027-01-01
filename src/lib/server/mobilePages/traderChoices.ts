import type { SupabaseClient } from '@supabase/supabase-js';
import { PORTFOLIO_SYMBOL } from '@/lib/server/portfolioAlert';
import { invalid, notSaved, unavailable, type PageLang } from './context';

/** What one reader watches and wants to hear about. Every query names the reader. */
export async function isWatched(db: SupabaseClient, userId: string, symbol: string) {
  const { data } = await db.from('market_watchlist').select('id').eq('user_id', userId).eq('symbol', symbol).limit(1);
  return (data ?? []).length > 0;
}

export async function setWatched(db: SupabaseClient, userId: string, symbol: string, name: string, on: boolean, lang: PageLang) {
  const { error } = on
    ? await db.from('market_watchlist').upsert({ user_id: userId, symbol, provider_symbol: symbol, asset_type: 'stock', name, currency: 'USD', country: 'US' }, { onConflict: 'user_id,symbol,asset_type' })
    : await db.from('market_watchlist').delete().eq('user_id', userId).eq('symbol', symbol);
  if (error) throw notSaved(lang);
}

export type TraderAlert = { id: string; symbol: string; condition_type: 'signal_change' | 'price_above' | 'price_below'; target_price: number | string | null; status: 'active' | 'triggered' | 'paused' | 'cancelled'; payload: Record<string, unknown> | null; created_at: string; triggered_at: string | null };
const MOST_ALERTS = 50;

export async function loadAlerts(db: SupabaseClient, userId: string, lang: PageLang): Promise<TraderAlert[]> {
  const { data, error } = await db.from('trader_alerts').select('id,symbol,condition_type,target_price,status,payload,created_at,triggered_at').eq('user_id', userId).in('status', ['active', 'triggered']).order('created_at', { ascending: false }).limit(100);
  if (error) throw unavailable(lang);
  // The alert on the whole portfolio is shown on the portfolio page.
  return (data as TraderAlert[]).filter(alert => alert.symbol !== PORTFOLIO_SYMBOL);
}

export async function hasReadingAlert(db: SupabaseClient, userId: string, symbol: string) {
  const { data } = await db.from('trader_alerts').select('id').eq('user_id', userId).eq('symbol', symbol).eq('condition_type', 'signal_change').eq('status', 'active').limit(1);
  return (data ?? []).length > 0;
}

export async function addAlert(db: SupabaseClient, userId: string, alert: { symbol: string; condition: TraderAlert['condition_type']; price?: number; reading?: string }, lang: PageLang) {
  const { count, error: failed } = await db.from('trader_alerts').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'active');
  if (failed) throw notSaved(lang);
  if ((count ?? 0) >= MOST_ALERTS) throw invalid(lang, `عندك ${MOST_ALERTS} تنبيه شغال، وهذا الحد. احذف واحد قبل.`, `You have ${MOST_ALERTS} active alerts, the most allowed. Delete one first.`, `Vous avez ${MOST_ALERTS} alertes actives, le maximum. Supprimez-en une d’abord.`);
  const { error } = await db.from('trader_alerts').insert({ user_id: userId, symbol: alert.symbol, market_id: 'US', condition_type: alert.condition, target_price: alert.price ?? null, status: 'active', payload: { lang, ...(alert.reading ? { reading: alert.reading } : {}) } });
  if (error) throw notSaved(lang);
}

/** Turns the reading alert on with the reading it starts from, or off with null. */
export async function setReadingAlert(db: SupabaseClient, userId: string, symbol: string, reading: string | null, lang: PageLang) {
  if (reading !== null) { if (!await hasReadingAlert(db, userId, symbol)) await addAlert(db, userId, { symbol, condition: 'signal_change', reading }, lang); return; }
  const { error } = await db.from('trader_alerts').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('user_id', userId).eq('symbol', symbol).eq('condition_type', 'signal_change').eq('status', 'active');
  if (error) throw notSaved(lang);
}

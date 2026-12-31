import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { HOLDING_COLUMNS, valuePortfolio, type Holding, type HoldingRow } from './portfolioValue';

/** One alert per reader on all their priced holdings together. It lives beside the stock alerts, under a name no stock has. */
export const PORTFOLIO_SYMBOL = 'PORTFOLIO';
export const DROP_PERCENT = 5;
type Lang = 'ar' | 'en' | 'fr';
type Baseline = Record<string, [quantity: number, value: number]>;
type Row = { id: string; user_id: string; payload: { lang?: Lang; baseline?: Baseline } | null };

export const baselineOf = (holdings: Holding[]): Baseline => Object.fromEntries(holdings.flatMap(item => item.live && item.quoteSymbol && item.quantity && item.value ? [[item.id, [item.quantity, item.value]]] : []));

/** Change since the alert was set, in percent, over holdings that were neither added to nor sold from. */
export function changeSince(baseline: Baseline, holdings: Holding[]): number | null {
  let before = 0, now = 0;
  for (const item of holdings) {
    const known = baseline[item.id];
    if (!known || !item.live || item.value === null || item.quantity !== known[0]) continue;
    before += known[1]; now += item.value;
  }
  return before > 0 ? (now / before - 1) * 100 : null;
}

const active = (db: SupabaseClient) => db.from('trader_alerts').select('id,user_id,payload').eq('symbol', PORTFOLIO_SYMBOL).eq('status', 'active');

export async function hasPortfolioAlert(db: SupabaseClient, userId: string) {
  const { data } = await active(db).eq('user_id', userId).limit(1);
  return (data ?? []).length > 0;
}

export async function setPortfolioAlert(db: SupabaseClient, userId: string, holdings: Holding[] | null, lang: Lang): Promise<boolean> {
  if (!holdings) return !(await db.from('trader_alerts').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('user_id', userId).eq('symbol', PORTFOLIO_SYMBOL).eq('status', 'active')).error;
  if (await hasPortfolioAlert(db, userId)) return true;
  const baseline = baselineOf(holdings);
  if (!Object.keys(baseline).length) return false;
  return !(await db.from('trader_alerts').insert({ user_id: userId, symbol: PORTFOLIO_SYMBOL, condition_type: 'price_below', target_price: null, status: 'active', payload: { lang, baseline } })).error;
}

/** Checks every active portfolio alert. Each is claimed before it is sent, so it is never sent twice. */
export async function deliverPortfolioAlerts(db: SupabaseClient): Promise<{ checked: number; sent: number }> {
  const { data, error } = await active(db).order('created_at').limit(40);
  if (error) throw new Error('ALERTS_UNAVAILABLE');
  let sent = 0;
  for (const alert of data as Row[]) {
    const { data: rows, error: failed } = await db.from('investment_items').select(HOLDING_COLUMNS).eq('user_id', alert.user_id).limit(300);
    if (failed || !alert.payload?.baseline) continue;
    const change = changeSince(alert.payload.baseline, (await valuePortfolio(rows as unknown as HoldingRow[])).holdings);
    if (change === null || change > -DROP_PERCENT) continue;
    const at = new Date().toISOString(), amount = Math.abs(change).toFixed(1), { lang } = alert.payload;
    const claimed = await db.from('trader_alerts').update({ status: 'triggered', triggered_at: at, updated_at: at }).eq('id', alert.id).eq('status', 'active').select('id');
    if (claimed.error || !claimed.data?.length) continue;
    const saved = await db.from('notifications').insert({ user_id: alert.user_id, type: 'portfolio_alert', title: lang === 'en' ? 'Your portfolio' : lang === 'fr' ? 'Votre portefeuille' : 'محفظتك',
      message: lang === 'en' ? `Your holdings fell ${amount}% since you set this alert.` : lang === 'fr' ? `Vos titres ont baissé de ${amount} % depuis la création de l’alerte.` : `نزلت أسهمك ${amount}% من يوم فعّلت التنبيه.`,
      read: false, status: 'unread', severity: 'warning', source_module: 'investments', source_id: alert.id, link: '/investments', action_url: '/investments' });
    if (saved.error) { await db.from('trader_alerts').update({ status: 'active', triggered_at: null }).eq('id', alert.id); continue; }
    sent += 1;
  }
  return { checked: (data ?? []).length, sent };
}

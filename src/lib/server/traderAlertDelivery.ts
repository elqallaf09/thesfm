import type { SupabaseClient } from '@supabase/supabase-js';
import type { StockAnalysisResult } from '@/lib/trader/types';

type Lang = 'ar' | 'en' | 'fr';
type ActiveAlert = { id: string; user_id: string; symbol: string; condition_type: string; target_price: number | string | null; payload: Record<string, unknown> | null };
type Scanned = Pick<StockAnalysisResult, 'symbol' | 'signal' | 'currentPrice' | 'dataTimestamp'>;
const STALE_MS = 5 * 86_400_000;
const SIDES: Record<Lang, Record<string, string>> = { ar: { buy: 'شراء', sell: 'بيع', hold: 'انتظار' }, en: { buy: 'buy', sell: 'sell', hold: 'wait' }, fr: { buy: 'achat', sell: 'vente', hold: 'attente' } };

/** The words of a met alert, or null while it waits. */
export function alertResult(alert: Pick<ActiveAlert, 'condition_type' | 'target_price' | 'payload'>, reading: Scanned, now = Date.now()): string | null {
  if (!Number.isFinite(reading.currentPrice) || now - Date.parse(reading.dataTimestamp) > STALE_MS) return null;
  const lang: Lang = alert.payload?.lang === 'en' || alert.payload?.lang === 'fr' ? alert.payload.lang : 'ar', price = String(Number(reading.currentPrice.toFixed(reading.currentPrice < 10 ? 3 : 2)));
  if (alert.condition_type === 'signal_change') {
    const before = String(alert.payload?.reading ?? '');
    if (!before || before === reading.signal) return null;
    const sides = SIDES[lang], from = sides[before] ?? before, to = sides[reading.signal];
    return lang === 'en' ? `Reading changed from ${from} to ${to}` : lang === 'fr' ? `Lecture passée de ${from} à ${to}` : `تغيرت القراءة من ${from} إلى ${to}`;
  }
  const target = Number(alert.target_price);
  if (alert.target_price === null || !Number.isFinite(target)) return null;
  if (alert.condition_type === 'price_above' ? reading.currentPrice < target : alert.condition_type !== 'price_below' || reading.currentPrice > target) return null;
  return lang === 'en' ? `Price is ${price}` : lang === 'fr' ? `Cours à ${price}` : `وصل السعر ${price}`;
}

/** Sends the alerts met by one scan. An alert is claimed before it is sent, so two scans never send it twice. */
export async function deliverTraderAlerts(db: SupabaseClient, results: Scanned[]): Promise<{ sent: number }> {
  const { data, error } = await db.from('trader_alerts').select('id,user_id,symbol,condition_type,target_price,payload').eq('status', 'active').in('condition_type', ['signal_change', 'price_above', 'price_below']).order('created_at').limit(1000);
  if (error) throw new Error('ALERTS_UNAVAILABLE');
  const readings = new Map(results.map(result => [result.symbol, result]));
  let sent = 0;
  for (const alert of data as ActiveAlert[]) {
    const reading = readings.get(alert.symbol), result = reading ? alertResult(alert, reading) : null;
    if (!result) continue;
    const at = new Date().toISOString();
    const claimed = await db.from('trader_alerts').update({ status: 'triggered', triggered_at: at, updated_at: at, payload: { ...alert.payload, result } }).eq('id', alert.id).eq('status', 'active').select('id');
    if (claimed.error || !claimed.data?.length) continue;
    const saved = await db.from('notifications').insert({ user_id: alert.user_id, type: 'trader_alert', title: alert.symbol, message: result, read: false, status: 'unread', severity: 'info', source_module: 'trader', source_id: alert.id, link: '/thesfm-trader-own', action_url: '/thesfm-trader-own', metadata: { symbol: alert.symbol, condition: alert.condition_type } });
    if (saved.error) { await db.from('trader_alerts').update({ status: 'active', triggered_at: null, payload: alert.payload }).eq('id', alert.id); continue; }
    sent += 1;
  }
  return { sent };
}

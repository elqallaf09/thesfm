import { NextRequest } from 'next/server';
import { GET as loadKeys, POST as changeKeys } from '@/app/api/integrations/keys/route';
import { GET as loadMarkets } from '@/app/api/markets/route';
import type { MobileScreen, PageBlock } from '@/lib/mobile/pageContract';
import { getEconomicCalendar } from '@/lib/providers/economic-calendar';
import { day, invalid, moment, notSaved, numberFrom, PageProblem, say, unavailable, type PageContext } from './context';

const MARKETS: Array<[string, string, string, string]> = [
  ['kuwait', 'الكويت', 'Kuwait', 'Koweït'], ['saudi', 'السعودية', 'Saudi Arabia', 'Arabie saoudite'], ['uae', 'الإمارات', 'UAE', 'Émirats'], ['qatar', 'قطر', 'Qatar', 'Qatar'], ['bahrain', 'البحرين', 'Bahrain', 'Bahreïn'], ['oman', 'عمان', 'Oman', 'Oman'],
  ['us-stocks', 'أمريكا', 'United States', 'États-Unis'], ['europe', 'أوروبا', 'Europe', 'Europe'], ['asia', 'آسيا', 'Asia', 'Asie'], ['etfs', 'الصناديق', 'Funds', 'Fonds'], ['crypto', 'العملات الرقمية', 'Crypto', 'Crypto'], ['commodities', 'السلع', 'Commodities', 'Matières premières'], ['forex', 'العملات', 'Currencies', 'Devises'], ['indices', 'المؤشرات', 'Indices', 'Indices'],
];

/** The directory writes pairs such as EURUSD; the price source reads EURUSD=X and BTC-USD. */
export function priceSymbol(symbol: string, provider: string | undefined, market: string) {
  const code = (provider || symbol).toUpperCase();
  if (market === 'crypto') return code.replace(/\/?-?USDT?$/, '-USD');
  if (market === 'forex') return /^[A-Z]{3}\/?[A-Z]{3}$/.test(code) ? `${code.replace('/', '')}=X` : code;
  return code;
}

type Listing = { symbol: string; displaySymbol?: string; providerSymbol?: string; name?: string; displayName?: string; currency?: string };
export async function marketsPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, request } = context, query = (params.get('q') ?? '').trim().slice(0, 60);
  const market = MARKETS.find(([id]) => id === params.get('market'))?.[0] ?? 'kuwait', page = Math.min(300, Math.max(1, Math.trunc(Number(params.get('page')) || 1)));
  const url = new URL('/api/markets', request.url);
  for (const [key, value] of Object.entries({ market, page, limit: 40, quality: 'complete', ...(query ? { search: query } : {}) })) url.searchParams.set(key, String(value));
  const response = await loadMarkets(new NextRequest(url, { headers: { 'x-forwarded-for': request.headers.get('x-forwarded-for') ?? '' } }));
  if (!response.ok) throw unavailable(lang);
  const body = await response.json() as { markets?: Listing[]; pagination?: { hasMore?: boolean } };
  const clean = (name: string) => name.replace(/\s+(Common Stock|Ordinary Shares|Class [A-Z] Common Stock)$/i, '');
  return {
    title: say(lang, 'دليل الأسواق', 'Market directory', 'Répertoire des marchés'),
    blocks: [
      { kind: 'form', method: 'GET', submit: say(lang, 'ابحث', 'Search', 'Rechercher'), fields: [
        { key: 'market', type: 'choice', label: say(lang, 'السوق', 'Market', 'Marché'), value: market, options: MARKETS.map(([value, ar, en, fr]) => ({ value, label: say(lang, ar, en, fr) })) },
        { key: 'q', type: 'text', label: say(lang, 'الاسم أو الرمز', 'Name or symbol', 'Nom ou symbole'), value: query },
      ] },
      { kind: 'rows', empty: say(lang, 'ما فيه نتائج في هذا السوق.', 'Nothing found in this market.', 'Aucun résultat sur ce marché.'), items: [
        ...(body.markets ?? []).map(row => { const symbol = row.displaySymbol || row.symbol, name = clean(row.displayName || row.name || symbol); return { id: symbol, title: name, detail: symbol, link: { page: 'asset', params: { symbol: priceSymbol(symbol, row.providerSymbol, market), name } } }; }),
        ...(body.pagination?.hasMore ? [{ id: 'next', title: say(lang, 'النتائج التالية', 'Next results', 'Résultats suivants'), link: { page: 'markets', params: { market, q: query, page: String(page + 1) } } }] : []),
      ] },
    ],
  };
}

export async function calendarPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, impact = params.get('impact') === 'all' ? 'all' : 'high', now = Date.now();
  const iso = (offset: number) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
  const { data } = await getEconomicCalendar({ from: iso(-1), to: iso(7) }).catch(() => { throw unavailable(lang); });
  const events = data.filter(event => impact === 'all' || String(event.impact).toLowerCase() === 'high').sort((left, right) => left.dateTimeUtc.localeCompare(right.dateTimeUtc)).slice(0, 80);
  const figure = (value: unknown, unit: string | null | undefined) => value === null || value === undefined || value === '' ? null : `${value}${unit === '%' && !String(value).endsWith('%') ? '%' : ''}`;
  return {
    title: say(lang, 'التقويم الاقتصادي', 'Economic calendar', 'Calendrier économique'),
    blocks: [
      { kind: 'form', method: 'GET', submit: say(lang, 'عرض', 'Show', 'Afficher'), note: say(lang, 'من أمس إلى أسبوع قدام، بتوقيت الكويت.', 'From yesterday to a week ahead, Kuwait time.', 'D’hier à une semaine, heure du Koweït.'), fields: [{ key: 'impact', type: 'choice', label: say(lang, 'الأهمية', 'Importance', 'Importance'), value: impact, options: [{ value: 'high', label: say(lang, 'المهمة', 'Important', 'Importants') }, { value: 'all', label: say(lang, 'الكل', 'All', 'Tous') }] }] },
      { kind: 'rows', empty: say(lang, 'ما فيه أحداث في هذي الفترة.', 'No events in this period.', 'Aucun événement sur cette période.'), items: events.map(event => {
        const actual = figure(event.actual, event.unit), forecast = figure(event.forecast, event.unit), previous = figure(event.previous, event.unit);
        return { id: event.id, title: event.title, detail: [moment(event.dateTimeUtc, lang), event.currency ?? event.country].filter(Boolean).join(' · '), value: actual ?? forecast ?? undefined,
          valueDetail: actual ? forecast ? say(lang, `المتوقع ${forecast}`, `Forecast ${forecast}`, `Prévu ${forecast}`) : say(lang, 'الفعلي', 'Actual', 'Réel') : forecast ? say(lang, 'المتوقع', 'Forecast', 'Prévu') : previous ? say(lang, `السابق ${previous}`, `Previous ${previous}`, `Précédent ${previous}`) : undefined };
      }) },
    ],
  };
}

type Key = { id: string; label: string; scopes: string[]; expires_at: string; revoked_at: string | null; last_used_at: string | null };
export async function integrationsPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values, request } = context;
  await context.owner();
  const forward = (body?: unknown) => new NextRequest(new URL('/api/integrations/keys', request.url), { method: body ? 'POST' : 'GET', headers: { authorization: request.headers.get('authorization') ?? '', ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  let message: string | undefined, secret: PageBlock[] = [];
  const scope = { read: say(lang, 'قراءة المحفظة', 'Read portfolio', 'Lire le portefeuille'), alerts: say(lang, 'قراءة التنبيهات', 'Read alerts', 'Lire les alertes'), write: say(lang, 'استقبال لقطات من MT5', 'Receive MT5 snapshots', 'Recevoir les données MT5') };
  if (context.action === 'create') {
    const label = values.label?.trim().slice(0, 80), days = numberFrom(values.days), scopes = [...(values.read === 'true' ? ['portfolio:read'] : []), ...(values.alerts === 'true' ? ['notifications:read'] : []), ...(values.write === 'true' ? ['snapshots:write'] : [])];
    if (!label || !scopes.length || !days || !Number.isInteger(days) || days < 1 || days > 90) throw invalid(lang, 'اكتب اسم الأداة، واختر صلاحية واحدة على الأقل، ومدة من 1 إلى 90 يوم.', 'Name the tool, choose at least one permission and 1 to 90 days.', 'Nommez l’outil, choisissez au moins un droit et 1 à 90 jours.');
    const response = await changeKeys(forward({ action: 'create', label, scopes, days }));
    if (response.status === 409 || response.status === 429) throw new PageProblem('KEY_LIMIT', response.status, say(lang, 'وصلت حد المفاتيح. ألغِ مفتاحاً قديماً أو جرّب بعد ساعة.', 'Key limit reached. Revoke an old key or try in an hour.', 'Limite de clés atteinte. Révoquez une clé ou réessayez dans une heure.'));
    if (!response.ok) throw notSaved(lang);
    secret = [{ kind: 'text', title: say(lang, 'مفتاحك الجديد: انسخه الآن، ما بيظهر مرة ثانية', 'Your new key: copy it now, it will not be shown again', 'Votre nouvelle clé : copiez-la maintenant'), body: (await response.json() as { token: string }).token }];
  } else if (context.action === 'revoke') {
    if (!(await changeKeys(forward({ action: 'revoke', id: context.id }))).ok) throw notSaved(lang);
    message = say(lang, 'انلغى المفتاح.', 'Key revoked.', 'Clé révoquée.');
  }
  const response = await loadKeys(forward());
  if (!response.ok) throw unavailable(lang);
  const { keys } = await response.json() as { keys: Key[] };
  return {
    title: say(lang, 'التكاملات', 'Integrations', 'Intégrations'), message,
    blocks: [
      { kind: 'text', body: say(lang, 'اربط أدواتك، مثل MT5، بمفتاح محدود المدة والصلاحية. المفتاح ما ينفذ صفقات.', 'Connect tools such as MT5 with a limited, expiring key. A key never places trades.', 'Connectez vos outils, comme MT5, avec une clé limitée. Elle ne passe aucun ordre.') }, ...secret,
      { kind: 'rows', title: say(lang, 'المفاتيح', 'Keys', 'Clés'), empty: say(lang, 'ما فيه مفاتيح.', 'No keys.', 'Aucune clé.'), items: keys.filter(key => !key.revoked_at).map(key => ({ id: key.id, title: key.label, detail: say(lang, `ينتهي ${day(key.expires_at, lang)}`, `Expires ${day(key.expires_at, lang)}`, `Expire le ${day(key.expires_at, lang)}`), actions: [{ action: 'revoke', id: key.id, label: say(lang, 'إلغاء', 'Revoke', 'Révoquer'), destructive: true, confirm: say(lang, 'تلغي هذا المفتاح؟ الأداة بتتوقف عن الاتصال.', 'Revoke this key? The tool will stop connecting.', 'Révoquer cette clé ? L’outil ne se connectera plus.') }] })) },
      { kind: 'form', method: 'POST', action: 'create', title: say(lang, 'مفتاح جديد', 'New key', 'Nouvelle clé'), submit: say(lang, 'أنشئ المفتاح', 'Create key', 'Créer la clé'), fields: [
        { key: 'label', type: 'text', required: true, label: say(lang, 'اسم الأداة', 'Tool name', 'Nom de l’outil') }, { key: 'read', type: 'toggle', label: scope.read, value: 'true' }, { key: 'alerts', type: 'toggle', label: scope.alerts }, { key: 'write', type: 'toggle', label: scope.write },
        { key: 'days', type: 'number', required: true, label: say(lang, 'المدة بالأيام', 'Days valid', 'Durée en jours'), value: '30' },
      ] },
    ],
  };
}

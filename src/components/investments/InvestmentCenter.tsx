'use client';

import Link from 'next/link';
import { ArrowUpRight, Bell, BrainCircuit, CircleHelp, House, Layers3, Plus, ShieldCheck, WalletCards } from 'lucide-react';
import { AssetAvatar } from '@/components/asset/AssetAvatar';
import { PlatformIdentity } from '@/components/invest/PlatformIdentity';
import { DashboardPageShell } from '@/components/DashboardPageShell';
import { useAuth } from '@/hooks/useAuth';
import { useInvestments } from '@/hooks/useInvestments';
import { useLanguage } from '@/hooks/useLanguage';
import { formatCurrency, formatDateTime } from '@/lib/format';
import {
  INVESTMENT_CENTER_ASSET_CLASSES,
  investmentAnalysisHref,
  investmentCenterAssetClassFor,
  investmentMatchesCenterAssetClass,
  type InvestmentCenterAssetClass,
} from '@/lib/investments/center';
import { realEstateInvestmentHref } from '@/lib/investments/realEstateHandoff';
import { getCurrency } from '@/lib/currencies';
import { useCurrency } from '@/lib/useCurrency';
import type { Investment } from '@/types/investment';
import { recordedValue, recordedBaseValue, recordedBaseCost } from '@/lib/investments/recordedPortfolio';
import { useLivePortfolio, type LiveHolding, type PortfolioNoteText } from '@/hooks/useLivePortfolio';
import { MarketComparisonChart, signedPercent } from './MarketComparisonChart';
import styles from './InvestmentCenter.module.css';

type Copy = Record<'ar' | 'en' | 'fr', string>;

const COPY: Record<string, Copy> = {
  title: { ar: 'الاستثمارات', en: 'Investments', fr: 'Investissements' },
  add: { ar: 'إضافة استثمار', en: 'Add investment', fr: 'Ajouter un investissement' },
  manage: { ar: 'إدارة السجلات الحالية', en: 'Manage current records', fr: 'Gérer les enregistrements actuels' },
  valueNow: { ar: 'قيمة محفظتك بأسعار اليوم', en: 'Portfolio value at today’s prices', fr: 'Valeur du portefeuille aux cours du jour' },
  valueSaved: { ar: 'قيمة محفظتك المسجلة', en: 'Recorded portfolio value', fr: 'Valeur enregistrée du portefeuille' },
  paid: { ar: 'دفعت', en: 'Paid', fr: 'Payé' },
  gain: { ar: 'الربح', en: 'Gain', fr: 'Gain' },
  percent: { ar: 'النسبة', en: 'Return', fr: 'Rendement' },
  share: { ar: 'من المحفظة', en: 'Of portfolio', fr: 'Part' },
  asset: { ar: 'الأصل', en: 'Asset', fr: 'Actif' },
  nowValue: { ar: 'القيمة الآن', en: 'Value now', fr: 'Valeur actuelle' },
  where: { ar: 'وين فلوسك؟', en: 'Where is your money?', fr: 'Où est votre argent ?' },
  attention: { ar: 'يحتاج انتباهك', en: 'Needs your attention', fr: 'À vérifier' },
  allAssets: { ar: 'كل أصولك', en: 'All your assets', fr: 'Tous vos actifs' },
  other: { ar: 'أخرى', en: 'Other', fr: 'Autres' },
  turnOn: { ar: 'فعّل', en: 'Turn on', fr: 'Activer' },
  turnOff: { ar: 'أوقفه', en: 'Turn off', fr: 'Désactiver' },
  alertFailed: { ar: 'ما انحفظ التنبيه. أعد المحاولة.', en: 'The alert was not saved. Try again.', fr: 'L’alerte n’a pas été enregistrée. Réessayez.' },
  checkPrice: { ar: 'سعره يحتاج تأكيد', en: 'Price needs checking', fr: 'Cours à vérifier' },
  noValue: { ar: 'بدون قيمة مسجلة', en: 'No recorded value', fr: 'Sans valeur enregistrée' },
  currencies: { ar: 'العملات', en: 'Currencies', fr: 'Devises' },
  checkedAt: { ar: 'الأسعار متأخرة. آخر تحديث', en: 'Prices are delayed. Updated', fr: 'Cours différés. Actualisé' },
  unavailable: { ar: 'غير متاح', en: 'Unavailable', fr: 'Indisponible' },
  analyze: { ar: 'حلّل هذا الأصل', en: 'Analyze this asset', fr: 'Analyser cet actif' },
  guest: { ar: 'وضع الضيف', en: 'Guest mode', fr: 'Mode invité' },
  guestBody: { ar: 'لا تظهر بيانات محفظة خاصة. سجّل الدخول لمزامنة سجلاتك الخاصة.', en: 'No private portfolio data is shown. Sign in to access and sync your own records.', fr: 'Aucune donnée de portefeuille privée n’est affichée. Connectez-vous pour accéder à vos propres enregistrements.' },
  signIn: { ar: 'تسجيل الدخول', en: 'Sign in', fr: 'Se connecter' },
  empty: { ar: 'لا توجد استثمارات مسجلة بعد', en: 'No investments recorded yet', fr: 'Aucun investissement enregistré pour le moment' },
  loading: { ar: 'جارٍ تحميل الاستثمارات…', en: 'Loading investments…', fr: 'Chargement des investissements…' },
  error: { ar: 'تعذر تحميل الاستثمارات الحالية.', en: 'Current investments could not be loaded.', fr: 'Les investissements actuels n’ont pas pu être chargés.' },
  overview: { ar: 'نظرة عامة', en: 'Overview', fr: 'Vue d’ensemble' },
  stocks: { ar: 'الأسهم', en: 'Stocks', fr: 'Actions' },
  realEstate: { ar: 'العقارات', en: 'Real Estate', fr: 'Immobilier' },
  goldSilver: { ar: 'الذهب والفضة', en: 'Gold & Silver', fr: 'Or et argent' },
  goldIntelligence: { ar: 'ذكاء الذهب وسيناريوهات السعر', en: 'Gold intelligence & price scenarios', fr: 'Intelligence et scénarios sur l’or' },
  goldIntelligenceBody: { ar: 'محرك SFM يربط الذهب بالدولار والعوائد والنفط والمخاطر والأحداث العالمية، ثم يبني نطاقات واحتمالات قابلة للتفسير.', en: 'SFM connects gold with the dollar, yields, oil, risk and global events, then builds explainable probability-weighted ranges.', fr: 'SFM relie l’or au dollar, aux rendements, au pétrole, au risque et aux événements mondiaux pour construire des scénarios explicables.' },
  openGoldEngine: { ar: 'فتح محرك الذهب', en: 'Open Gold Engine', fr: 'Ouvrir le moteur Or' },
  crypto: { ar: 'العملات الرقمية', en: 'Crypto', fr: 'Crypto' },
  funds: { ar: 'الصناديق', en: 'Funds', fr: 'Fonds' },
  bonds: { ar: 'السندات', en: 'Bonds', fr: 'Obligations' },
  commodities: { ar: 'السلع', en: 'Commodities', fr: 'Matières premières' },
};

const LABEL_KEY_BY_CLASS: Record<InvestmentCenterAssetClass, keyof typeof COPY> = {
  overview: 'overview',
  stocks: 'stocks',
  'real-estate': 'realEstate',
  'gold-silver': 'goldSilver',
  crypto: 'crypto',
  funds: 'funds',
  bonds: 'bonds',
  commodities: 'commodities',
};

// Real estate market research lives in Global Markets. Owned properties remain
// visible in the overview and still contribute to portfolio totals.
const INVESTMENT_NAV_ASSET_CLASSES = INVESTMENT_CENTER_ASSET_CLASSES.filter(entry => entry !== 'real-estate');

function classHref(assetClass: InvestmentCenterAssetClass) {
  return assetClass === 'overview' ? '/investments' : `/investments/${assetClass}`;
}

type Lang = 'ar' | 'en' | 'fr';
type Asset = { id: string; records: Investment[]; value: number | null; cost: number | null; profit: number | null; doubtful: boolean };

/** Records of one asset on several platforms become one line. */
function assetsOf(items: Investment[], currency: string, holdings: Record<string, LiveHolding> | undefined): Asset[] {
  const groups = new Map<string, Investment[]>();
  for (const item of items) {
    const key = item.providerSymbol?.trim().toUpperCase() || item.id;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const sum = (values: Array<number | null>) => values.some(value => value !== null) ? values.reduce<number>((total, value) => total + (value ?? 0), 0) : null;
  return [...groups.values()].map(records => {
    const value = sum(records.map(item => holdings?.[item.id]?.value ?? recordedBaseValue(item, currency)));
    const cost = sum(records.map(item => holdings?.[item.id] ? holdings[item.id].cost : recordedBaseCost(item, currency)));
    // Without today's prices a gain would compare values from different days.
    return { id: records[0].id, records, value, cost, profit: holdings && value !== null && cost ? value - cost : null, doubtful: records.some(item => holdings?.[item.id]?.doubtful) };
  }).sort((left, right) => (right.value ?? 0) - (left.value ?? 0));
}

export function InvestmentCenter({ assetClass = 'overview' }: { assetClass?: InvestmentCenterAssetClass }) {
  const { lang, dir } = useLanguage();
  const { currency } = useCurrency();
  const { user, isGuest } = useAuth();
  const { items, isLoading, error } = useInvestments();
  // The same valuation the phone apps and the widget show. Recorded values stand in until it answers.
  const { live, comparison, setAlert, saving, failed } = useLivePortfolio(Boolean(user) && !isGuest && items.length > 0, currency, lang);
  const text = (key: keyof typeof COPY) => COPY[key][lang === 'en' || lang === 'fr' ? lang : 'ar'];
  const overview = assetClass === 'overview', shown = overview ? items : items.filter(item => investmentMatchesCenterAssetClass(item, assetClass));
  const assets = assetsOf(shown, currency, live?.holdings), all = assetsOf(items, currency, live?.holdings);
  const total = assets.reduce((sum, asset) => sum + (asset.value ?? 0), 0), whole = all.reduce((sum, asset) => sum + (asset.value ?? 0), 0);
  const counted = assets.filter(asset => asset.cost !== null), paid = counted.reduce((sum, asset) => sum + asset.cost!, 0), profit = live ? assets.reduce((sum, asset) => sum + (asset.profit ?? 0), 0) : null;
  const cash = (value: number) => <Money value={value} currency={currency} lang={lang} />;
  const classes = [...all.reduce((groups, asset) => {
    const kind = investmentCenterAssetClassFor(asset.records[0].assetType ?? asset.records[0].type);
    return groups.set(kind, (groups.get(kind) ?? 0) + (asset.value ?? 0));
  }, new Map<InvestmentCenterAssetClass, number>())].filter(([, value]) => value > 0).sort((left, right) => right[1] - left[1]);
  const exposure = [...items.reduce((groups, item) => {
    const value = recordedValue(item);
    return value ? groups.set(value.currency, (groups.get(value.currency) ?? 0) + value.amount) : groups;
  }, new Map<string, number>())];
  const priced = assets.some(asset => asset.value !== null);

  return (
    <div className={styles.shell} dir={dir}>
      <DashboardPageShell ariaLabel={text('title')} className={styles.main} contentClassName={styles.content}>
        <header className={styles.header}>
          <h1>{text('title')}</h1>
          <div className={styles.actions}>
            <Link href="/invest" className={styles.secondaryAction}><WalletCards size={16} aria-hidden="true" />{text('manage')}</Link>
            <Link href="/invest" className={styles.primaryAction}><Plus size={16} aria-hidden="true" />{text('add')}</Link>
          </div>
        </header>

        <nav className={styles.desktopNav} aria-label={text('title')}>
          {INVESTMENT_NAV_ASSET_CLASSES.map(entry => (
            <Link key={entry} href={classHref(entry)} aria-current={assetClass === entry ? 'page' : undefined}>
              {text(LABEL_KEY_BY_CLASS[entry])}
            </Link>
          ))}
        </nav>
        <details className={styles.mobileNav}>
          <summary>{text(LABEL_KEY_BY_CLASS[assetClass])}</summary>
          <nav aria-label={text('title')}>
            {INVESTMENT_NAV_ASSET_CLASSES.map(entry => <Link key={entry} href={classHref(entry)}>{text(LABEL_KEY_BY_CLASS[entry])}</Link>)}
          </nav>
        </details>

        {isGuest || !user ? (
          <section className={styles.guestGate}>
            <div><ShieldCheck size={18} aria-hidden="true" /><strong>{text('guest')}</strong><p>{text('guestBody')}</p></div>
            <Link href="/login?next=%2Finvestments">{text('signIn')}</Link>
          </section>
        ) : null}

        {isLoading ? <section className={styles.state}>{text('loading')}</section> : error ? <section className={styles.state} role="alert">{text('error')}</section> : (
          <>
            <div className={overview && classes.length > 1 ? styles.top : undefined}>
              <section className={styles.hero} aria-label={text('overview')}>
                <span>{overview ? text(live ? 'valueNow' : 'valueSaved') : text(LABEL_KEY_BY_CLASS[assetClass])}</span>
                <strong>{priced ? cash(total) : text('unavailable')}</strong>
                <dl>
                  <div><dt>{text('paid')}</dt><dd dir="ltr">{counted.length ? amountText(paid, currency) : '—'}</dd></div>
                  <div><dt>{text('gain')}</dt><dd dir="ltr">{profit !== null && paid > 0 ? amountText(profit, currency, true) : '—'}</dd></div>
                  <div><dt>{text('percent')}</dt><dd dir="ltr">{profit !== null && paid > 0 ? signedPercent(profit / paid * 100) : '—'}</dd></div>
                </dl>
              </section>
              {overview && classes.length > 1 ? (
                <section className={styles.panel}>
                  <h2>{text('where')}</h2>
                  <div className={styles.split} aria-hidden="true">{classes.map(([kind, value]) => <i key={kind} style={{ flexGrow: Math.max(value / whole, .015) }} />)}</div>
                  <ul className={styles.parts}>{classes.map(([kind, value]) => <li key={kind}><i aria-hidden="true" /><span>{kind === 'overview' ? text('other') : text(LABEL_KEY_BY_CLASS[kind])}</span><em>{cash(value)}</em><strong dir="ltr">{(value / whole * 100).toFixed(1)}%</strong></li>)}</ul>
                </section>
              ) : null}
            </div>

            {overview && live?.warning ? <p className={styles.warning}><strong>{live.warning.title}</strong> {live.warning.body}</p> : null}

            {overview && live && (comparison || live.notes.length || live.alert.possible) ? (
              <div className={comparison ? styles.top : undefined}>
                {comparison ? <MarketComparisonChart comparison={comparison} lang={lang} /> : null}
                {live.notes.length || live.alert.possible ? (
                  <section className={styles.panel}>
                    <h2>{text('attention')}</h2>
                    <ul className={styles.notes}>
                      {live.notes.map(note => <Note key={note.title} note={note} />)}
                      {live.alert.possible ? <li><span className={styles.noteIcon}><Bell size={18} aria-hidden="true" /></span><div><strong>{live.alert.title}</strong><p>{failed ? text('alertFailed') : live.alert.detail}</p></div><button type="button" aria-pressed={live.alert.on} disabled={saving} onClick={() => void setAlert(!live.alert.on)}>{text(live.alert.on ? 'turnOff' : 'turnOn')}</button></li> : null}
                    </ul>
                  </section>
                ) : null}
              </div>
            ) : null}

            {assetClass === 'gold-silver' ? (
              <section className={styles.intelligenceLaunch} aria-label={text('goldIntelligence')}>
                <span className={styles.intelligenceIcon}><BrainCircuit size={22} aria-hidden="true" /></span>
                <div>
                  <p>SFM Gold Intelligence · GSE 1.0</p>
                  <h2>{text('goldIntelligence')}</h2>
                  <span>{text('goldIntelligenceBody')}</span>
                </div>
                <Link href="/investments/gold-silver/intelligence" className={styles.primaryAction}>
                  <ArrowUpRight size={16} aria-hidden="true" />{text('openGoldEngine')}
                </Link>
              </section>
            ) : null}

            <section id="holdings" className={styles.holdings} aria-label={text(LABEL_KEY_BY_CLASS[assetClass])}>
              <div className={styles.sectionHead}><h2>{text(overview ? 'allAssets' : LABEL_KEY_BY_CLASS[assetClass])}</h2>{priced ? <span>{cash(total)}</span> : null}</div>
              {assets.length ? (
                <>
                  <div className={styles.columns} aria-hidden="true"><span>{text('asset')}</span><span>{text('nowValue')}</span><span>{text('paid')}</span><span>{text('gain')}</span><span>{text('percent')}</span><span>{text('share')}</span></div>
                  {assets.map(asset => <AssetLine key={asset.id} asset={asset} whole={whole} lang={lang} currency={currency} copy={text} />)}
                </>
              ) : <div className={styles.empty}>{text('empty')}</div>}
            </section>
            {overview && exposure.length ? <p className={styles.note}>{text('currencies')}: {exposure.map(([code, amount], index) => <span key={code}>{index ? ' · ' : ''}<bdi><Money value={amount} currency={code} lang={lang} /></bdi></span>)}{live ? <>. {text('checkedAt')} {formatDateTime(live.checkedAt, lang)}</> : null}</p> : null}
          </>
        )}
      </DashboardPageShell>
    </div>
  );
}

function amountText(value: number, currency: string, signed = false) {
  const digits = getCurrency(currency).decimals, text = Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${!/[1-9]/.test(text) ? '' : value < 0 ? '−' : signed ? '+' : ''}${text}`;
}

function Money({ value, currency, lang }: { value: number; currency: string; lang: Lang }) {
  const { symbolAr, symbolEn } = getCurrency(currency), text = <bdi dir="ltr">{amountText(value, currency)}</bdi>;
  return lang === 'ar' ? <>{text} {symbolAr}</> : <>{text} {symbolEn}</>;
}

const NOTE_ICONS = { 'old-value': House, split: Layers3, doubtful: CircleHelp };
function Note({ note }: { note: PortfolioNoteText }) {
  const Icon = NOTE_ICONS[note.kind];
  return <li><span className={styles.noteIcon}><Icon size={18} aria-hidden="true" /></span><div><strong>{note.title}</strong><p>{note.detail}</p></div><Link href={note.kind === 'split' ? '#holdings' : '/invest'}>{note.action}</Link></li>;
}

function AssetLine({ asset, whole, currency, lang, copy }: { asset: Asset; whole: number; currency: string; lang: Lang; copy: (key: keyof typeof COPY) => string }) {
  const [investment] = asset.records, { value, cost, profit } = asset;
  const kind = investmentCenterAssetClassFor(investment.assetType ?? investment.type), cash = (amount: number, signed = false) => amountText(amount, currency, signed), moved = profit !== null && Math.abs(profit) >= .001 && !asset.doubtful;
  // A record kept in another currency still shows what was saved for it.
  const saved = value === null ? recordedValue(investment) : null, tone = !moved ? undefined : profit! > 0 ? styles.up : styles.down;
  const platforms = [...new Set(asset.records.flatMap(item => item.purchasePlatformName?.trim() || []))];
  return (
    <article className={styles.line}>
      <div className={styles.cardIdentity}>
        <AssetAvatar symbol={investment.symbol} providerSymbol={investment.providerSymbol} name={investment.name} assetType={investment.assetType ?? investment.type} market={investment.market} size="md" />
        <div>
          <h3>{investment.name || '—'}</h3>
          <p>{asset.doubtful ? copy('checkPrice') : value === null && !saved ? copy('noValue') : `${copy(kind === 'overview' ? 'other' : LABEL_KEY_BY_CLASS[kind])}${investment.symbol ? ` · ${investment.symbol}` : ''}`}</p>
          <div className={styles.platforms}>{platforms.map(name => <PlatformIdentity key={name} name={name} />)}<Link className={styles.analyze} href={realEstateInvestmentHref(investment) ?? investmentAnalysisHref(investment)} prefetch={false}>{copy('analyze')}</Link></div>
        </div>
      </div>
      <Cell label={copy('nowValue')} strong>{value !== null ? cash(value) : saved ? formatCurrency(saved.amount, saved.currency, lang) : '—'}</Cell>
      <Cell label={copy('paid')}>{cost !== null ? cash(cost) : '—'}</Cell>
      <Cell label={copy('gain')} tone={tone}>{moved ? cash(profit!, true) : '—'}</Cell>
      <Cell label={copy('percent')} tone={tone}>{moved && cost ? signedPercent(profit! / cost * 100) : '—'}</Cell>
      <Cell label={copy('share')}>{value !== null && whole > 0 ? `${(value / whole * 100).toFixed(1)}%` : '—'}</Cell>
    </article>
  );
}

function Cell({ label, tone, strong, children }: { label: string; tone?: string; strong?: boolean; children: string }) {
  return <div className={`${styles.cell} ${strong ? styles.strong : ''} ${tone ?? ''}`}><span>{label}</span><bdi dir="ltr">{children}</bdi></div>;
}

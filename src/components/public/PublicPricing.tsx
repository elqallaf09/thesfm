'use client';

import { useCallback, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { convertCurrencyAmount } from '@/lib/currencyConversion';
import { useCurrency } from '@/lib/useCurrency';
import type { PublicLang } from './PublicSiteChrome';
import styles from './PublicPricing.module.css';

type BillingInterval = 'monthly' | 'yearly';
type PaidPlan = 'premium' | 'company';
type DisplayCurrency = 'USD' | 'KWD' | 'SAR' | 'AED';
type Trio = readonly [string, string, string];

const COPY = {
  ar: {
    pricingTitle: 'تسعير بسيط وواضح',
    pricingSubtitle: 'الأفراد: 5$ شهرياً أو 50$ سنوياً. الشركات: 50$ سنوياً.',
    monthly: 'شهري',
    yearly: 'سنوي',
    saveTwoMonths: 'وفّر شهرين',
    free: 'مجاني',
    pro: 'الأفراد',
    business: 'الشركات',
    freePrice: 'مجاني',
    yearlyOnly: 'سنوي فقط',
    recommended: 'الأكثر مناسبة',
    freeDesc: 'ابدأ بالأساسيات والحاسبات العامة.',
    proDesc: 'لإدارة أموالك واستثماراتك وزكاتك وتقاريرك وأدواتك المتقدمة.',
    businessDesc: 'للشركات والمشاريع التي تريد الظهور وخدمات الأعمال داخل المنصة.',
    subscribe: 'اشترك الآن',
    addCompany: 'أضف شركتك',
    checkoutLoading: 'جارٍ فتح الدفع...',
    checkoutError: 'تعذر فتح الدفع حالياً. حاول مرة أخرى.',
    currencyLabel: 'عرض السعر بـ',
    usdBillingNote: 'التحويل للعملات المحلية تقريبي. يتم الدفع بالدولار الأمريكي.',
    approximatePrice: 'تقريبي',
  },
  en: {
    pricingTitle: 'Simple pricing',
    pricingSubtitle: 'Individuals: $5/month or $50/year. Companies: $50/year.',
    monthly: 'Monthly',
    yearly: 'Yearly',
    saveTwoMonths: 'Save two months',
    free: 'Free',
    pro: 'Individuals',
    business: 'Companies',
    freePrice: 'Free',
    yearlyOnly: 'Yearly only',
    recommended: 'Recommended',
    freeDesc: 'Start with essentials and public calculators.',
    proDesc: 'For personal finance, investments, zakat, reports, and advanced tools.',
    businessDesc: 'For companies and projects that want a business presence and business services.',
    subscribe: 'Subscribe',
    addCompany: 'Add your company',
    checkoutLoading: 'Opening checkout...',
    checkoutError: 'Checkout is unavailable right now. Please try again.',
    currencyLabel: 'Display price in',
    usdBillingNote: 'Local-currency prices are approximate. Payment is charged in US dollars.',
    approximatePrice: 'Approx.',
  },
  fr: {
    pricingTitle: 'Tarification simple',
    pricingSubtitle: 'Particuliers : 5 $/mois ou 50 $/an. Entreprises : 50 $/an.',
    monthly: 'Mensuel',
    yearly: 'Annuel',
    saveTwoMonths: 'Économisez deux mois',
    free: 'Gratuit',
    pro: 'Particuliers',
    business: 'Entreprises',
    freePrice: 'Gratuit',
    yearlyOnly: 'Annuel uniquement',
    recommended: 'Recommandé',
    freeDesc: 'Commencez avec les fonctions essentielles et les calculateurs publics.',
    proDesc: 'Pour finances personnelles, investissements, zakat, rapports et outils avancés.',
    businessDesc: 'Pour les entreprises et projets qui veulent une présence et des services business.',
    subscribe: 'S’abonner',
    addCompany: 'Ajouter votre société',
    checkoutLoading: 'Ouverture du paiement...',
    checkoutError: 'Le paiement est indisponible pour le moment.',
    currencyLabel: 'Afficher le prix en',
    usdBillingNote: 'Les montants en devise locale sont indicatifs. Le paiement est en dollars américains.',
    approximatePrice: 'Approx.',
  },
} satisfies Record<PublicLang, Record<string, string>>;

const PLAN_FEATURES = {
  free: [['إدارة الدخل والمصروفات', 'Income and expense basics', 'Gestion de base des revenus et dépenses'], ['الأهداف والمدخرات', 'Goals and savings', 'Objectifs et épargne'], ['الحاسبات العامة', 'Public calculators', 'Calculateurs publics']],
  premium: [['المال الشخصي', 'Personal finance', 'Finances personnelles'], ['الاستثمارات والأسواق', 'Investments and markets', 'Investissements et marchés'], ['مساحة الزكاة', 'Zakat workspace', 'Espace zakat'], ['الذكاء والتقارير', 'AI tools and reports', 'IA et rapports']],
  company: [['ظهور الشركة', 'Company presence', 'Présence de l’entreprise'], ['خدمات الأعمال', 'Business services', 'Services business'], ['مراجعة قبل النشر', 'Review before publishing', 'Révision avant publication']],
} satisfies Record<string, Trio[]>;

const DISPLAY_CURRENCIES: readonly DisplayCurrency[] = ['USD', 'KWD', 'SAR', 'AED'];

function pick(tuple: Trio, lang: PublicLang) {
  return tuple[lang === 'ar' ? 0 : lang === 'fr' ? 2 : 1];
}

function asDisplayCurrency(value: string): DisplayCurrency {
  return DISPLAY_CURRENCIES.includes(value as DisplayCurrency) ? value as DisplayCurrency : 'USD';
}

function localizedPrice(usdAmount: number, currency: DisplayCurrency) {
  if (currency === 'USD') return `$${usdAmount}`;
  const converted = convertCurrencyAmount(usdAmount, 'USD', currency);
  if (converted === null) return `$${usdAmount}`;
  return `≈ ${converted.toLocaleString('en-US', { maximumFractionDigits: currency === 'KWD' ? 3 : 2 })} ${currency}`;
}

// Hidden by temporary-product-flags.css until billing reopens.
export function PublicPricing({ lang: currentLang, appHref, ctaLabel }: { lang: PublicLang; appHref: string; ctaLabel: string }) {
  const text = COPY[currentLang];
  const { session, loading } = useAuth();
  const { currency, setCurrency } = useCurrency();
  const router = useRouter();
  const [billing, setBilling] = useState<BillingInterval>('monthly');
  const [checkoutLoading, setCheckoutLoading] = useState<PaidPlan | null>(null);
  const [message, setMessage] = useState('');
  const displayCurrency = asDisplayCurrency(currency);

  const startCheckout = useCallback(async (plan: PaidPlan) => {
    const interval = plan === 'company' ? 'yearly' : billing;
    setMessage('');
    if (!session) {
      if (typeof window !== 'undefined') window.sessionStorage.setItem('sfm_pending_checkout', JSON.stringify({ plan, billingInterval: interval }));
      router.push('/login?next=%2F%23pricing');
      return;
    }
    setCheckoutLoading(plan);
    try {
      const response = await fetch('/api/stripe/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ plan, billingInterval: interval }),
      });
      const payload = await response.json().catch(() => ({})) as { ok?: boolean; url?: string };
      if (!response.ok || !payload.ok || !payload.url) throw new Error('checkout');
      window.location.assign(payload.url);
    } catch {
      setMessage(text.checkoutError);
    } finally {
      setCheckoutLoading(null);
    }
  }, [billing, router, session, text.checkoutError]);

  return (
  <section id="pricing" className={styles.section}>
    <div className={styles.sectionHeading}><h2>{text.pricingTitle}</h2><p>{text.pricingSubtitle}</p></div>
    <div className={styles.pricingControls}>
      <div className={styles.segments}>
        {(['monthly', 'yearly'] as const).map(interval => <button type="button" key={interval} aria-pressed={billing === interval} onClick={() => setBilling(interval)}>{interval === 'monthly' ? text.monthly : text.yearly}</button>)}
      </div>
      {billing === 'yearly' && <span className={styles.badge}>{text.saveTwoMonths}</span>}
      <div className={styles.currency}><span>{text.currencyLabel}</span><div className={styles.segments} aria-label={text.currencyLabel}>
        {DISPLAY_CURRENCIES.map(code => <button type="button" key={code} aria-pressed={displayCurrency === code} onClick={() => setCurrency(code)}>{code}</button>)}
      </div></div>
    </div>
    <p className={styles.billingNote}>{text.usdBillingNote}</p>
    {message && <p role="alert" className={styles.error}>{message}</p>}
    <div className={styles.pricingGrid}>
      <PricingCard title={text.free} price={text.freePrice} description={text.freeDesc} features={PLAN_FEATURES.free.map(item => pick(item, currentLang))} action={<Link href={appHref} className={styles.secondaryButton}>{ctaLabel}</Link>} />
      <PricingCard featured badge={text.recommended} title={text.pro} price={localizedPrice(billing === 'yearly' ? 50 : 5, displayCurrency)} priceMeta={`${billing === 'yearly' ? text.yearly : text.monthly}${displayCurrency === 'USD' ? '' : ` · ${text.approximatePrice}`}`} description={text.proDesc} features={PLAN_FEATURES.premium.map(item => pick(item, currentLang))} action={<button type="button" disabled={loading || checkoutLoading !== null} onClick={() => void startCheckout('premium')} className={styles.primaryButton}>{checkoutLoading === 'premium' ? text.checkoutLoading : text.subscribe}</button>} />
      <PricingCard title={text.business} price={localizedPrice(50, displayCurrency)} priceMeta={displayCurrency === 'USD' ? text.yearlyOnly : `${text.approximatePrice} · ${text.yearlyOnly}`} description={text.businessDesc} features={PLAN_FEATURES.company.map(item => pick(item, currentLang))} action={<button type="button" disabled={loading || checkoutLoading !== null} onClick={() => void startCheckout('company')} className={styles.secondaryButton}>{checkoutLoading === 'company' ? text.checkoutLoading : text.addCompany}</button>} />
    </div>
  </section>
  );
}

function PricingCard({ title, price, description, features, action, featured, badge, priceMeta }: { title: string; price: string; description: string; features: string[]; action: ReactNode; featured?: boolean; badge?: string; priceMeta?: string }) {
  return <article className={`${styles.pricingCard} ${featured ? styles.featuredPlan : ''}`}>
    <div className={styles.planTitle}><h3>{title}</h3>{badge && <span className={styles.badge}>{badge}</span>}</div>
    <strong data-financial-value="true" dir="ltr" className={styles.price}>{price}</strong>
    {priceMeta && <span className={styles.priceMeta}>{priceMeta}</span>}
    <p>{description}</p><ul>{features.map(item => <li key={item}><CheckCircle2 size={17} />{item}</li>)}</ul>
    {action}
  </article>;
}

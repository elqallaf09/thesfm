'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, BriefcaseBusiness, TrendingUp, Wallet } from 'lucide-react';
import { memberHref, PublicSiteChrome, usePublicSite, type PublicLang } from './PublicSiteChrome';
import { PublicPricing } from './PublicPricing';
import styles from './PublicLandingPage.module.css';

const COPY = {
  ar: {
    title: 'أموالك كلها في مكان واحد', subtitle: 'اعرف أين يذهب راتبك، وتابع استثماراتك، وخطّط لأهدافك.', areas: 'أقسام المنصة',
    money: 'أموالي', moneyText: 'الدخل والمصروفات والأهداف', markets: 'الأسواق', marketsText: 'الأسعار والأخبار والتحليل', business: 'مشروعي', businessText: 'التخطيط والعمليات والتقارير',
    tryTitle: 'جرّب بدون حساب', zakat: 'حاسبة الزكاة', loan: 'حاسبة القرض', compound: 'العائد المركب',
  },
  en: {
    title: 'All your money in one place', subtitle: 'See where your salary goes, follow your investments and plan your goals.', areas: 'Platform areas',
    money: 'My money', moneyText: 'Income, spending and goals', markets: 'Markets', marketsText: 'Prices, news and analysis', business: 'My business', businessText: 'Planning, operations and reports',
    tryTitle: 'Try without an account', zakat: 'Zakat calculator', loan: 'Loan calculator', compound: 'Compound interest',
  },
  fr: {
    title: 'Tout votre argent au même endroit', subtitle: 'Voyez où va votre salaire, suivez vos investissements et préparez vos objectifs.', areas: 'Espaces de la plateforme',
    money: 'Mon argent', moneyText: 'Revenus, dépenses et objectifs', markets: 'Marchés', marketsText: 'Cours, actualités et analyses', business: 'Mon entreprise', businessText: 'Planification, opérations et rapports',
    tryTitle: 'Essayer sans compte', zakat: 'Calculateur de zakat', loan: 'Calculateur de prêt', compound: 'Intérêts composés',
  },
} satisfies Record<PublicLang, Record<string, string>>;

const STRUCTURED_DATA = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', '@id': 'https://www.the-sfm.com/#organization', name: 'THE SFM', url: 'https://www.the-sfm.com' },
    {
      '@type': 'SoftwareApplication',
      name: 'THE SFM',
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web',
      url: 'https://www.the-sfm.com',
      offers: [
        { '@type': 'Offer', name: 'Individuals monthly', price: '5', priceCurrency: 'USD' },
        { '@type': 'Offer', name: 'Individuals annual', price: '50', priceCurrency: 'USD' },
        { '@type': 'Offer', name: 'Companies annual', price: '50', priceCurrency: 'USD' },
      ],
    },
  ],
});

export default function PublicLandingPage({ languageControl }: { languageControl: ReactNode }) {
  const { lang, signedIn, loginLabel, ctaHref, ctaLabel } = usePublicSite();
  const text = COPY[lang];
  const areas = [
    { href: memberHref('/dashboard', signedIn), icon: Wallet, title: text.money, detail: text.moneyText },
    { href: '/global-markets', icon: TrendingUp, title: text.markets, detail: text.marketsText },
    { href: memberHref('/business-hub', signedIn), icon: BriefcaseBusiness, title: text.business, detail: text.businessText },
  ];
  const calculators = [['/zakat-calculator', text.zakat], ['/loan-calculator', text.loan], ['/compound-interest-calculator', text.compound]] as const;

  return (
    <PublicSiteChrome languageControl={languageControl}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: STRUCTURED_DATA }} />
      <div className={`${styles.container} ${styles.content}`}>
        <section className={styles.hero}>
          <h1>{text.title}</h1>
          <p>{text.subtitle}</p>
          <Link href={ctaHref} prefetch={false} className={`${styles.primaryButton} ${styles.heroCta}`}>{ctaLabel}</Link>
          {!signedIn && <Link href="/login" prefetch={false} className={styles.heroLogin}>{loginLabel}</Link>}
        </section>

        <nav className={styles.areas} aria-label={text.areas}>
          {areas.map(({ href, icon: Icon, title, detail }) => <Link key={title} href={href} prefetch={false} className={styles.areaCard}>
            <span className={styles.iconTile}><Icon size={26} aria-hidden="true" /></span>
            <span className={styles.areaText}><strong>{title}</strong><span>{detail}</span></span>
            <ArrowLeft size={20} className={styles.directionArrow} aria-hidden="true" />
          </Link>)}
        </nav>

        <section className={styles.tryRow}>
          <h2>{text.tryTitle}</h2>
          <div className={styles.calculators}>
            {calculators.map(([href, label]) => <Link key={href} href={href} className={styles.calculator}>{label}<ArrowLeft size={18} className={styles.directionArrow} aria-hidden="true" /></Link>)}
          </div>
        </section>
      </div>
      <PublicPricing lang={lang} appHref={ctaHref} ctaLabel={ctaLabel} />
    </PublicSiteChrome>
  );
}

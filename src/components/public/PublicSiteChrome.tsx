'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import styles from './PublicLandingPage.module.css';

export type PublicLang = 'ar' | 'en' | 'fr';

const COPY = {
  ar: { start: 'ابدأ مجاناً', dashboard: 'حسابي', login: 'تسجيل الدخول', privacyNote: 'بياناتك خاصة ومشفّرة أثناء النقل', links: 'روابط مفيدة', pricing: 'الأسعار', faq: 'الأسئلة الشائعة', privacy: 'الخصوصية', terms: 'الشروط', contact: 'تواصل معنا' },
  en: { start: 'Start free', dashboard: 'My account', login: 'Log in', privacyNote: 'Your data is private and encrypted in transit', links: 'Useful links', pricing: 'Pricing', faq: 'FAQ', privacy: 'Privacy', terms: 'Terms', contact: 'Contact' },
  fr: { start: 'Commencer', dashboard: 'Mon compte', login: 'Se connecter', privacyNote: 'Vos données sont privées et chiffrées en transit', links: 'Liens utiles', pricing: 'Tarifs', faq: 'Questions fréquentes', privacy: 'Confidentialité', terms: 'Conditions', contact: 'Contact' },
} satisfies Record<PublicLang, Record<string, string>>;

/** A private destination: signed-in people go straight there, everyone else signs up first. */
export function memberHref(path: string, signedIn: boolean) {
  return signedIn ? path : `/login?mode=register&next=${encodeURIComponent(path)}`;
}

export function usePublicSite() {
  const { lang, dir } = useLanguage();
  const { session } = useAuth();
  const currentLang = (lang as PublicLang) || 'ar';
  const text = COPY[currentLang];
  const signedIn = Boolean(session);
  return {
    lang: currentLang,
    dir,
    signedIn,
    loginLabel: text.login,
    ctaLabel: signedIn ? text.dashboard : text.start,
    ctaHref: memberHref('/dashboard', signedIn),
  };
}

export function PublicSiteChrome({ languageControl, children }: { languageControl: ReactNode; children: ReactNode }) {
  const { lang, dir, signedIn, loginLabel, ctaHref, ctaLabel } = usePublicSite();
  const text = COPY[lang];

  return (
    <div dir={dir} className={`landing-page ${styles.page}`}>
      <header className={styles.header}>
        <div className={`${styles.container} ${styles.headerInner}`}>
          <Link href="/" className={styles.brand} aria-label="THE SFM">
            <Image src="/sfm-logo.png" alt="" width={36} height={36} priority />
            <span dir="ltr">THE SFM</span>
          </Link>
          <div className={styles.headerActions}>
            {languageControl}
            {!signedIn && <Link href="/login" prefetch={false} className={styles.login}>{loginLabel}</Link>}
            <Link href={ctaHref} prefetch={false} className={`${styles.primaryButton} ${styles.headerCta}`}>{ctaLabel}</Link>
          </div>
        </div>
      </header>
      <main className={styles.main}>{children}</main>
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles.footerInner}`}>
          <div className={styles.footerNote}><ThemeToggle /><p>{text.privacyNote}</p></div>
          <nav className={`landing-links ${styles.footerLinks}`} aria-label={text.links}>
            <Link href="/#pricing">{text.pricing}</Link>
            <Link href="/faq">{text.faq}</Link>
            <Link href="/privacy">{text.privacy}</Link>
            <Link href="/terms">{text.terms}</Link>
            <Link href="/contact">{text.contact}</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

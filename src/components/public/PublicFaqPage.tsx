'use client';

import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { PUBLIC_FAQ } from './publicFaq';
import { PublicSiteChrome, usePublicSite, type PublicLang } from './PublicSiteChrome';
import styles from './PublicLandingPage.module.css';

const TITLE: Record<PublicLang, string> = { ar: 'الأسئلة الشائعة', en: 'Frequently asked questions', fr: 'Questions fréquentes' };

export function PublicFaqPage({ languageControl }: { languageControl: ReactNode }) {
  const { lang } = usePublicSite();
  return (
    <PublicSiteChrome languageControl={languageControl}>
      <section className={`${styles.container} ${styles.faq}`}>
        <h1>{TITLE[lang]}</h1>
        {PUBLIC_FAQ[lang].map(([question, answer]) => <details key={question} className={styles.faqItem}>
          <summary><span>{question}</span><ChevronDown size={20} aria-hidden="true" /></summary>
          <p>{answer}</p>
        </details>)}
      </section>
    </PublicSiteChrome>
  );
}

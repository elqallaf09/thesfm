'use client';

import Link from 'next/link';
import { useLanguage } from '@/hooks/useLanguage';

export default function NotFound() {
  const { t, dir, lang } = useLanguage();
  return (
    <main className="not-found-page" dir={dir} lang={lang}>
      <section className="not-found-card">
        <span className="not-found-logo" aria-hidden="true">SFM</span>
        <span className="not-found-code" aria-label="404">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10.5 18a7.5 7.5 0 1 1 5.3-2.2L21 21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path d="m8.5 8.5 4 4m0-4-4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          404
        </span>
        <h1>{t('not_found_title')}</h1>
        <p>{t('not_found_body')}</p>
        <Link href="/" className="not-found-link">{t('not_found_home')}</Link>
      </section>
      {/* Only mount these rules when the 404 boundary is actually rendered. */}
      <style jsx global>{`
        .not-found-page {
          display: grid;
          place-items: center;
          min-height: 70dvh;
          padding: var(--space-6) var(--space-4);
        }

        .not-found-card {
          display: grid;
          justify-items: center;
          gap: var(--space-3);
          width: min(100%, 480px);
          padding: var(--space-6) var(--space-6);
          border: 1px solid var(--border);
          border-radius: var(--radius-panel);
          background: var(--surface);
          box-shadow: var(--shadow-card);
          text-align: center;
        }

        .not-found-logo {
          color: var(--foreground-muted);
          font-size: var(--fs-label);
          font-weight: 700;
        }

        .not-found-code {
          display: inline-flex;
          align-items: center;
          gap: var(--space-2);
          padding: var(--space-1) var(--space-3);
          border-radius: var(--radius-pill);
          background: var(--primary-soft);
          color: var(--primary);
          font-size: var(--fs-small);
          font-weight: 600;
        }

        .not-found-card p {
          color: var(--foreground-secondary);
        }

        .not-found-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: var(--control-h);
          margin-block-start: var(--space-2);
          padding: 0 var(--space-5);
          border-radius: var(--radius-control);
          background: var(--primary);
          color: var(--primary-foreground);
          font-size: var(--fs-small);
          font-weight: 600;
          text-decoration: none;
        }

        .not-found-link:hover {
          background: var(--primary-hover);
        }
      `}</style>
    </main>
  );
}

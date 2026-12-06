'use client';
import { useEffect, useRef, type CSSProperties } from 'react';
import { ChevronRight, UserPlus, Users } from 'lucide-react';
import type { TvLocalProfile } from '@/lib/markets-tv/localProfiles';
import type { TvLanguage } from '@/lib/markets-tv/types';
import { TvBrandMark } from './TvBrandMark';
import './account-picker.css';

const COPY = {
  ar: { title: 'من يشاهد الآن؟', choose: 'اختيار الحساب', guest: 'المشاهدة كضيف', add: 'إضافة حساب', account: 'الحساب' },
  en: { title: 'Who is watching?', choose: 'Choose account', guest: 'Watch as guest', add: 'Add account', account: 'Account' },
  fr: { title: 'Qui regarde ?', choose: 'Choisir un compte', guest: 'Regarder en invité', add: 'Ajouter un compte', account: 'Compte' },
};

export function TvAccountPicker({ language, profiles, wallpaperSrc, packaged, onSelect, onGuest, onAdd }: {
  wallpaperSrc: string; packaged: boolean;
  language: TvLanguage; profiles: TvLocalProfile[]; onSelect: (profile: TvLocalProfile) => void; onGuest: () => void; onAdd: () => void;
}) {
  const copy = COPY[language];
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-tv-initial-focus]')?.focus({ preventScroll: true });
  }, []);
  return <div className="tv-account-backdrop" style={{ '--tv-account-art': `url("${wallpaperSrc}")` } as CSSProperties}>
    <section ref={panel} className="tv-account-picker" data-tv-dialog data-tv-focus-scope role="dialog" aria-modal="true" aria-labelledby="tv-accounts-title">
      <div className="tv-account-scene" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- Offline TV packages resolve this local wallpaper URL directly. */}
        <img className="tv-account-photo" src={wallpaperSrc} alt="" decoding="async" />
        <div className="tv-account-brand" dir="ltr">
          <TvBrandMark packaged={packaged} />
          <span>THE SFM<small>MARKETS TV</small></span>
        </div>
      </div>
      <div className="tv-account-choices">
        <h2 id="tv-accounts-title">{copy.title}</h2>
        {profiles.length > 0 && <nav aria-label={copy.choose} className="tv-account-list">
          {profiles.map((profile, index) => {
            const label = profile.alias || profile.name;
            return <button type="button" key={index} data-tv-focus-key={`account-${index}`}
              data-tv-initial-focus={index === 0 ? '' : undefined} onClick={() => onSelect(profile)}>
              <span className="tv-account-avatar" aria-hidden="true">{Array.from(label)[0]?.toUpperCase()}</span>
              <span className="tv-account-identity"><bdi title={label}>{label}</bdi><small>{copy.account} <bdi>{index + 1}</bdi></small></span>
              <ChevronRight className="tv-account-enter" aria-hidden="true" />
            </button>;
          })}
        </nav>}
        <div className="tv-account-actions">
          <button type="button" data-tv-focus-key="account-guest" data-tv-initial-focus={!profiles.length ? '' : undefined} onClick={onGuest}><Users aria-hidden="true"/><span>{copy.guest}</span></button>
          <button type="button" data-tv-focus-key="account-add" onClick={onAdd}><UserPlus aria-hidden="true"/><span>{copy.add}</span></button>
        </div>
      </div>
    </section>
  </div>;
}

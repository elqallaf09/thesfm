'use client';

import { tvOrigin } from '@/lib/markets-tv/client';
import type { TvLanguage } from '@/lib/markets-tv/types';
import { useEffect, useRef, useState } from 'react';
import { TvQr } from './TvQr';

const COPY = {
  ar: {
    viewer: 'اسم المشاهد على هذا الجهاز', save: 'حفظ الاسم', saved: 'تم حفظ الاسم', failed: 'تعذّر حفظ الاسم على هذا الجهاز',
    details: 'عدّل اسمك وصورتك وبيانات ملفك الشخصي من صفحة الحساب.',
    signIn: 'سجّل الدخول بالحساب الذي تريد تعديله. إذا كنت مسجّلاً بالفعل، تأكد من أنه الحساب الصحيح.',
    edit: 'فتح حسابي وتعديل بياناتي',
    scan: 'على التلفزيون، امسح الرمز بهاتفك لفتح صفحة حسابك.',
  },
  en: {
    viewer: 'Viewer name on this device', save: 'Save name', saved: 'Name saved', failed: 'Could not save the name on this device',
    details: 'Update your name, photo and profile details on your account page.',
    signIn: 'Sign in to the account you want to edit. If you are already signed in, check that it is the right account.',
    edit: 'Open my account and edit profile',
    scan: 'On TV, scan this code with your phone to open your account page.',
  },
  fr: {
    viewer: 'Nom du spectateur sur cet appareil', save: 'Enregistrer le nom', saved: 'Nom enregistré', failed: 'Impossible d’enregistrer le nom sur cet appareil',
    details: 'Modifiez votre nom, votre photo et vos informations sur la page de votre compte.',
    signIn: 'Connectez-vous au compte à modifier. Si vous êtes déjà connecté, vérifiez qu’il s’agit du bon compte.',
    edit: 'Ouvrir mon compte et modifier mon profil',
    scan: 'Sur le téléviseur, scannez ce code avec votre téléphone pour ouvrir votre compte.',
  },
} satisfies Record<TvLanguage, { viewer: string; save: string; saved: string; failed: string; details: string; signIn: string; edit: string; scan: string }>;

export function TvMyAccountPanel({ language, viewerName, onRename }: {
  language: TvLanguage; viewerName?: string; onRename?: (name: string) => boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [result, setResult] = useState<'saved' | 'failed' | null>(null);
  const name = draft ?? viewerName ?? '';
  const profileLink = useRef<HTMLAnchorElement>(null);
  const copy = COPY[language];
  useEffect(() => {
    // The modal may initially show a lazy-loading fallback. Move focus only
    // after its return target has been captured and this action is mounted.
    const frame = requestAnimationFrame(() => profileLink.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);
  // The existing profile page handles user authentication and MFA. A TV's
  // pairing token cannot authenticate profile editing or travel in this URL.
  const profileUrl = `${tvOrigin()}/profile`;
  return <div className="tv-detail tv-my-account">
    <div className="tv-detail-facts">
      {viewerName && onRename && <form className="tv-viewer-name" onSubmit={event => {
        event.preventDefault();
        if (!name.trim()) return;
        const saved = onRename(name.trim());
        if (saved) setDraft(null);
        setResult(saved ? 'saved' : 'failed');
      }}>
        <label htmlFor="tv-viewer-name">{copy.viewer}</label>
        <input id="tv-viewer-name" data-tv-focus-key="viewer-name" dir="auto" autoComplete="off" maxLength={80} required
          value={name} onChange={event => { setDraft(event.target.value); setResult(null); }} />
        <button type="submit" data-tv-focus-key="save-viewer-name" disabled={!name.trim() || name.trim() === viewerName}>{copy.save}</button>
        {result && <p role="status">{copy[result]}</p>}
      </form>}
      <p>{copy.details}</p>
      <p>{copy.signIn}</p>
      <div className="tv-phone-link"><a ref={profileLink} href={profileUrl} referrerPolicy="no-referrer" data-tv-focus-key="account-profile" data-tv-initial-focus>{copy.edit}</a></div>
    </div>
    <div className="tv-phone-link"><TvQr value={profileUrl} label={copy.scan}/><p>{copy.scan}</p></div>
  </div>;
}

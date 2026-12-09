'use client';

import { tvOrigin } from '@/lib/markets-tv/client';
import type { TvLanguage } from '@/lib/markets-tv/types';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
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
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const name = draft ?? viewerName ?? '';
  const profileLink = useRef<HTMLAnchorElement>(null);
  const copy = COPY[language];
  const canSave = Boolean(name.trim()) && name.trim() !== viewerName;

  function startEditing() {
    // Focus the native field during the remote OK/tap gesture that opens the IME.
    // Android TV's IME can collapse a selection as it attaches to the field.
    // Show the saved name as a hint so the first IME character starts a new name.
    flushSync(() => {
      if (draft === null) setDraft('');
      setEditing(true);
    });
    input.current?.focus();
  }

  function finishEditing(event: KeyboardEvent<HTMLInputElement>) {
    const key = event.nativeEvent;
    if (key.isComposing || key.keyCode === 229) {
      event.stopPropagation();
      return;
    }
    // Samsung IME Done and Cancel are distinct from a remote's Enter.
    const cancel = key.keyCode === 65385;
    if (key.key !== 'Enter' && key.keyCode !== 65376 && !cancel) return;
    event.stopPropagation();
    // Prevent this Enter from also activating the newly focused Save button.
    if (key.key === 'Enter') event.preventDefault();
    if (key.repeat) return;
    flushSync(() => {
      setEditing(false);
      if (cancel || !name.trim()) setDraft(null);
    });
    (canSave && !cancel ? saveButton : editButton).current?.focus();
  }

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
      {viewerName && onRename && <div className="tv-viewer-name">
        <label id="tv-viewer-label" htmlFor="tv-viewer-name">{copy.viewer}</label>
        {editing
          ? <input ref={input} id="tv-viewer-name" data-tv-focus-key="viewer-name" data-tv-nav-down={canSave ? 'save-viewer-name' : 'account-profile'}
              data-tv-back-focus="account-profile" type="text" inputMode="text" enterKeyHint="done" lang={language}
              dir="auto" autoComplete="off" maxLength={80} placeholder={viewerName} value={name}
              onChange={event => { setDraft(event.target.value); setResult(null); }}
              onBlur={() => {
                setEditing(false);
                if (!name.trim()) setDraft(null);
              }}
              onKeyDown={finishEditing}/>
          : <button ref={editButton} id="tv-viewer-name" type="button" data-tv-focus-key="edit-viewer-name"
              data-tv-nav-down={canSave ? 'save-viewer-name' : 'account-profile'}
              aria-labelledby="tv-viewer-label tv-viewer-value" onClick={startEditing}>
              <bdi id="tv-viewer-value">{name || viewerName}</bdi>
            </button>}
        <button ref={saveButton} type="button" data-tv-focus-key="save-viewer-name" data-tv-nav-up="edit-viewer-name"
          disabled={!canSave} onClick={() => {
            const saved = onRename(name.trim());
            if (saved) {
              setDraft(null);
              editButton.current?.focus();
            }
            setResult(saved ? 'saved' : 'failed');
          }}>{copy.save}</button>
        {result && <p role="status">{copy[result]}</p>}
      </div>}
      <p>{copy.details}</p>
      <p>{copy.signIn}</p>
      <div className="tv-phone-link"><a ref={profileLink} href={profileUrl} referrerPolicy="no-referrer" data-tv-focus-key="account-profile" data-tv-nav-up="edit-viewer-name" data-tv-initial-focus>{copy.edit}</a></div>
    </div>
    <div className="tv-phone-link"><TvQr value={profileUrl} label={copy.scan}/><p>{copy.scan}</p></div>
  </div>;
}

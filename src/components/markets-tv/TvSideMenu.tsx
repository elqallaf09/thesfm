'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Bitcoin, Building2, ChartNoAxesCombined, Clock3, Coins, DollarSign, Globe2, Landmark, LogIn, LogOut, Map, Monitor, Newspaper,
  Folder, Rows3, Settings2, SlidersHorizontal, Star, Tv, UserRound, WalletCards, X,
  type LucideIcon,
} from 'lucide-react';
import { hallText } from '@/lib/markets-tv/hallText';
import { tvText } from '@/lib/markets-tv/i18n';
import { TV_NEWS_GROUPS, type TvExtraNewsChannel, type TvNewsGroup } from '@/lib/markets-tv/newsReceiver';
import { receiverText } from '@/lib/markets-tv/receiver';
import type { TvChannel } from '@/lib/markets-tv/channels';
import { tvSceneText } from '@/lib/markets-tv/scene-display';
import type { TvLanguage } from '@/lib/markets-tv/types';
import { tvMenuCopy } from './tvMenuCopy';

export type TvSideDestination = 'hall' | 'allStocks' | 'strips' | 'world' | 'gulf' | 'assets' | 'crypto' | 'forex' | 'kuwait' | 'news' | 'sessions' | 'watchlist' | 'investments' | 'brief' | 'map' | 'technology' | TvExtraNewsChannel;

type Props = {
  language: TvLanguage;
  open: boolean;
  active?: TvSideDestination;
  paired: boolean;
  deviceName?: string;
  onClose: () => void;
  onNavigate: (destination: TvSideDestination) => void;
  channels: TvChannel[];
  onSavedChannel: (channel: TvChannel) => void;
  onCustomize: () => void;
  onSettings: () => void;
  onMyAccount: () => void;
  onAccount: () => void;
  onSwitchAccount: () => void;
};

type MenuItem = { key: string; label: string; icon: LucideIcon; destination?: TvSideDestination; action: () => void; note?: string; current?: boolean };

export function TvSideMenu({ language, open, active, paired, deviceName, onClose, onNavigate, channels, onSavedChannel, onCustomize, onSettings, onMyAccount, onAccount, onSwitchAccount }: Props) {
  const panel = useRef<HTMLElement>(null);
  const [newsGroup, setNewsGroup] = useState<TvNewsGroup | null>(null);
  const [showAccount, setShowAccount] = useState(false);
  const jumpTarget = useRef<string | null>(null);
  const copy = tvMenuCopy[language];
  const t = (key: Parameters<typeof tvText>[1]) => tvText(language, key);
  const route = (destination: TvSideDestination, label: string, icon: LucideIcon): MenuItem => ({
    key: `menu:${destination}`, label, icon, destination, action: () => onNavigate(destination),
  });
  const sections: { id: string; label: string; icon: LucideIcon; items: MenuItem[] }[] = [
    { id: 'overview', label: copy.overview, icon: Monitor, items: [
      route('hall', hallText(language, 'hall'), Monitor), route('brief', t('brief'), Newspaper),
      route('map', t('map'), Map), route('sessions', receiverText(language, 'sessions'), Clock3),
      route('strips', copy.strips, Rows3),
    ] },
    { id: 'markets', label: copy.markets, icon: ChartNoAxesCombined, items: [
      route('kuwait', receiverText(language, 'kuwait'), Building2),
      route('gulf', tvSceneText(language, 'gulf'), Landmark), route('world', copy.world, Globe2),
      route('assets', tvSceneText(language, 'assets'), Coins), route('crypto', tvSceneText(language, 'crypto'), Bitcoin),
      route('forex', receiverText(language, 'forex'), DollarSign), route('allStocks', hallText(language, 'allStocks'), ChartNoAxesCombined),
    ] },
    { id: 'news', label: copy.broadcasts, icon: Newspaper, items: [
      route('news', copy.news, Newspaper),
      ...TV_NEWS_GROUPS.map(({ id, channels: topics }): MenuItem => ({
        key: `group:${id}`, label: copy[id], icon: Folder, note: `${topics.length} ${copy.channels}`, action: () => enterGroup(id),
        current: topics.some(topic => topic === active),
      })),
    ] },
    { id: 'personal', label: copy.library, icon: Star, items: [
      route('watchlist', tvSceneText(language, 'watchlist'), Star), route('investments', t('investments'), WalletCards),
      ...channels.map(channel => ({ key: `saved:${channel.id}`, label: channel.name, icon: Tv, action: () => onSavedChannel(channel) })),
    ] },
    { id: 'display', label: copy.display, icon: Settings2, items: [
      { key: 'customize', label: t('customizeMarkets'), icon: SlidersHorizontal, action: onCustomize },
      { key: 'settings', label: t('settings'), icon: Settings2, action: onSettings },
    ] },
  ];
  const items = sections.flatMap(section => section.items);
  const accountActions: MenuItem[] = paired ? [
    { key: 'my-account', label: copy.myAccount, icon: UserRound, action: onMyAccount },
    { key: 'switch-account', label: language === 'ar' ? 'تبديل / إضافة حساب' : language === 'fr' ? 'Changer / ajouter un compte' : 'Switch / add account', icon: LogIn, action: onSwitchAccount },
    { key: 'pair', label: copy.signOut, icon: LogOut, action: onAccount },
  ] : [{ key: 'pair', label: copy.signIn, icon: LogIn, action: onAccount }];
  const groupItems = TV_NEWS_GROUPS.find(({ id }) => id === newsGroup)?.channels.map(topic => route(topic, receiverText(language, topic), Tv)) ?? [];
  const nested = newsGroup ? groupItems : showAccount ? accountActions : null;
  const keys = nested ? ['menu-close', ...nested.map(item => item.key)] : ['menu-close', ...items.map(item => item.key), 'account'];
  const selectedKey = `menu:${active || 'hall'}`;
  const isCurrent = (item: MenuItem) => item.current ?? item.key === selectedKey;
  const neighbors = (key: string) => {
    const index = keys.indexOf(key);
    return {
      'data-tv-nav-up': keys[Math.max(0, index - 1)],
      'data-tv-nav-down': keys[Math.min(keys.length - 1, index + 1)],
    };
  };

  useEffect(() => {
    if (!open) return;
    const pending = jumpTarget.current;
    jumpTarget.current = null;
    const target = (pending && panel.current?.querySelector<HTMLElement>(`[data-tv-focus-key="${pending}"]`))
      || panel.current?.querySelector<HTMLElement>('[data-tv-initial-focus]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  }, [open, active, newsGroup, showAccount]);

  useEffect(() => {
    if (!open) return;
    const list = panel.current?.querySelector<HTMLElement>('.tv-side-menu-items');
    const revealFocused = () => {
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && list?.contains(focused)) {
        focused.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
      }
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(revealFocused);
    if (list) observer?.observe(list);
    window.addEventListener('resize', revealFocused);
    return () => { observer?.disconnect(); window.removeEventListener('resize', revealFocused); };
  }, [open, newsGroup, showAccount]);

  function leave(action: () => void) {
    // A global dialog must remember this durable handle, not a drawer row
    // which disappears when its action closes the menu in the same update.
    document.querySelector<HTMLElement>('[data-tv-focus-key="menu-toggle"]')?.focus({ preventScroll: true });
    setNewsGroup(null);
    setShowAccount(false);
    action();
  }

  function enterGroup(id: TvNewsGroup) {
    const topics: readonly string[] = TV_NEWS_GROUPS.find(group => group.id === id)!.channels;
    jumpTarget.current = `menu:${active && topics.includes(active) ? active : topics[0]}`;
    setNewsGroup(id);
  }

  function enterAccount() {
    jumpTarget.current = accountActions[0].key;
    setShowAccount(true);
  }

  function exitNested() {
    jumpTarget.current = newsGroup ? `group:${newsGroup}` : 'account';
    setNewsGroup(null);
    setShowAccount(false);
  }

  if (!open) return null;
  const row = (item: MenuItem, action: () => void, initial: boolean) => <button key={item.key} type="button" onClick={action}
    data-tv-focus-key={item.key} {...neighbors(item.key)} aria-current={isCurrent(item) ? 'page' : undefined}
    data-tv-initial-focus={initial ? '' : undefined}><item.icon aria-hidden="true"/><span>{item.label}</span>{item.note && <small>{item.note}</small>}</button>;
  const nestedTitle = newsGroup ? copy[newsGroup] : paired && deviceName ? deviceName : copy.accountHeading;
  return <div className="tv-side-menu-backdrop">
    <section ref={panel} id="tv-side-menu" className="tv-side-menu" data-index={Boolean(nested)} role="dialog" aria-modal="true" aria-labelledby="tv-side-menu-title" data-tv-focus-scope dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <header className="tv-side-menu-heading">
        <div><h2 id="tv-side-menu-title">{copy.menu}</h2><p>{copy.choose}</p></div>
        <button type="button" className="tv-side-menu-close" onClick={() => nested ? exitNested() : leave(onClose)} data-tv-focus-key="menu-close" data-tv-back {...neighbors('menu-close')}><X aria-hidden="true"/><span>{nested ? copy.back : t('close')}</span></button>
      </header>
      {nested ? <nav className="tv-side-menu-items tv-side-menu-index" aria-label={nestedTitle}>
        <h3>{nestedTitle}</h3>
        {nested.map((item, index) => row(item, () => leave(item.action), index === 0))}
      </nav> : <>
      <nav className="tv-side-menu-items" aria-label={copy.menu}>
        {sections.map(section => <section className="tv-menu-group" data-group={section.id} key={section.id} aria-labelledby={`tv-menu-${section.id}`}>
          <h3 id={`tv-menu-${section.id}`}>{section.label}</h3>
          {section.items.map(item => row(item, item.note ? item.action : () => leave(item.action), isCurrent(item)))}
        </section>)}
      </nav>
      <footer className="tv-side-menu-account">
        <p className="tv-side-menu-account-name" title={paired && deviceName ? deviceName : undefined}>{paired && deviceName ? <bdi>{deviceName}</bdi> : paired ? copy.account : copy.guest}</p>
        <button type="button" onClick={() => paired ? enterAccount() : leave(onAccount)}
          data-tv-focus-key="account" {...neighbors('account')}><UserRound aria-hidden="true"/><span>{paired ? copy.myAccount : copy.signIn}</span></button>
      </footer></>}
    </section>
  </div>;
}

'use client';
import '@/app/tv/broadcast.css';
const TvTradingHall = lazy(() => import('./TvTradingHall').then(module => ({ default: module.TvTradingHall })));
const TvAllStocks = lazy(() => import('./TvAllStocks').then(module => ({ default: module.TvAllStocks })));
const TvWelcomeIntro = lazy(() => import('./TvWelcomeIntro'));
import { tvFetch } from '@/lib/markets-tv/client';
import { pushTvBroadcastChannel, pushTvDisplayMode, pushTvFeature, tvDisplayModeFromPath, tvFeatureDisplayMode, tvFeatureFromLocation } from '@/lib/markets-tv/display-navigation';
import { type CSSProperties, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Smartphone, X, RefreshCw } from 'lucide-react';
import { normalizeTvSelections, TV_SELECTIONS_KEY, type TvSelections } from '@/lib/markets-tv/selections';
const TvMarketStrips = lazy(() => import('./TvMarketStrips').then(module => ({ default: module.TvMarketStrips })));
import { TvTickerContext } from './tvTickerContext';
import { DEFAULT_TV_SETTINGS, normalizeTvSettings, type TvMarket, type TvAlert, type TvDevice, type TvDisplayMode, type TvGroup, type TvNews, type TvQuote, type TvScene, type TvSettings, type TvSnapshot, type TvView } from '@/lib/markets-tv/types';
import { quoteStatus } from '@/lib/markets-tv/quotes';
import { tvQuotePrice, tvText } from '@/lib/markets-tv/i18n';
import { useTvResource, useTvScenePrefetch } from './useTvResource';
import { useTvRemote } from './useTvRemote';
import { normalizeTvChannels, TV_CHANNELS_KEY, type TvChannel } from '@/lib/markets-tv/channels';
import { useTvControls } from './useTvControls';
import { TvMotionOverride, useTvPlayback } from './useTvPlayback';
import { TV_SCENE_ORDER, tvSceneHasPrice, tvSceneIssue, tvSceneQuoteUnit, tvScenePath, tvSceneText } from '@/lib/markets-tv/scene-display';
const TvSceneDashboard = lazy(() => import('./TvSceneDashboard').then(module => ({ default: module.TvSceneDashboard })));
const TvPageTicker = lazy(() => import('./TvPageTicker').then(module => ({ default: module.TvPageTicker })));
const TvReceiverScreen = lazy(() => import('./TvReceiverScreen'));
import { TV_RECEIVER_CHANNELS, isTvReceiverChannel, nextTvReceiverChannel, receiverText, type TvReceiverChannel } from '@/lib/markets-tv/receiver';
import { receiverNewsPath, receiverNewsPayload, TV_NEWS_TOPICS } from '@/lib/markets-tv/newsReceiver';
import { TV_SESSION_IDS } from '@/lib/markets-tv/sessionSelection';
import { TvDataNotice } from './TvDataNotice';
const TvWallpaperPicker = lazy(() => import('./TvWallpaperPicker').then(module => ({ default: module.TvWallpaperPicker })));
import { wallpaperPath } from '@/lib/markets-tv/wallpapers';
import { TvHeader } from './TvHeader';
const TvAccountPicker = lazy(() => import('./TvAccountPicker').then(module => ({ default: module.TvAccountPicker })));
import { readTvProfiles, writeTvProfiles, validTvProfileToken, type TvLocalProfile } from '@/lib/markets-tv/localProfiles';
import './side-menu.css';
import { tvMenuText } from './tvMenuCopy';
import type { TvSideDestination } from './TvSideMenu';
const TvSideMenu = lazy(() => import('./TvSideMenu').then(module => ({ default: module.TvSideMenu })));
const TvToolsPanel = lazy(() => import('./TvToolsPanel').then(module => ({ default: module.TvToolsPanel })));
const TvSignOutPanel = lazy(() => import('./TvToolsPanel').then(module => ({ default: module.TvSignOutPanel })));
const TvMyAccountPanel = lazy(() => import('./TvMyAccountPanel').then(module => ({ default: module.TvMyAccountPanel })));
import { TV_WELCOME_EVENT } from '@/lib/markets-tv/welcome';
import { TvQuoteEvidence } from './TvQuoteEvidence';
const TvHeadlines = lazy(() => import('./TvSceneSidebar').then(module => ({ default: module.TvHeadlines })));
const TvNewsDetail = lazy(() => import('./TvNewsDetail'));
const TvInvestments = lazy(() => import('./TvInvestments'));
const TvBrief = lazy(() => import('./TvPanels').then(module => ({ default: module.TvBrief })));
const TvMarketMap = lazy(() => import('./TvMarketMap'));
import type { TvAtlasRegion } from '@/lib/markets-tv/atlas';
const TvPairPanel = lazy(() => import('./TvPanels').then(module => ({ default: module.TvPairPanel })));
const TvQuoteDetail = lazy(() => import('./TvPanels').then(module => ({ default: module.TvQuoteDetail })));
const TvSettingsPanel = lazy(() => import('./TvSettingsPanel').then(module => ({ default: module.TvSettingsPanel })));
const TvSessions = lazy(() => import('./TvWorldSessions'));
const TvMarketPicker = lazy(() => import('./TvMarketPicker').then(module => ({ default: module.TvMarketPicker })));
const TvInstrumentPicker = lazy(() => import('./TvInstrumentPicker').then(module => ({ default: module.TvInstrumentPicker })));
const SETTINGS_KEY = 'sfm-markets-tv-settings-v1', TOKEN_KEY = 'sfm-markets-tv-device-v1';
const EMPTY_NEWS: TvNews[] = [];
const EMPTY_MARKETS: TvMarket[] = [];
type Dialog = 'wallpapers' | 'tools' | 'settings' | 'account' | 'pair' | 'device' | 'markets' | 'instruments' | 'sessions' | 'newsTopics' | null;
export function MarketsTv({ initialStripsOnly = false, initialAllStocks = false }: { initialStripsOnly?: boolean; initialAllStocks?: boolean }) {
  const [selections, setSelections] = useState<TvSelections>({});
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [instrumentMarket, setInstrumentMarket] = useState<TvMarket | null>(null);
  const { paused: stripsPaused, explicitPlay, toggle: toggleTicker, setPlaying: setTickerPlaying } = useTvPlayback('ticker');
  const { paused: stocksPaused, toggle: toggleStocks, setPlaying: setStocksPlaying } = useTvPlayback('stocks');
  const [routeStrips, setRouteStrips] = useState(initialStripsOnly);
  const [settings, setSettings] = useState<TvSettings>(() => initialAllStocks ? { ...DEFAULT_TV_SETTINGS, displayMode: 'browse' } : DEFAULT_TV_SETTINGS), [ready, setReady] = useState(false);
  const [selectedMarket, setSelectedMarket] = useState('');
  const [atlasRegion, setAtlasRegion] = useState<TvAtlasRegion>();
  const [pageSize, setPageSize] = useState(6);
  const [cryptoPage, setCryptoPage] = useState(0);
  useEffect(() => {
    const shortScreen = window.matchMedia('(min-width: 761px) and (max-height: 650px)');
    const fit = () => { setPageSize(shortScreen.matches ? 3 : 6); setPage(0); setCryptoPage(0); };
    fit();
    shortScreen.addListener(fit);
    return () => shortScreen.removeListener(fit);
  }, []);
  const [group, setGroup] = useState<TvGroup>('global'), [view, setView] = useState<TvView>('markets');
  const [pagination, setPagination] = useState<{ view: TvView; available: boolean }>({ view: 'markets', available: false });
  const reportPagination = useCallback((available: boolean) => setPagination({ view, available }), [view]);
  const [menuOpen, setMenuOpen] = useState(true), [accountChoice, setAccountChoice] = useState(false), [profiles, setProfiles] = useState<TvLocalProfile[]>([]), [unlinking, setUnlinking] = useState(false), [unlinkError, setUnlinkError] = useState(false);
  const [toolsHaveTicker, setToolsHaveTicker] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null), [detail, setDetail] = useState<TvQuote | null>(null), [story, setStory] = useState<TvNews | null>(null);
  const [token, updateToken] = useState(''), [now, setNow] = useState(0), [page, setPage] = useState(0), [revision, setRevision] = useState(0);
  const currentToken = useRef(''), unlinkRequest = useRef<AbortController | null>(null);
  const preferencesRevision = useRef(0), accountRequestRevision = useRef(0);
  const setToken = useCallback((value: string) => { currentToken.current = value; accountRequestRevision.current = preferencesRevision.current; updateToken(value); }, []);
  useEffect(() => () => { unlinkRequest.current?.abort(); unlinkRequest.current = null; }, []);
  const [online, setOnline] = useState(true), [message, setMessage] = useState(''), [fullscreen, setFullscreen] = useState(false);
  const activity = useRef(0), alertSeen = useRef(new Set<string>()), root = useRef<HTMLDivElement>(null), syncLoaded = useRef('');
  const t = (key: Parameters<typeof tvText>[1]) => tvText(settings.language, key);
  const s = (key: Parameters<typeof tvSceneText>[1]) => tvSceneText(settings.language, key);
  const stripsOnly = routeStrips || settings.displayMode === 'strips';
  const viewing = !stripsOnly && settings.displayMode !== 'browse';
  const allStocks = !stripsOnly && !viewing && view === 'markets';
  const hall = !stripsOnly && viewing && view === 'markets' && (settings.scene || 'overview') === 'overview';
  const scene = settings.scene || 'overview';
  const receiverScreen = isTvReceiverChannel(view) && view !== 'sessions' && view !== 'investments';
  const rotation = !stripsOnly && viewing && view === 'markets' ? 'markets'
    : !stripsOnly && pagination.view === view && pagination.available ? view === 'investments' ? 'allocation' : 'pages' : null;
  const pagePlaying=(view==='sessions'||view==='investments'||receiverScreen)?settings.sessionAutoRotate!==false:settings.autoRotate;
  // The market brief always summarizes the global benchmark sample, even
  // after visiting an unpaired/empty watchlist or a rate-limited scene.
  const resourceScene = view === 'brief' ? 'overview' : scene;
  const briefPath = '/api/tv/snapshot?group=global&market=brief&pageSize=10';
  const scenePath = view === 'brief' ? briefPath : tvScenePath(resourceScene, cryptoPage, pageSize);
  const scenes = TV_SCENE_ORDER.filter(value => value !== 'watchlist' || token);
  const nextScene = scenes[(scenes.indexOf(scene) + 1) % scenes.length];
  const previousScene = scenes[scenes.indexOf(scene) > 0 ? scenes.indexOf(scene) - 1 : scenes.length - 1];
  const modal = Boolean(dialog || detail || story);
  const overlayOpen = modal || menuOpen || accountChoice;
  const device = useTvResource<{ device: TvDevice; symbols: string[]; alerts: TvAlert[] }>(token ? '/api/tv/device' : null, 60000, token);
  const catalog = useTvResource<{ markets: TvMarket[] }>(ready && ((!viewing && view !== 'map') || dialog === 'markets' || dialog === 'instruments') ? '/api/tv/catalog' : null, 300000, '', revision);
  const market = useTvResource<TvSnapshot>(ready && view !== 'map' && !stripsOnly && !viewing && !allStocks && !receiverScreen && view !== 'investments' && view !== 'sessions' && (group !== 'watchlist' || token) ? view === 'brief' && group === 'global' ? briefPath : `/api/tv/snapshot?group=${group}&page=${page}&pageSize=${pageSize}${selectedMarket ? `&market=${selectedMarket}` : ""}` : null, 60000, group === 'watchlist' ? token : '', revision);
  const sceneMarket = useTvResource<TvSnapshot>(ready && viewing && !allStocks && !receiverScreen && view !== 'investments' && view !== 'sessions' && (resourceScene !== 'watchlist' || token) ? scenePath : null, resourceScene === 'assets' || resourceScene === 'crypto' ? 15000 : 30000, resourceScene === 'watchlist' ? token : '', revision);
  useTvScenePrefetch(ready && viewing && view === 'markets' && settings.autoRotate && !overlayOpen && online && nextScene !== 'watchlist' ? tvScenePath(nextScene, cryptoPage, pageSize) : null, 30000);
  const cryptoScene = viewing && view === 'markets' && scene === 'crypto';
  const news = useTvResource<{ stories?: TvNews[] }>(ready && view !== 'map' && !stripsOnly && !receiverScreen && view !== 'investments' && view !== 'sessions' ? receiverNewsPath(cryptoScene ? 'cryptoNews' : 'news', settings.language) : null, 180000, '', revision);
  const cryptoFeed = useMemo(() => cryptoScene && news.data ? receiverNewsPayload(news.data, 'cryptoNews') : null, [cryptoScene, news.data]);
  const controls = useTvControls(root, (stripsOnly || viewing) && Boolean(settings.autoHideControls), overlayOpen);
  const close = useCallback(() => { setDialog(null); setDetail(null); setStory(null); }, []);
  const interact = useCallback(() => { activity.current = Date.now(); }, []);
  const openPair = useCallback(() => { setMenuOpen(false); setDialog('pair'); }, []);
  function openMenuDialog(next: Dialog) {
    if (next === 'tools') setToolsHaveTicker(Boolean(root.current?.querySelector('.tv-quote-marquee')));
    setMenuOpen(false); setUnlinkError(false); setDialog(next);
  }
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const chooseBroadcast = useCallback((channel: TvReceiverChannel) => {
    preferencesRevision.current++;
    pushTvBroadcastChannel(channel);
    setMenuOpen(false);
    const next: TvSettings = { ...settings, displayMode: 'viewing', broadcastChannel: channel,
      sessionIds: channel === 'sessions' && !settings.sessionIds ? [...TV_SESSION_IDS] : settings.sessionIds };
    // Save during selection so closing/reloading immediately retains the channel.
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* In-memory selection remains usable. */ }
    setView(channel); setRouteStrips(false); setDialog(null); setDetail(null); setStory(null);
    setSettings(next); activity.current = Date.now();
  }, [settings]);
  useTvRemote(() => { if (accountChoice) return; if (modal) close(); else setMenuOpen(value => !value); }, interact, modal || accountChoice, action => {
    if (allStocks) { setStocksPlaying(action === 'play' || action === 'toggle' && stocksPaused); return; }
    const play = action === 'play' || action === 'toggle' && (stripsOnly || allStocks ? stripsPaused : !pagePlaying);
    if((view==='sessions'||view==='investments'||receiverScreen)&&!stripsOnly){setSettings(value=>({...value,sessionAutoRotate:action==='play'||action==='toggle'&&value.sessionAutoRotate===false}));return;}
    setTickerPlaying(play);
    if (!stripsOnly && !allStocks) setSettings(value => view==='sessions'?{...value,sessionAutoRotate:play}:{...value,autoRotate:play});
  }, command => chooseBroadcast(command.kind === 'channelNumber' ? TV_RECEIVER_CHANNELS[command.number - 1] : nextTvReceiverChannel(view, command.step)));
  useEffect(() => {
    try { const saved = normalizeTvSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); setSettings(initialAllStocks ? { ...saved, displayMode: 'browse', broadcastChannel: undefined } : saved); if (saved.broadcastChannel && !initialStripsOnly && !initialAllStocks) setView(saved.broadcastChannel); } catch { /* Keep default display settings when storage is corrupt. */ }
    try {
      const savedToken = localStorage.getItem(TOKEN_KEY) || '', savedProfiles = readTvProfiles();
      const restored = savedProfiles.length ? savedProfiles : validTvProfileToken(savedToken) ? [{ token: savedToken, name: 'SFM TV' }] : [];
      setProfiles(restored); writeTvProfiles(restored); setToken('');
      if (restored.length) { setAccountChoice(true); setMenuOpen(false); }
    } catch { /* Device storage can be unavailable. */ }
    try { setSelections(normalizeTvSelections(JSON.parse(localStorage.getItem(TV_SELECTIONS_KEY) || '{}'))); } catch { /* Keep defaults if device storage is corrupt. */ }
    try { setChannels(normalizeTvChannels(JSON.parse(localStorage.getItem(TV_CHANNELS_KEY) || '[]'))); } catch { /* Stored channels may be unavailable. */ }
    const feature = tvFeatureFromLocation(window.location);
    const requested = new URLSearchParams(window.location.search).get('channel');
    if (feature) { setView(feature); setRouteStrips(false); setSettings(current => ({ ...current, displayMode: tvFeatureDisplayMode(feature), broadcastChannel: undefined })); }
    else if (!initialStripsOnly && !initialAllStocks && isTvReceiverChannel(requested)) { setView(requested); setSettings(current => ({ ...current, displayMode: 'viewing', broadcastChannel: requested })); }
    activity.current = Date.now(); setReady(true); setNow(Date.now()); setOnline(navigator.onLine);
    const freshness = () => { if (!document.hidden) setNow(Date.now()); };
    const timer = setInterval(freshness, 15000);
    document.addEventListener('visibilitychange', freshness);
    const network = () => setOnline(navigator.onLine);
    const screen = () => setFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener('online', network); window.addEventListener('offline', network); document.addEventListener('fullscreenchange', screen);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', freshness); window.removeEventListener('online', network); window.removeEventListener('offline', network); document.removeEventListener('fullscreenchange', screen); };
  }, [initialStripsOnly, initialAllStocks, setToken]);
  useEffect(() => { if (ready) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* Keep in-memory settings usable. */ } } }, [settings, ready]);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(TV_SELECTIONS_KEY, JSON.stringify(selections)); } catch { setMessage(tvText(settings.language, 'selectionStorageUnavailable')); }
  }, [selections, ready, settings.language]);
  useEffect(() => {
    if (device.error === 'UNAUTHORIZED' && token) {
      setProfiles(previous => { const next = previous.filter(profile => profile.token !== token); writeTvProfiles(next); return next; });
      setToken(''); setMessage(''); close(); syncLoaded.current = ''; alertSeen.current.clear(); setGroup(g => g === 'watchlist' ? 'global' : g);
      setSettings(value => ({ ...value, scene: value.scene === 'watchlist' ? 'overview' : value.scene }));
      try { localStorage.removeItem(TOKEN_KEY); } catch { /* No persistent storage. */ }
    }
    if (token && device.data) { setProfiles(previous => { const next = previous.map(profile => profile.token === token ? { ...profile, name: device.data!.device.name || profile.name } : profile); if (next.every((profile, index) => profile.name === previous[index]?.name)) return previous; writeTvProfiles(next); return next; }); }
    if (token && device.data && syncLoaded.current !== token) {
      syncLoaded.current = token;
      if (preferencesRevision.current === accountRequestRevision.current) {
        const synced = normalizeTvSettings(device.data.device.settings);
        const feature = tvFeatureFromLocation(window.location);
        const requested = new URLSearchParams(window.location.search).get('channel');
        const broadcast = !feature && !initialAllStocks && isTvReceiverChannel(requested) ? requested : synced.broadcastChannel;
        setSettings(feature ? { ...synced, displayMode: tvFeatureDisplayMode(feature), broadcastChannel: undefined }
          : initialAllStocks ? { ...synced, displayMode: 'browse', broadcastChannel: undefined } : { ...synced, ...(broadcast ? { displayMode: 'viewing', broadcastChannel: broadcast } : {}) });
        if (feature) setView(feature);
        else if (broadcast && !initialAllStocks) setView(broadcast);
      }
    }
  }, [device.error, device.data, token, initialAllStocks, setToken, close]);
  useEffect(() => {
    if (!token || !ready || syncLoaded.current !== token) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void tvFetch('/api/tv/device', { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-sfm-tv-token': token }, body: JSON.stringify({ settings }), signal: controller.signal })
        .then(response => { if (!response.ok) setMessage(tvText(settings.language, 'error')); }).catch(() => undefined);
    }, 700);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [settings, token, ready, device.data?.device.id]);
  useEffect(() => {
    if (!settings.groups.includes(group) && !(settings.groups.includes('world') && selectedMarket)) { setGroup(settings.groups[0]); setSelectedMarket(''); setPage(0); }
  }, [settings.groups, group, selectedMarket]);
  const choose = useCallback((next: TvGroup, market = '') => { setGroup(next); setSelectedMarket(market); setPage(0); activity.current = Date.now(); }, []);
  const chooseScene = useCallback((next: TvScene) => {
    preferencesRevision.current++;
    pushTvDisplayMode('viewing'); setView('markets'); setRouteStrips(false); setMenuOpen(false);
    setDialog(null); setDetail(null); setStory(null);
    setSettings(value => ({ ...value, displayMode: 'viewing', scene: next, broadcastChannel: undefined })); activity.current = Date.now();
  }, []);
  function changeDisplayMode(displayMode: TvDisplayMode) {
    preferencesRevision.current++;
    setMenuOpen(false);
    pushTvDisplayMode(displayMode);
    setAtlasRegion(undefined);
    const next: TvSettings = { ...settings, displayMode, scene: displayMode === 'viewing' ? 'overview' : settings.scene, broadcastChannel: undefined };
    setView('markets');
    setRouteStrips(false); setSettings(next); activity.current = Date.now();
    // Persist before a real /tv ↔ /tv/strips navigation unmounts this screen.
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* In-memory mode remains usable. */ }
  }
  function chooseMenu(destination: TvSideDestination) {
    close();
    if (destination === 'hall') changeDisplayMode('viewing');
    else if (destination === 'allStocks') changeDisplayMode('browse');
    else if (destination === 'strips') changeDisplayMode('strips');
    else if (destination === 'world' || destination === 'gulf' || destination === 'assets' || destination === 'crypto' || destination === 'watchlist') chooseScene(destination);
    else if (destination === 'brief' || destination === 'map') chooseFeature(destination);
    else chooseBroadcast(destination);
  }
  function chooseFeature(feature: 'brief' | 'map') {
    preferencesRevision.current++;
    const displayMode = tvFeatureDisplayMode(feature);
    pushTvFeature(feature); setRouteStrips(false); setMenuOpen(false); close();
    setView(feature); setSettings(value => ({ ...value, displayMode, broadcastChannel: undefined })); interact();
  }
  function chooseAtlasRegion(region: TvAtlasRegion) {
    preferencesRevision.current++;
    pushTvDisplayMode('browse'); setAtlasRegion(region); choose(region); setView('markets');
  }
  function applySavedChannel(channel: TvChannel) {
    preferencesRevision.current++;
    const nextView = channel.view || (isTvReceiverChannel(channel.settings.broadcastChannel) ? channel.settings.broadcastChannel : 'markets');
    const feature = nextView === 'brief' || nextView === 'map' ? nextView : null;
    const mode = feature ? tvFeatureDisplayMode(feature) : channel.settings.displayMode || (stripsOnly ? 'strips' : viewing ? 'viewing' : 'browse');
    const broadcast = mode === 'viewing' && isTvReceiverChannel(nextView) ? nextView : undefined;
    const nextSettings = normalizeTvSettings({ ...channel.settings, wallpaper: settings.wallpaper, displayMode: mode, broadcastChannel: broadcast });
    const nextSelections = normalizeTvSelections(channel.selections);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(nextSettings)); localStorage.setItem(TV_SELECTIONS_KEY, JSON.stringify(nextSelections)); } catch { /* Apply in memory even on restricted devices. */ }
    setSettings(nextSettings); setSelections(nextSelections); setView(nextView); setRouteStrips(mode === 'strips');
    choose(nextSettings.groups[0], nextSettings.marketIds?.[0] || ''); close(); setMenuOpen(false);
    if (broadcast) pushTvBroadcastChannel(broadcast); else if (feature) pushTvFeature(feature); else pushTvDisplayMode(mode);
    setMessage(`${tvText(nextSettings.language, 'channelApplied')}: ${channel.name}`);
  }
  function clearAccountContext() {
    close(); setMessage(''); setUnlinkError(false); setUnlinking(false);
    unlinkRequest.current?.abort(); unlinkRequest.current = null;
    syncLoaded.current = ''; alertSeen.current.clear(); setToken('');
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* Memory state is already cleared. */ }
  }
  const activeMenu: TvSideDestination | undefined = stripsOnly ? 'strips' : allStocks || view === 'allStocks' ? 'allStocks'
    : view === 'markets' ? scene === 'overview' ? 'hall' : scene
    : view;
  function toggleScenePlayback() {
    setSettings(value => view === 'sessions' || view === 'investments' || receiverScreen
      ? { ...value, sessionAutoRotate: !pagePlaying } : { ...value, autoRotate: !value.autoRotate }); interact();
  }
  function changeSettings(next: TvSettings) {
    preferencesRevision.current++;
    if (next.displayMode !== settings.displayMode) { setRouteStrips(false); if (receiverScreen) setView('markets'); }
    setSettings(next); activity.current = Date.now();
  }
  useEffect(() => {
    const restore = () => {
      const displayMode = tvDisplayModeFromPath(window.location.pathname);
      if (!displayMode) return;
      const feature = tvFeatureFromLocation(window.location);
      const channel = new URLSearchParams(window.location.search).get('channel');
      const broadcastChannel = !feature && displayMode === 'viewing' && isTvReceiverChannel(channel) ? channel : undefined;
      setAtlasRegion(undefined); setView(feature || broadcastChannel || 'markets'); setRouteStrips(false); close();
      setSettings(current => ({ ...current, displayMode, scene: displayMode === 'viewing' ? 'overview' : current.scene, broadcastChannel }));
      activity.current = Date.now();
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [close]);
  useEffect(() => {
    if (stripsOnly || allStocks || view !== 'markets' || !settings.autoRotate || overlayOpen) return;
    const timer = setInterval(() => {
      const instant = Date.now();
      if (document.hidden || instant - activity.current < settings.rotationSeconds * 1000) return;
      if (viewing) {
        if (!sceneMarket.data && sceneMarket.loading) return;
        if (document.activeElement?.closest('.tv-scene-body, .tv-scene-summaries, .tv-quote-marquee, .tv-hall-content')) return;
        if (sceneMarket.data?.scene === 'crypto' && sceneMarket.data.pageSize && sceneMarket.data.directoryTotal) {
          const pages = Math.ceil(sceneMarket.data.directoryTotal / sceneMarket.data.pageSize);
          setCryptoPage(((sceneMarket.data.page ?? 0) + 1) % pages);
        }
        setSettings(value => ({ ...value, scene: nextScene })); activity.current = instant; return;
      }
      const groups = settings.groups.filter(g => g !== 'watchlist' || token);
      if (groups.length) { const index = groups.indexOf(group); setGroup(groups[(index + 1) % groups.length]); setSelectedMarket(''); setPage(0); activity.current = instant; }
    }, 1000);
    return () => clearInterval(timer);
  }, [settings.autoRotate, settings.rotationSeconds, settings.groups, overlayOpen, group, token, stripsOnly, allStocks, viewing, view, sceneMarket.data, sceneMarket.loading, nextScene]);
  const activeSnapshot = viewing ? sceneMarket.data : market.data;
  useEffect(() => {
    if (!activeSnapshot || !device.data) return;
    for (const alert of device.data.alerts) {
      const q = [...activeSnapshot.quotes, ...(activeSnapshot.summary || [])].find(item => item.symbol === alert.symbol);
      if (q?.exchange?.startsWith('TD_')) continue;
      if (alert.alert_type !== 'change_exceeds' && (!alert.currency || alert.currency !== q?.currency)) continue;
      if (!q || !['available','delayed'].includes(quoteStatus(q)) || q.price === null) continue;
      const crossed = alert.alert_type === 'above' ? q.price >= alert.threshold : alert.alert_type === 'below' ? q.price <= alert.threshold
        : alert.alert_type === 'change_exceeds' && q.changePercent !== null ? Math.abs(q.changePercent) >= alert.threshold : false;
      if (!crossed) { alertSeen.current.delete(alert.id); continue; }
      if (alertSeen.current.has(alert.id)) continue;
      alertSeen.current.add(alert.id); setMessage(`${tvText(settings.language, 'alert')}: ${alert.symbol} · ${tvQuotePrice(q)} ${tvSceneQuoteUnit(q, settings.language)}`);
      if (settings.sound) { try {
        const context = new AudioContext(); const oscillator = context.createOscillator(), gain = context.createGain();
        oscillator.connect(gain); gain.connect(context.destination); gain.gain.value = 0.05; oscillator.frequency.value = 640;
        oscillator.start(); oscillator.stop(context.currentTime + 0.18); oscillator.onended = () => { void context.close(); };
      } catch { /* Sound is optional and may require a user gesture. */ } }
    }
  }, [activeSnapshot, device.data, settings.sound, settings.language]);
  useEffect(() => { if (!message) return; const timer = setTimeout(() => setMessage(''), 9000); return () => clearTimeout(timer); }, [message]);
  const linked = useCallback((value: string) => {
    setAccountChoice(false); setMessage(''); alertSeen.current.clear(); setUnlinkError(false);
    setProfiles(previous => { const next = [...previous.filter(profile => profile.token !== value), { token: value, name: 'SFM TV' }].slice(-8); writeTvProfiles(next); return next; });
    try { localStorage.setItem(TOKEN_KEY, value); } catch { /* Session remains usable in memory. */ }
    syncLoaded.current = value; setToken(value); setDialog(null); setMenuOpen(false); setGroup('watchlist');
    setSettings(s => ({ ...s, scene: 'watchlist', groups: Array.from(new Set([...s.groups, 'watchlist' as const])) }));
  }, [setToken]);
  async function unlink() {
    if (unlinkRequest.current || !currentToken.current) return;
    const requestedToken = currentToken.current;
    setUnlinking(true); setUnlinkError(false);
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 15000);
    unlinkRequest.current = controller;
    try {
      const response = await tvFetch('/api/tv/device', { method: 'DELETE', headers: { 'x-sfm-tv-token': requestedToken }, signal: controller.signal }).catch(() => null);
      // A delayed revocation must never clear a newly paired account.
      if (unlinkRequest.current !== controller || currentToken.current !== requestedToken) return;
      if (response && (response.ok || response.status === 401)) {
        setToken(''); syncLoaded.current = ''; alertSeen.current.clear(); setGroup('global'); setView('markets'); setRouteStrips(false);
        setSettings(value => ({ ...value, displayMode: 'viewing', scene: 'overview', broadcastChannel: undefined }));
        pushTvDisplayMode('viewing'); close(); setMessage(t('disconnected'));
        setProfiles(previous => { const next = previous.filter(profile => profile.token !== requestedToken); writeTvProfiles(next); return next; });
        try { localStorage.removeItem(TOKEN_KEY); } catch { /* No storage. */ }
      } else setUnlinkError(true);
    } finally {
      clearTimeout(timeout);
      if (unlinkRequest.current === controller) { unlinkRequest.current = null; setUnlinking(false); }
    }
  }
  async function toggleFullscreen() { try { if (document.fullscreenElement) await document.exitFullscreen(); else await root.current?.requestFullscreen(); } catch { setMessage(t('error')); } }
  const quotes = market.data?.quotes || [], pages = Math.max(1, Math.ceil((market.data?.directoryTotal ?? quotes.length) / pageSize));
  const shown = quotes.filter(tvSceneHasPrice).slice(0, pageSize);
  // Freshness is independent of the clock and updates at most every 15 seconds.
  const stripNow = now;
  const strips = <Suspense fallback={<div className="tv-loading" role="status">{t('loading')}</div>}><TvMarketStrips browse={!stripsOnly} selections={selections} marketIds={settings.marketIds} speed={settings.stripSpeed} marketSpeeds={settings.marketSpeeds} revision={revision} paused={stripsPaused || (!stripsOnly && overlayOpen)} markets={catalog.data?.markets || EMPTY_MARKETS} watchlistCount={device.data?.symbols.length || 0} activeMarket={selectedMarket} onQuote={setDetail} groups={settings.groups} language={settings.language} token={token} activeGroup={group} onSelect={choose} now={stripNow} /></Suspense>;
  const activeProfile = profiles.find(profile => profile.token === token);
  function renameActiveViewer(name: string) {
    const alias = name.trim().slice(0, 80);
    if (!activeProfile || !alias) return false;
    const next = profiles.map(profile => profile.token === token ? { ...profile, alias } : profile);
    if (!writeTvProfiles(next)) return false;
    setProfiles(next);
    return true;
  }
  const wallpaper = settings.wallpaper ?? 'original';
  const packaged = ready && Boolean((window as Window & { SFM_TV_ORIGIN?: string }).SFM_TV_ORIGIN);
  const wallpaperStyle = wallpaper === 'original' ? undefined : { '--tv-wallpaper': `url("${wallpaperPath(wallpaper, packaged)}")` } as CSSProperties;
  return <TvMotionOverride.Provider value={explicitPlay}><TvTickerContext.Provider value={{ enabled: ready && settings.ticker, language: settings.language, now: stripNow, paused: stripsPaused || overlayOpen, speed: settings.stripSpeed || 56, select: setDetail, toggle: toggleTicker, revision }}><div ref={root} style={wallpaperStyle} data-tv-wallpaper={wallpaper} data-tv-root data-tv-menu-open={menuOpen} data-tv-motion={explicitPlay ? 'play' : undefined} data-tv-view={view} data-accent={settings.accent || 'champagne'} className={`tv-screen tv-${settings.theme}${hall || allStocks ? ' tv-hall-screen' : ''}${viewing && scene === 'overview' && view === 'markets' ? ' tv-overview-screen' : ''}${stripsOnly ? ' tv-strips-only' : viewing ? ' tv-viewing' : ' tv-browsing'} tv-density-${settings.stripDensity || 'comfortable'}`} dir={settings.language === 'ar' ? 'rtl' : 'ltr'} lang={settings.language} onPointerDown={interact}>
    <Suspense fallback={null}><TvWelcomeIntro/></Suspense>
    {accountChoice && <Suspense fallback={<div className="tv-modal-backdrop"><section className="tv-dialog" data-tv-dialog role="dialog" aria-modal="true" aria-label={t('loading')}><p role="status">{t('loading')}</p></section></div>}><TvAccountPicker language={settings.language} profiles={profiles} packaged={packaged} wallpaperSrc={wallpaperPath(wallpaper === 'original' ? 'trading-floor' : wallpaper, packaged)} onSelect={profile => {
      clearAccountContext(); setToken(profile.token);
      try { localStorage.setItem(TOKEN_KEY, profile.token); } catch { /* Memory session remains usable. */ }
      setAccountChoice(false); setMenuOpen(true);
    }} onGuest={() => { clearAccountContext(); setAccountChoice(false); setMenuOpen(true); }}
      onAdd={() => { clearAccountContext(); setAccountChoice(false); openPair(); }}/></Suspense>}
    <TvHeader language={settings.language} ready={ready} hidden={controls.hidden} menuOpen={menuOpen} openMenu={() => { controls.wake(); setMenuOpen(true); }}/>
    {menuOpen && <Suspense fallback={null}><TvSideMenu language={settings.language} open={menuOpen} active={activeMenu} paired={Boolean(token)} deviceName={activeProfile?.alias || device.data?.device.name}
      onClose={() => setMenuOpen(false)} onNavigate={chooseMenu} channels={channels} onSavedChannel={applySavedChannel} onCustomize={() => openMenuDialog('markets')}
      onSettings={() => openMenuDialog('settings')} onMyAccount={() => openMenuDialog('account')} onSwitchAccount={() => { clearAccountContext(); setAccountChoice(true); setMenuOpen(false); }} onAccount={() => openMenuDialog(token ? 'device' : 'pair')}/></Suspense>}
    {stripsOnly ? <>

      {!online && <div className="tv-notice" role="status">{t('offline')}</div>}
      {catalog.error && <div className="tv-notice" role="status">{t('error')} <button onClick={() => setRevision(v => v + 1)}>{t('retry')}</button></div>}
      <main className="tv-strips-main">{!ready || (catalog.loading && !catalog.data) ? <div className="tv-loading" role="status"><RefreshCw className="tv-spin"/><span>{t('loading')}</span></div> : strips}</main>
    </> : allStocks ? <>
      {!online && <div className="tv-hall-error" role="status">{t('offline')}</div>}
      <Suspense fallback={<main className="tv-feature-view" role="status">{t('loading')}</main>}><TvAllStocks key={atlasRegion || 'world'} initialRegion={atlasRegion} language={settings.language} now={now} markets={catalog.data?.markets || EMPTY_MARKETS} ready={ready} revision={revision} news={news.data?.stories || EMPTY_NEWS} newsLoading={news.loading} newsError={news.error} paused={stripsPaused || overlayOpen} playing={!stocksPaused} suspended={overlayOpen} onPlayback={toggleStocks} newsPaused={overlayOpen} ticker={settings.ticker} speed={settings.stripSpeed || 56} onQuote={setDetail} onStory={setStory} onRefresh={refresh} onTickerPause={toggleTicker}/></Suspense>
    </> : viewing ? <>

      {!online && <div className="tv-scene-notice" role="status">{t('offline')}</div>}
      {receiverScreen ? <Suspense fallback={<main className="tv-feature-view" role="status">{t('loading')}</main>}><TvReceiverScreen onNewsTopics={() => setDialog('newsTopics')} onPaginationAvailable={reportPagination} key={view} channel={view} language={settings.language} now={now} revision={revision} playing={settings.sessionAutoRotate!==false&&!overlayOpen} togglePlay={()=>setSettings(value=>({...value,sessionAutoRotate:value.sessionAutoRotate===false}))} onQuote={setDetail} onStory={setStory} onRefresh={refresh}/></Suspense> : view === 'investments' ? <main className="tv-feature-view"><Suspense fallback={<p>{t('loading')}</p>}><TvInvestments onPaginationAvailable={reportPagination} suspended={overlayOpen} autoRotate={settings.sessionAutoRotate!==false} onAutoRotateChange={enabled=>setSettings(value=>({...value,sessionAutoRotate:enabled}))} token={token} language={settings.language} revision={revision} now={now} onPair={openPair} onRefresh={refresh}/></Suspense></main> : view === 'sessions' ? <main className="tv-feature-view"><Suspense fallback={<p>{t('loading')}</p>}><TvSessions onPaginationAvailable={reportPagination} suspended={menuOpen || (modal && dialog !== 'sessions')} autoRotate={settings.sessionAutoRotate!==false} onAutoRotateChange={enabled=>setSettings(value=>({...value,sessionAutoRotate:enabled}))} language={settings.language} now={now} selected={settings.sessionIds} onSelectionChange={ids=>setSettings(value=>({...value,sessionIds:ids}))}/></Suspense></main> : view === 'brief' ? <main className="tv-feature-view"><Suspense fallback={<p>{t('loading')}</p>}><TvBrief snapshot={sceneMarket.data} loading={sceneMarket.loading} error={sceneMarket.error} onRefresh={refresh} language={settings.language} now={now} select={setDetail}/></Suspense></main> : <Suspense fallback={<main className="tv-feature-view" role="status">{t('loading')}</main>}>{hall ? <TvTradingHall snapshot={sceneMarket.data} loading={!ready || sceneMarket.loading} error={sceneMarket.error} language={settings.language} now={stripNow} news={news.data?.stories || EMPTY_NEWS} newsLoading={news.loading} newsError={news.error} selected={settings.sessionIds} paused={stripsPaused || overlayOpen} newsPaused={overlayOpen} ticker={settings.ticker} speed={settings.stripSpeed || 56} onQuote={setDetail} onStory={setStory} onRefresh={refresh} onAllStocks={() => changeDisplayMode('browse')} onTickerPause={toggleTicker}/> : <TvSceneDashboard cryptoPage={cryptoPage} onCryptoPage={cryptoScene ? setCryptoPage : undefined} sessionIds={settings.sessionIds} overview={scene === 'overview'} snapshot={sceneMarket.data} loading={!ready || sceneMarket.loading} error={sceneMarket.error} language={settings.language} now={stripNow} news={cryptoScene ? cryptoFeed?.stories.slice(0, 4) || EMPTY_NEWS : news.data?.stories || EMPTY_NEWS} newsLoading={news.loading} newsError={news.error || (cryptoFeed?.invalid ? 'INVALID_FEED' : null)} linked={Boolean(token)} watchlist={scene === 'watchlist'} ticker={settings.ticker} tickerPaused={stripsPaused} speed={settings.stripSpeed || 56} onQuote={setDetail} onStory={setStory} onPair={openPair} onRefresh={refresh} onTickerPause={toggleTicker}/>}</Suspense>}
    </> : <>

    {(view === 'markets' || view === 'brief') && <nav className="tv-markets-nav" aria-label={t('markets')}>{settings.groups.map(g => <button key={g} aria-pressed={group === g} onClick={() => choose(g)}>{t(g)}</button>)}</nav>}
    {view !== 'map' && <div className="tv-section-heading"><div>{view === 'markets' ? <span className="tv-eyebrow">{t('directory')}: {market.data?.directoryTotal?.toLocaleString('en-US') ?? '—'}</span> : view === 'brief' && <span className="tv-eyebrow">{t(group)}</span>}
      <h1>{isTvReceiverChannel(view) ? receiverText(settings.language, view) : t(view === 'markets' ? group : view)}</h1></div>
      {view === 'markets' && catalog.data && !['global','crypto','forex','commodities','watchlist'].includes(group) && <label className="tv-exchange-select">{t('markets')}<select value={selectedMarket} onChange={event => { setSelectedMarket(event.target.value); setPage(0); }}><option value="">{t('allMarkets')}</option>{catalog.data.markets.filter(m => group === 'world' ? !['global','crypto','forex','commodities'].includes(m.group) : m.group === group).map(m => <option key={m.id} value={m.id}>{settings.language === 'ar' ? m.labelAr : settings.language === 'fr' ? m.labelFr : m.labelEn} ({m.count.toLocaleString('en-US')})</option>)}</select></label>}
    </div>}
    {!online && <div className="tv-notice" role="status">{t('offline')}</div>}
    {view !== 'map' && market.error && <div className="tv-notice" role="status">{t('error')} <button onClick={() => setRevision(v => v + 1)}>{t('retry')}</button></div>}
    <main className={`tv-body tv-layout-${view === 'markets' ? settings.layout : 'feature'}`}>
      <div className="tv-main-panel">
        <Suspense fallback={<p role="status">{t('loading')}</p>}>
        {view === 'investments' ? <TvInvestments onPaginationAvailable={reportPagination} suspended={overlayOpen} autoRotate={settings.sessionAutoRotate!==false} onAutoRotateChange={enabled=>setSettings(value=>({...value,sessionAutoRotate:enabled}))} token={token} language={settings.language} revision={revision} now={now} onPair={openPair} onRefresh={refresh}/> : view === 'sessions' ? <TvSessions onPaginationAvailable={reportPagination} suspended={menuOpen || (modal && dialog !== 'sessions')} autoRotate={settings.sessionAutoRotate!==false} onAutoRotateChange={enabled=>setSettings(value=>({...value,sessionAutoRotate:enabled}))} language={settings.language} now={now} selected={settings.sessionIds} onSelectionChange={ids=>setSettings(value=>({...value,sessionIds:ids}))}/> : view === 'map' ? <TvMarketMap suspended={Boolean(overlayOpen)} autoRotate={settings.sessionAutoRotate !== false} language={settings.language} group={group} select={chooseAtlasRegion} now={now}/> : view === 'brief' ? <TvBrief snapshot={market.data} loading={market.loading} error={market.error} onRefresh={refresh} language={settings.language} now={now} select={setDetail}/> : <>
          {(group !== 'watchlist' || token) && <TvDataNotice quotes={quotes} language={settings.language} retryAt={market.data?.retryAt} now={now} loading={market.loading} refresh={refresh}/>}
          {group === 'watchlist' && !token ? <div className="tv-empty"><Smartphone/><h2>{t('linkForWatchlist')}</h2><button onClick={() => setDialog('pair')}>{t('pair')}</button></div> : !ready || (market.loading && !market.data) ? <div className="tv-loading" role="status"><RefreshCw className="tv-spin"/><span>{t('loading')}</span></div> : !quotes.length ? <div className="tv-empty"><h2>{t(group === 'watchlist' ? 'emptyWatchlist' : 'noPrices')}</h2></div> : <div className="tv-quote-grid">{shown.map(q => <button className="tv-quote" data-priced={tvSceneHasPrice(q)} key={`${q.exchange || group}:${q.symbol}`} onClick={() => setDetail(q)}>
            <div className="tv-quote-top"><strong dir="ltr">{q.symbol}</strong><span>{q.exchange || q.country || ''}</span></div>
            <span className="tv-quote-name">{settings.language === 'ar' ? q.nameAr : q.name}</span>
            {tvSceneHasPrice(q) ? <><div className="tv-price-line" dir="ltr"><strong>{tvQuotePrice(q)}</strong><small>{tvSceneQuoteUnit(q, settings.language)}</small><span data-trend={q.changePercent === null ? 'flat' : q.changePercent >= 0 ? 'up' : 'down'}>{q.changePercent === null ? '—' : `${q.changePercent >= 0 ? '+' : ''}${q.changePercent.toFixed(2)}%`}</span></div>
              <TvQuoteEvidence quote={q} language={settings.language} now={now}/></>
              : <small className="tv-status" data-status="unavailable">{s(tvSceneIssue(q.issue))}</small>}
          </button>)}</div>}
          <div className="tv-pagination"><span>{t('coverage')}: <b dir="ltr">{market.data ? `${market.data.available} / ${market.data.total}` : '—'}</b></span><div><button disabled={page === 0} aria-label={t('previous')} onClick={() => setPage(p => Math.max(0,p - 1))}><ArrowLeft/></button><span dir="ltr">{page + 1} / {pages}</span><button disabled={page >= pages - 1} aria-label={t('next')} onClick={() => setPage(p => p + 1)}><ArrowRight/></button></div></div>
        </>}
        </Suspense>
      </div>
      {view === 'markets' && settings.layout === 'balanced' && <aside className="tv-news-panel"><Suspense fallback={<p role="status">{t('loading')}</p>}><TvHeadlines onRetry={refresh} news={news.data?.stories || EMPTY_NEWS} newsLoading={news.loading} newsError={news.error} language={settings.language} now={now} onStory={setStory}/></Suspense></aside>}
    </main>
    {view === 'markets' && settings.ticker && strips}
    </>}
    {!stripsOnly && (view === 'map' || view === 'sessions') && <Suspense fallback={null}><TvPageTicker path={tvScenePath('overview')}/></Suspense>}
    {!stripsOnly && view === 'brief' && <Suspense fallback={null}><TvPageTicker quotes={[...(activeSnapshot?.summary || []), ...(activeSnapshot?.quotes || [])]} loading={viewing ? sceneMarket.loading : market.loading}/></Suspense>}
    {message && <div className="tv-toast" role="status">{message}</div>}
    {modal && <div className="tv-modal-backdrop"><section data-tv-dialog role="dialog" aria-modal="true" aria-labelledby="tv-dialog-title" className={`tv-dialog${detail ? ' tv-quote-dialog' : dialog === 'sessions' ? ' tv-sessions-dialog' : dialog === 'markets' ? ' tv-picker-dialog tv-market-picker-dialog' : dialog === 'instruments' ? ' tv-picker-dialog' : dialog === 'settings' ? ' tv-settings-dialog' : ''}`}><header><h2 id="tv-dialog-title">{dialog === 'wallpapers' ? tvMenuText(settings.language, 'wallpapers') : dialog === 'account' ? tvMenuText(settings.language, 'myAccount') : dialog === 'newsTopics' ? receiverText(settings.language, 'newsTopics') : dialog === 'tools' ? tvMenuText(settings.language, 'tools') : dialog === 'device' ? tvMenuText(settings.language, 'signOut') : dialog === 'pair' ? tvMenuText(settings.language, 'signIn') : detail ? (settings.language === 'ar' ? detail.nameAr : detail.name) : story ? t('news') : t(dialog === 'sessions' ? 'sessions' : dialog === 'instruments' ? 'customizeInstruments' : dialog === 'markets' ? 'customizeMarkets' : dialog === 'settings' ? 'settings' : 'pair')}</h2><button onClick={close} aria-label={t('close')}><X aria-hidden="true"/><span>{t('close')}</span></button></header>
      <Suspense fallback={<p role="status">{t('loading')}</p>}>
      {dialog === 'wallpapers' && <TvWallpaperPicker language={settings.language} selected={wallpaper} packaged={packaged} onSelect={value => { changeSettings({ ...settings, wallpaper: value }); close(); }}/>}
      {dialog === 'account' && <TvMyAccountPanel language={settings.language} viewerName={activeProfile?.alias || activeProfile?.name} onRename={renameActiveViewer}/>}
      {dialog === 'newsTopics' && <div className="tv-news-topics" data-tv-focus-grid>
        {TV_NEWS_TOPICS.map(topic => <button key={topic} type="button" aria-pressed={view === topic}
          data-tv-initial-focus={view === topic || (topic === 'news' && !TV_NEWS_TOPICS.some(item => item === view)) ? '' : undefined} data-tv-focus-key={`topic:${topic}`}
          onClick={() => chooseBroadcast(topic)}>{receiverText(settings.language, topic)}</button>)}
      </div>}
      {dialog === 'markets' && <TvMarketPicker markets={catalog.data?.markets || EMPTY_MARKETS} settings={settings} change={changeSettings} selections={selections} done={() => { close(); changeDisplayMode('strips'); }} initialMarketId={instrumentMarket?.id} loading={catalog.loading} error={Boolean(catalog.error)} retry={refresh} customize={market => { setInstrumentMarket(market); setDialog('instruments'); }}/>}
      {dialog === 'settings' && <TvSettingsPanel onReplay={() => { close(); window.dispatchEvent(new Event(TV_WELCOME_EVENT)); }} settings={settings} change={changeSettings} stripsOnly={stripsOnly} displayMode={stripsOnly ? 'strips' : viewing ? 'viewing' : 'browse'} changeDisplayMode={changeDisplayMode} customize={() => setDialog('markets')} onWallpapers={() => setDialog('wallpapers')} onTools={() => openMenuDialog('tools')}/>}
      {dialog === 'instruments' && instrumentMarket && <TvInstrumentPicker key={instrumentMarket.id} market={instrumentMarket} language={settings.language} selected={selections[instrumentMarket.id]} done={close} back={() => setDialog('markets')} change={symbols => setSelections(current => { const next = { ...current }; if (symbols === undefined) delete next[instrumentMarket.id]; else next[instrumentMarket.id] = symbols; return normalizeTvSelections(next); })}/>}
      {dialog === 'pair' && <TvPairPanel language={settings.language} onLinked={linked}/>}
      {dialog === 'device' && <TvSignOutPanel language={settings.language} deviceName={device.data?.device.name} busy={unlinking} error={unlinkError} onConfirm={() => void unlink()} onCancel={close}/>}
      {dialog === 'tools' && <TvToolsPanel language={settings.language} fullscreen={fullscreen} online={online} tickerPaused={stripsPaused} playing={pagePlaying}
        tickerControls={stripsOnly || (settings.ticker && (view === 'markets' || toolsHaveTicker))} rotation={rotation}
        onFullscreen={() => void toggleFullscreen()} onRefresh={refresh} onTicker={toggleTicker} onPlayback={toggleScenePlayback}
        onPrevious={() => chooseScene(previousScene)} onNext={() => chooseScene(nextScene)}/>}
      {dialog === 'sessions' && <TvSessions suspended={menuOpen || (modal && dialog !== 'sessions')} autoRotate={settings.sessionAutoRotate!==false} onAutoRotateChange={enabled=>setSettings(value=>({...value,sessionAutoRotate:enabled}))} language={settings.language} now={now} selected={settings.sessionIds} onSelectionChange={ids=>setSettings(value=>({...value,sessionIds:ids}))}/>}
      {detail && <TvQuoteDetail quote={detail} language={settings.language} now={now}/>}
      {story && <TvNewsDetail story={story} language={settings.language} now={now}/>}
      </Suspense>
    </section></div>}
  </div></TvTickerContext.Provider></TvMotionOverride.Provider>;
}



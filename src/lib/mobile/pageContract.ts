/**
 * Screens the phone apps draw from data. The server sends finished text and
 * figures in one language; the app draws each block with its own components.
 * A new section therefore needs no new app release.
 */
export const MOBILE_PAGE_VERSION = 1;

export type PageTone = 'rise' | 'fall' | 'muted';
/** Opens another page of this kind. `params` become its query string. */
export type PageLink = { page: string; params?: Record<string, string> };

export type PageAction = {
  action: string;
  id?: string;
  label: string;
  destructive?: boolean;
  /** Asked before the request is sent. */
  confirm?: string;
  /** Asks for a short written answer, sent as `reason`. */
  prompt?: string;
};

export type PageIcon = 'stock' | 'property' | 'crypto' | 'metal' | 'other' | 'target' | 'radar' | 'trend' | 'bars' | 'up' | 'bell' | 'calendar' | 'scale' | 'eye';

export type PageFigure = { label: string; value: string; detail?: string; tone?: PageTone };
export type PageRow = {
  id: string;
  title: string;
  detail?: string;
  value?: string;
  valueDetail?: string;
  tone?: PageTone;
  link?: PageLink;
  /** https only. */
  url?: string;
  /** Path of a logo PNG on this site. The app falls back to `symbol` letters when it answers 404. */
  logo?: string;
  symbol?: string;
  icon?: PageIcon;
  /** A short coloured word beside the detail, such as buy or sell. */
  badge?: { label: string; tone?: PageTone };
  /** A small bar beside `valueDetail`, 0 to 1. */
  share?: number;
  /** Where a line crosses the `share` bar, 0 to 1. With it the bar is wide and stands alone. */
  mark?: number;
  /** A bar under the row, with a word at each end. */
  progress?: { share: number; start: string; end: string };
  /** Recent prices, oldest first, for a small line. */
  spark?: number[];
  actions?: PageAction[];
};
export type PageBar = { label: string; value: string; share: number; tone?: PageTone };
export type PageSignal = {
  id: string;
  symbol: string;
  side: 'buy' | 'sell';
  sideLabel: string;
  confidence: string;
  price: string;
  target: string;
  targetChange: string;
  stop: string;
  stopChange: string;
  /** Where the price sits between the lower and the higher of target and stop, 0 to 1. */
  position: number;
  reasons: string[];
  action?: PageAction;
  name?: string;
  logo?: string;
  /** The second button of the card. */
  more?: { label: string; link: PageLink };
};
export type PageField = {
  key: string;
  label: string;
  type: 'text' | 'multiline' | 'number' | 'date' | 'month' | 'choice' | 'toggle';
  value?: string;
  placeholder?: string;
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
};

export type PageBlock =
  /** The one figure a page is about, on the brand colour. */
  | { kind: 'hero'; label: string; value: string; change?: string; changeTone?: PageTone; changeLabel?: string; detail?: string; segments?: Array<{ label: string; value: string; share: number }>; share?: number; stats?: Array<{ label: string; value: string }>; points?: number[] }
  /** One-tap filters. The choice becomes the page parameter `param`. With `menu`, one small menu under that name; with `grid`, large buttons two by two. */
  | { kind: 'chips'; menu?: string; grid?: boolean; param: string; value: string; options: Array<{ value: string; label: string; icon?: PageIcon }> }
  | { kind: 'buttons'; items: Array<{ label: string; primary?: boolean; link?: PageLink; action?: PageAction }> }
  /** Square shortcuts to other pages. */
  | { kind: 'tiles'; title?: string; items: Array<{ label: string; icon: PageIcon; link: PageLink }> }
  /** What pulls a reading up and what pulls it down. `share` runs from -1 to 1. */
  | { kind: 'balance'; title?: string; items: Array<{ label: string; value: string; share: number }> }
  /** One setting that is on or off. `action` is what a tap sends. */
  | { kind: 'switch'; label: string; detail?: string; on: boolean; action: PageAction }
  /** `warning` draws the text on an amber ground, with `title` as its first words. */
  | { kind: 'text'; title?: string; body: string; muted?: boolean; warning?: boolean }
  /** How one total divides, as a coloured bar with a line of words for each part. `share` runs from 0 to 1. */
  | { kind: 'split'; title?: string; items: Array<{ label: string; amount: string; value: string; share: number }> }
  /** Two changes over the same days, in percent. The first line is the reader's own. */
  | { kind: 'compare'; title?: string; note?: string; start: string; end: string; lines: Array<{ label: string; value: string; tone?: PageTone; points: number[] }> }
  /** `logo` is a path on this site that answers with a PNG, or 404 when no verified logo exists. */
  | { kind: 'asset'; symbol: string; name: string; logo: string; price: string; change?: string; detail?: string; tone?: PageTone }
  /** Closing prices, oldest first. `ranges` are the windows the reader can pick, in days. */
  | { kind: 'chart'; title?: string; points: Array<{ date: string; label: string; value: number; text: string }>; ranges: Array<{ days: number; label: string }> }
  | { kind: 'headline'; label: string; value: string; detail?: string; tone?: PageTone; share?: number }
  | { kind: 'figures'; title?: string; note?: string; items: PageFigure[] }
  | { kind: 'rows'; title?: string; note?: string; empty?: string; total?: string; items: PageRow[] }
  | { kind: 'bars'; title?: string; items: PageBar[] }
  | { kind: 'signals'; title?: string; empty?: string; items: PageSignal[] }
  /** A GET form reloads the page with its values; a POST form performs `action`. `search` draws its one field as a search box. */
  | { kind: 'form'; search?: boolean; title?: string; note?: string; method: 'GET' | 'POST'; action?: string; id?: string; submit: string; confirm?: string; fields: PageField[] };

/** `add` puts a plus button beside the title. `done` closes the page the action was sent from. */
export type MobileScreen = { title: string; message?: string; done?: boolean; add?: { label: string; link: PageLink }; blocks: PageBlock[] };
export type MobileScreenResponse = { ok: true; version: number; screen: MobileScreen };

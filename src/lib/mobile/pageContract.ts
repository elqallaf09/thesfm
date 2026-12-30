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
  | { kind: 'text'; title?: string; body: string; muted?: boolean }
  /** `logo` is a path on this site that answers with a PNG, or 404 when no verified logo exists. */
  | { kind: 'asset'; symbol: string; name: string; logo: string; price: string; change?: string; detail?: string; tone?: PageTone }
  /** Closing prices, oldest first. `ranges` are the windows the reader can pick, in days. */
  | { kind: 'chart'; title?: string; points: Array<{ date: string; label: string; value: number; text: string }>; ranges: Array<{ days: number; label: string }> }
  | { kind: 'headline'; label: string; value: string; detail?: string; tone?: PageTone; share?: number }
  | { kind: 'figures'; title?: string; note?: string; items: PageFigure[] }
  | { kind: 'rows'; title?: string; note?: string; empty?: string; items: PageRow[] }
  | { kind: 'bars'; title?: string; items: PageBar[] }
  | { kind: 'signals'; title?: string; empty?: string; items: PageSignal[] }
  /** A GET form reloads the page with its values; a POST form performs `action`. */
  | { kind: 'form'; title?: string; note?: string; method: 'GET' | 'POST'; action?: string; id?: string; submit: string; confirm?: string; fields: PageField[] };

export type MobileScreen = { title: string; message?: string; blocks: PageBlock[] };
export type MobileScreenResponse = { ok: true; version: number; screen: MobileScreen };

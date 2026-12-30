import { createHash } from 'node:crypto';
import type { EconomicCalendarEvent, EconomicCalendarProviderName } from './types';

export const OFFICIAL_CALENDAR_SOURCES = [
  { provider: 'bea', name: 'U.S. Bureau of Economic Analysis', country: 'US', currency: 'USD', timezone: 'America/New_York', url: 'https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics', page: 'https://www.bea.gov/news/schedule', format: 'ics' },
  { provider: 'boc', name: 'Bank of Canada', country: 'CA', currency: 'CAD', timezone: 'America/Toronto', url: 'https://www.bankofcanada.ca/press/upcoming-events/', format: 'boc' },
  { provider: 'bls', name: 'U.S. Bureau of Labor Statistics', country: 'US', currency: 'USD', timezone: 'America/New_York', url: 'https://www.bls.gov/schedule/news_release/bls.ics', format: 'ics' },
  { provider: 'ons', name: 'Office for National Statistics', country: 'GB', currency: 'GBP', timezone: 'Europe/London', url: 'https://www.ons.gov.uk/calendar/releasecalendar?release-type=type-upcoming&limit=100', format: 'ics' },
  { provider: 'fomc', name: 'Federal Reserve', country: 'US', currency: 'USD', timezone: 'America/New_York', url: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm', format: 'fomc' },
  { provider: 'ecb', name: 'European Central Bank', country: 'EU', currency: 'EUR', timezone: 'Europe/Berlin', url: 'https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html', format: 'ecb' },
] as const;
export type OfficialCalendarSource = typeof OFFICIAL_CALENDAR_SOURCES[number];

/** Convert the publisher's wall clock to UTC, checking DST rather than using a fixed offset. */
export function officialCalendarTime(value: string, zone: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!match) return null; // Do not invent a release time for an all-day or undated event.
  const [, year, month, day, hour, minute, second, utc] = match;
  const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}`;
  const wall = Date.parse(`${iso}Z`);
  if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 19) !== iso) return null;
  if (utc) return new Date(wall).toISOString();
  const aliases: Record<string, string> = { 'US-Eastern': 'America/New_York', 'US/Eastern': 'America/New_York', 'Eastern Standard Time': 'America/New_York' };
  try {
    const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone: aliases[zone] ?? zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    const local = (at: number) => {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(at)).map(part => [part.type, part.value]));
      return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
    };
    let candidate = wall;
    for (let i = 0; i < 3; i += 1) candidate += wall - Date.parse(`${local(candidate)}Z`);
    return local(candidate) === iso ? new Date(candidate).toISOString() : null;
  } catch { return null; }
}

function plain(value: string) {
  return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;|&#160;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
}

const pageUrl = (source: OfficialCalendarSource): string => 'page' in source ? source.page : source.url;
// Methodology notes, series updates and sub-national breakdowns are not the headline release.
const SECONDARY = /methodolog|time series|\bdata ?sets?\b|quality and|user guide|\bby (?:county|state|region|metropolitan)|\bregional\b|\bexperimental\b|\bdevelopments in\b|\btransformation of\b/i;

function makeEvent(title: string, at: string, source: OfficialCalendarSource, url: string = pageUrl(source)): EconomicCalendarEvent {
  const id = createHash('sha256').update(`${source.provider}|${at}|${title}`).digest('hex').slice(0, 24);
  // Impact is our documented classification, not a value claimed by the publisher.
  const impact = SECONDARY.test(title) ? 'unknown' : /consumer price|inflation|employment situation|\bgdp\b|gross domestic product|personal income and outlays|interest rate|policy rate|monetary policy report/i.test(title) ? 'high'
    : /producer price|retail sales|labour market|labor market|trade|job openings|business outlook/i.test(title) ? 'medium' : 'unknown';
  return { id: `sfm-${id}`, title: title.slice(0, 500), country: source.country, currency: source.currency, dateTimeUtc: at,
    impact, impactMethod: 'sfm-title-rule-v2', actual: null, forecast: null, previous: null, unit: null,
    source: source.name, provider: source.provider, sourceUrl: url };
}

export function parseOfficialIcs(text: string, source: OfficialCalendarSource): EconomicCalendarEvent[] {
  if (!text.includes('BEGIN:VCALENDAR') || !text.includes('END:VCALENDAR')) throw new Error('invalid_calendar');
  const events: EconomicCalendarEvent[] = [];
  for (const block of text.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1)) {
    const section = block.split('END:VEVENT')[0];
    if (/^STATUS:CANCELLED\s*$/m.test(section) || /^RRULE:/m.test(section)) continue;
    const date = section.match(/^DTSTART((?:;[^:\r\n]+)*):([^\r\n]+)/m);
    const title = section.match(/^SUMMARY(?:;[^:\r\n]+)?:([^\r\n]+)/m)?.[1].replace(/\\[nN]/g, ' ').replace(/\\([,;\\])/g, '$1').trim();
    const zone = date?.[1].match(/TZID=([^;]+)/)?.[1].replace(/^"|"$/g, '') ?? source.timezone;
    const at = date ? officialCalendarTime(date[2].trim(), zone) : null;
    if (!title || !at) continue;
    const rawUrl = section.match(/^URL(?:;[^:\r\n]+)?:([^\r\n]+)/m)?.[1].trim();
    let url: string = pageUrl(source);
    try { if (rawUrl && new URL(rawUrl).protocol === 'https:') url = rawUrl; } catch { /* Publisher URL remains available. */ }
    events.push(makeEvent(title, at, source, url));
  }
  return events;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const wallClock = (year: string, month: number, day: string, time: string) => `${year}${String(month).padStart(2, '0')}${day.padStart(2, '0')}T${time}00`;

/** The Fed announces its decision at 14:00 Eastern on the second day; strategy-only meetings have none. */
export function parseFomcSchedule(text: string, source: OfficialCalendarSource): EconomicCalendarEvent[] {
  const events: EconomicCalendarEvent[] = [];
  const sections = plain(text).split(/(?=\b20\d{2} FOMC Meetings\b)/).filter(section => /^20\d{2} FOMC Meetings/.test(section));
  const meeting = /\b(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov)\/)?(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec|May)\s+(\d{1,2})\s*[-–]\s*(\d{1,2})(?!\d)/g;
  for (const section of sections) {
    const year = section.slice(0, 4);
    const matches = [...section.matchAll(meeting)];
    matches.forEach((match, index) => {
      const detail = section.slice(match.index + match[0].length, matches[index + 1]?.index);
      if (/Monetary Policy Strategy Meeting/i.test(detail)) return;
      const at = officialCalendarTime(wallClock(year, MONTHS.indexOf(match[1].slice(0, 3).toLowerCase()) + 1, match[3], '1400'), source.timezone);
      if (at) events.push(makeEvent('Federal Reserve interest rate decision (FOMC)', at, source));
    });
  }
  if (!events.length) throw new Error('invalid_fomc_schedule');
  return events;
}

/** The ECB publishes its decision at 14:15 Frankfurt time on day 2 of each monetary policy meeting. */
export function parseEcbSchedule(text: string, source: OfficialCalendarSource): EconomicCalendarEvent[] {
  const events: EconomicCalendarEvent[] = [];
  for (const entry of plain(text).split(/(?=\b\d{2}\/\d{2}\/\d{4}\b)/)) {
    const date = entry.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (!date || /non-monetary/i.test(entry) || !/monetary policy meeting/i.test(entry) || !/\(Day 2\)/i.test(entry)) continue;
    const at = officialCalendarTime(wallClock(date[3], Number(date[2]), date[1], '1415'), source.timezone);
    if (at) events.push(makeEvent('European Central Bank interest rate decision', at, source));
  }
  if (!events.length) throw new Error('invalid_ecb_schedule');
  return events;
}

export function parseBocSchedule(text: string, source: OfficialCalendarSource): EconomicCalendarEvent[] {
  if (!text.includes('eventscalendar-')) throw new Error('invalid_boc_schedule');
  const events: EconomicCalendarEvent[] = [];
  for (const match of text.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)) {
    const block = match[1];
    const date = plain(block.match(/<span[^>]*class=['"][^'"]*media-date[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? '');
    const link = block.match(/<a href="(https:\/\/www\.bankofcanada\.ca\/[^" ]+)"[^>]*data-content-type="Upcoming events"[^>]*>([\s\S]*?)<\/a>/i);
    const time = plain(block).match(/\b(\d{1,2}):(\d{2})\s*\(ET\)/);
    // Exclude untimed speeches/holidays instead of assigning midnight as a release time.
    if (!link || !time || !date) continue;
    const day = new Date(`${date} 00:00:00 GMT`);
    if (!Number.isFinite(day.getTime())) continue;
    const at = officialCalendarTime(`${day.toISOString().slice(0, 10).replace(/-/g, '')}T${time[1].padStart(2, '0')}${time[2]}00`, source.timezone);
    if (at) events.push(makeEvent(plain(link[2]), at, source, link[1]));
  }
  if (!events.length) throw new Error('invalid_boc_schedule');
  return events;
}

export async function fetchOfficialCalendar(source: OfficialCalendarSource, force = false): Promise<EconomicCalendarEvent[]> {
  const response = await fetch(source.url, { ...(force ? { cache: 'no-store' as const } : { next: { revalidate: 1800 } }), signal: AbortSignal.timeout(4000), headers: { accept: 'text/calendar,text/html;q=0.9', 'user-agent': 'THE-SFM/1.0 (+https://www.the-sfm.com)' } });
  if (!response.ok) throw new Error(`http_${response.status}`);
  const text = await response.text();
  if (text.length > 2_000_000) throw new Error('calendar_too_large');
  const parse = { ics: parseOfficialIcs, boc: parseBocSchedule, fomc: parseFomcSchedule, ecb: parseEcbSchedule }[source.format];
  return parse(text, source);
}

export function officialSourceUrl(provider: EconomicCalendarProviderName) {
  const source = OFFICIAL_CALENDAR_SOURCES.find(item => item.provider === provider);
  return source ? pageUrl(source) : null;
}

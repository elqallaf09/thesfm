import { financialRowDate, realizedExpenseRows, realizedIncomeRows, type FinancialRow } from '@/lib/dashboard/financialMetrics';
import { activeDebtRows, debtBalance, firstNumber, firstText, isCurrency } from '@/lib/dashboard/executiveOverview';
import { personalExpenseRows, personalIncomeRows } from '@/lib/data/financeData';

/** Days are written YYYY-MM-DD, so no time zone can move one. */
export type Day = string;
export const dayOf = (date: Date): Day => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const kuwaitDay = (now = new Date()): Day => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait' }).format(now);
/** Noon of the Kuwaiti day on the server's own clock. Between midnight and 3 in Kuwait the server is still on the day before, and would drop what was recorded today. */
export const kuwaitClock = (now = new Date()): Date => new Date(`${kuwaitDay(now)}T12:00:00`);
const stamp = (day: Day) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: Day, count: number): Day => new Date(stamp(day) + count * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: Day, to: Day) => Math.round((stamp(to) - stamp(from)) / 86_400_000);
/** The same day of a month `count` months away. A short month ends on its last day. */
export function addMonths(day: Day, count: number, dayOfMonth = Number(day.slice(8))): Day {
  const month = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + count, year = Math.floor(month / 12), index = month % 12;
  const last = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  return `${year}-${String(index + 1).padStart(2, '0')}-${String(Math.min(dayOfMonth, last)).padStart(2, '0')}`;
}

/** The one list of spending categories the apps offer. The ids are the website's own. */
export const SPENDING = ['food', 'groceries', 'transport', 'shopping', 'utilities', 'housing', 'health', 'education', 'entertainment', 'subscriptions', 'debt', 'other'] as const;
export type Spending = typeof SPENDING[number];
const SAME: Record<string, Spending> = { bills: 'utilities', rent: 'housing', subscription: 'subscriptions', business_subscription: 'subscriptions', loans: 'debt', restaurants: 'food', travel: 'other' };
export const spendingCategory = (value: unknown): Spending => {
  const text = String(value ?? '').trim().toLowerCase();
  return SAME[text] ?? ((SPENDING as readonly string[]).includes(text) ? text as Spending : 'other');
};

export type Spent = { day: Day; amount: number; category: Spending; name: string };
export type Coming = { id: string; day: Day; amount: number; name: string; kind: 'debt' | 'subscription' };
export type Payday = { day: Day; amount: number; name: string };
export type MoneyRows = { income: FinancialRow[]; expenses: FinancialRow[]; debts: FinancialRow[] };

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const dateText = (row: Record<string, unknown>, keys: string[]) => { for (const key of keys) { const text = String(row[key] ?? '').slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text; } return null; };
const STEP: Record<string, (day: Day, count: number) => Day> = { weekly: (day, count) => addDays(day, 7 * count), monthly: addMonths, quarterly: (day, count) => addMonths(day, 3 * count), yearly: (day, count) => addMonths(day, 12 * count), annual: (day, count) => addMonths(day, 12 * count) };
const STOPPED = new Set(['paused', 'cancelled', 'canceled', 'expired', 'inactive', 'trial']);

/** Every date a repeating payment falls on from `from` to `to`, both included. */
function occurrences(anchor: Day, frequency: string, from: Day, to: Day): Day[] {
  const step = STEP[frequency] ?? addMonths, found: Day[] = [];
  let count = 0;
  while (count > -600 && step(anchor, count) > from) count -= 1;
  for (; count < 600; count += 1) { const day = step(anchor, count); if (day > to) break; if (day >= from) found.push(day); }
  return found;
}

const isSubscription = (row: FinancialRow) => spendingCategory(row.category) === 'subscriptions' || String(record(row.enhanced).created_from ?? row.source ?? '').toLowerCase().includes('subscription');

function subscriptions(rows: FinancialRow[]) {
  return rows.filter(isSubscription).flatMap(row => {
    const enhanced = record(row.enhanced), amount = firstNumber(row, ['amount']), started = dateText(row, ['date', 'created_at']);
    if (STOPPED.has(String(enhanced.subscription_status ?? enhanced.status ?? '').toLowerCase()) || !amount || amount <= 0 || !started) return [];
    return [{ id: String(row.id), name: firstText(row, ['name']) ?? '', amount, started, anchor: dateText(enhanced, ['next_renewal_date']) ?? started, frequency: String(enhanced.billing_frequency ?? 'monthly').toLowerCase() }];
  });
}

/** Only what the reader wrote down, each entry once on its own day. A renewal nobody recorded is not in it. */
export function recordedSpending(rows: MoneyRows, currency: string, from: Day, to: Day, now = new Date()): Spent[] {
  return realizedExpenseRows(personalExpenseRows(rows.expenses).filter(row => isCurrency(row, currency)), kuwaitClock(now)).flatMap((row): Spent[] => {
    const date = financialRowDate(row, 'expense'), amount = firstNumber(row, ['amount']);
    return date && amount && amount > 0 ? [{ day: dayOf(date), amount, category: row.debt_id ? 'debt' : isSubscription(row) ? 'subscriptions' : spendingCategory(row.category), name: firstText(row, ['name']) ?? '' }] : [];
  }).filter(item => item.day >= from && item.day <= to).sort((left, right) => right.day.localeCompare(left.day));
}

/** What was spent from `from` to `to`. An active subscription counts on each day it renews. */
export function spending(rows: MoneyRows, currency: string, from: Day, to: Day, now = new Date()): Spent[] {
  const mine = personalExpenseRows(rows.expenses).filter(row => isCurrency(row, currency));
  const running = subscriptions(mine), repeating = new Set(running.map(item => item.id));
  const once = realizedExpenseRows(mine, kuwaitClock(now)).flatMap((row): Spent[] => {
    const date = financialRowDate(row, 'expense'), amount = firstNumber(row, ['amount']);
    if (repeating.has(String(row.id)) || !date || !amount || amount <= 0) return [];
    return [{ day: dayOf(date), amount, category: row.debt_id ? 'debt' : spendingCategory(row.category), name: firstText(row, ['name']) ?? '' }];
  }).filter(item => item.day >= from && item.day <= to);
  const renewals = running.flatMap(item => occurrences(item.anchor, item.frequency, item.started > from ? item.started : from, to).map((day): Spent => ({ day, amount: item.amount, category: 'subscriptions', name: item.name })));
  return [...once, ...renewals].sort((left, right) => right.day.localeCompare(left.day));
}

/** Instalments and renewals after `from`, up to and including `to`. */
export function coming(rows: MoneyRows, currency: string, from: Day, to: Day): Coming[] {
  const mine = personalExpenseRows(rows.expenses).filter(row => isCurrency(row, currency));
  const debts = activeDebtRows(rows.debts).filter(row => isCurrency(row, currency)).flatMap((row): Coming[] => {
    const monthly = firstNumber(row, ['monthly_payment']), balance = debtBalance(row), dueDay = Math.trunc(Number(row.payment_day)) || Number(dateText(row, ['first_payment_date', 'start_date'])?.slice(8));
    if (!monthly || monthly <= 0 || balance === null || balance <= 0 || !dueDay) return [];
    let left = balance;
    const first = dateText(row, ['first_payment_date', 'start_date']) ?? from;
    // An instalment already recorded this month is not asked for again.
    const paid = new Set(mine.filter(item => item.debt_id && item.debt_id === row.id).map(item => dateText(item, ['date', 'created_at'])?.slice(0, 7)));
    return occurrences(addMonths(from, 0, dueDay), 'monthly', from, to).filter(day => day >= first && !paid.has(day.slice(0, 7))).flatMap((day): Coming[] => {
      const amount = Math.min(monthly, left);
      if (amount <= 0) return [];
      left -= amount;
      return [{ id: `${row.id}-${day}`, day, amount, name: firstText(row, ['name', 'creditor_name']) ?? '', kind: 'debt' }];
    });
  });
  const renewals = subscriptions(mine).flatMap(item => occurrences(item.anchor, item.frequency, addDays(from, 1), to).map((day): Coming => ({ id: `${item.id}-${day}`, day, amount: item.amount, name: item.name, kind: 'subscription' })));
  return [...debts, ...renewals].sort((left, right) => left.day.localeCompare(right.day));
}

type Repeating = { name: string; amount: number; anchor: Day; ends: Day | null; frequency: string; salary: boolean };
function repeatingIncome(rows: FinancialRow[], currency: string): Repeating[] {
  return personalIncomeRows(rows).filter(row => isCurrency(row, currency) && row.is_recurring === true && row.is_active !== false && !row.parent_recurring_income_id).flatMap(row => {
    const amount = firstNumber(row, ['amount']), anchor = dateText(row, ['recurrence_start_date', 'start_date', 'received_date', 'created_at']);
    if (!amount || amount <= 0 || !anchor) return [];
    return [{ name: firstText(row, ['label', 'source_name', 'category']) ?? '', amount, anchor, ends: dateText(row, ['recurrence_end_date', 'end_date']), frequency: String(row.frequency ?? 'monthly').toLowerCase(), salary: /salary/.test(`${row.category} ${row.income_type}`.toLowerCase()) }];
  });
}
const paydays = (item: Repeating, from: Day, to: Day): Payday[] => occurrences(item.anchor, item.frequency, item.anchor > from ? item.anchor : from, item.ends && item.ends < to ? item.ends : to).map(day => ({ day, amount: item.amount, name: item.name }));

export type MoneyPlan = {
  /** The cycle runs from the last payday to the day before the next one, or over the calendar month when no pay repeats. */
  from: Day; today: Day; next: Day; payday: boolean; daysLeft: number;
  income: number; spent: number; due: number; left: number;
  /** What can be spent each day until `next`. Negative money gives zero. */
  daily: number; coming: Coming[]; expensesSeen: boolean;
};

export function moneyPlan(rows: MoneyRows, currency: string, now = new Date()): MoneyPlan {
  const today = kuwaitDay(now), repeating = repeatingIncome(rows.income, currency).filter(item => !item.ends || item.ends >= today);
  const main = repeating.filter(item => item.frequency === 'monthly').sort((left, right) => Number(right.salary) - Number(left.salary) || right.amount - left.amount)[0];
  const from = main ? occurrences(main.anchor, 'monthly', addDays(today, -31), today).at(-1) ?? today : `${today.slice(0, 7)}-01`;
  const next = main ? occurrences(main.anchor, 'monthly', addDays(today, 1), addDays(today, 32))[0] : addMonths(`${today.slice(0, 7)}-01`, 1);
  const start = main && main.anchor > from ? main.anchor : from;
  const once = realizedIncomeRows(personalIncomeRows(rows.income), kuwaitClock(now)).filter(row => isCurrency(row, currency) && row.is_recurring !== true).flatMap(row => { const date = financialRowDate(row, 'income'), amount = firstNumber(row, ['amount']); return date && amount && dayOf(date) >= from && dayOf(date) <= today ? [amount] : []; });
  const income = repeating.flatMap(item => paydays(item, start, today)).reduce((sum, item) => sum + item.amount, 0) + once.reduce((sum, value) => sum + value, 0);
  const paid = spending(rows, currency, from, today, now), spent = paid.reduce((sum, item) => sum + item.amount, 0);
  const ahead = coming(rows, currency, today, addDays(next, -1)), due = ahead.reduce((sum, item) => sum + item.amount, 0);
  const left = income - spent, daysLeft = Math.max(1, daysBetween(today, next));
  return { from, today, next, payday: Boolean(main), daysLeft, income, spent, due, left, daily: Math.max(0, (left - due) / daysLeft), coming: ahead, expensesSeen: paid.length > 0 };
}

export type Step = { day: Day; name: string; amount: number; balance: number; kind: Coming['kind'] | 'income' };
/** The money left after each known date over the next `days` days. */
export function balanceAhead(rows: MoneyRows, currency: string, days = 30, now = new Date()): { start: number; steps: Step[]; lowest: { balance: number; day: Day } } {
  const plan = moneyPlan(rows, currency, now), end = addDays(plan.today, days);
  const income = repeatingIncome(rows.income, currency).flatMap(item => paydays(item, addDays(plan.today, 1), end)).map(item => ({ ...item, kind: 'income' as const }));
  let balance = plan.left, lowest = { balance, day: plan.today };
  const steps = [...income, ...coming(rows, currency, plan.today, end).map(item => ({ ...item, amount: -item.amount }))].sort((left, right) => left.day.localeCompare(right.day) || right.amount - left.amount).map((item): Step => {
    balance += item.amount;
    if (balance < lowest.balance) lowest = { balance, day: item.day };
    return { day: item.day, name: item.name, amount: item.amount, balance, kind: item.kind };
  });
  return { start: plan.left, steps, lowest };
}

export const byCategory = (items: Spent[]) => { const totals = new Map<Spending, number>(); for (const item of items) totals.set(item.category, (totals.get(item.category) ?? 0) + item.amount); return totals; };

export type MonthReview = { months: Array<{ month: string; total: number }>; month: string; upTo: Day; total: number; before: number; previousMonth: string; categories: Array<{ category: Spending; now: number; before: number }> };
/** One month against the same days of the month before it. */
export function monthReview(rows: MoneyRows, currency: string, month: string, now = new Date()): MonthReview {
  const today = kuwaitDay(now), first = `${month}-01`, lastDay = addDays(addMonths(first, 1), -1), upTo = lastDay > today ? today : lastDay, previousMonth = addMonths(first, -1).slice(0, 7);
  const all = spending(rows, currency, addMonths(first, -5), upTo, now), whole = upTo === lastDay;
  const within = (item: Spent, name: string, day: number) => item.day.startsWith(name) && Number(item.day.slice(8)) <= day;
  const current = byCategory(all.filter(item => within(item, month, 31))), previous = byCategory(all.filter(item => within(item, previousMonth, whole ? 31 : Number(upTo.slice(8)))));
  const sum = (map: Map<Spending, number>) => [...map.values()].reduce((total, value) => total + value, 0);
  return {
    month, previousMonth, upTo, total: sum(current), before: sum(previous),
    months: Array.from({ length: 6 }, (_, index) => addMonths(first, index - 5).slice(0, 7)).map(name => ({ month: name, total: all.filter(item => item.day.startsWith(name)).reduce((total, item) => total + item.amount, 0) })),
    categories: SPENDING.map(category => ({ category, now: current.get(category) ?? 0, before: previous.get(category) ?? 0 })).filter(item => item.now > 0 || item.before > 0).sort((left, right) => Math.abs(right.now - right.before) - Math.abs(left.now - left.before)),
  };
}

const WORDS: Array<[Spending, RegExp]> = [
  ['food', /قهو|كوفي|مطعم|غدا|عشا|ريوق|فطور|برغر|بيتزا|شاي|coffee|cafe|lunch|dinner|breakfast|restaurant|burger|pizza|café|déjeuner|dîner/i],
  ['groceries', /جمعي|بقال|سوبر|خضار|خضرة|لولو|كارفور|grocer|supermarket|market|épicerie|courses/i],
  ['transport', /بنزين|وقود|تاكسي|كراج|تبديل دهن|تصليح السيار|غسيل السيار|باص|مواقف|petrol|gas|fuel|taxi|uber|careem|parking|essence/i],
  ['utilities', /كهرب|كهربا|تلفون|انترنت|إنترنت|فاتور|زين|اوريدو|electric|water bill|internet|phone|bill|facture/i],
  ['housing', /ايجار|إيجار|أجار|اجار|اثاث|أثاث|rent|furniture|loyer/i],
  ['health', /دكتور|دوا|صيدل|مستشف|اسنان|أسنان|نادي|جيم|doctor|pharmacy|medicine|dentist|gym|médecin/i],
  ['education', /كتاب|كتب|مدرس|جامع|دورة|كورس|book|school|course|école/i],
  ['entertainment', /سينما|لعب|طلعة|حفل|cinema|game|movie|cinéma/i],
  ['shopping', /ملابس|شنطة|جوتي|هدي|عطر|امازون|أمازون|clothes|shoes|gift|amazon|vêtement|cadeau/i],
];
/** Reads words such as "coffee 2.750". Arabic digits must already be written 0 to 9. */
export function readExpense(text: string): { name: string; amount: number | null; category: Spending } {
  const clean = text.replace(/[,،](?=\d{3}\b)/g, '').trim(), found = clean.match(/\d+(?:[.٫]\d+)?/);
  const amount = found ? Number(found[0].replace('٫', '.')) : null;
  // A number said in fils, such as "250 fils".
  const fils = found !== null && /^\s*(?:فلس|فلوس|fils)/i.test(clean.slice(found.index! + found[0].length));
  const name = clean.replace(found?.[0] ?? '', ' ').replace(/(?:^|\s)(?:ب|بـ|دينار(?:ين)?|دنانير|د\.ك\.?|فلس|kwd|kd|fils|dinars?)(?=\s|$)/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return { name, amount: amount !== null && Number.isFinite(amount) && amount > 0 ? fils ? amount / 1000 : amount : null, category: WORDS.find(([, words]) => words.test(name))?.[0] ?? 'other' };
}

/** A limit from the average of the three months before this one, rounded up to a tidy figure. */
export function suggestedLimits(rows: MoneyRows, currency: string, now = new Date()): Partial<Record<Spending, number>> {
  const first = `${kuwaitDay(now).slice(0, 7)}-01`, past = spending(rows, currency, addMonths(first, -3), addDays(first, -1), now), months = new Set(past.map(item => item.day.slice(0, 7))).size;
  return months ? Object.fromEntries([...byCategory(past)].map(([category, total]) => [category, Math.ceil(total / months / 5) * 5])) : {};
}
export function readLimits(value: unknown): Partial<Record<Spending, number>> {
  const limits = record(record(value).budgets);
  return Object.fromEntries(SPENDING.flatMap(category => { const limit = Number(limits[category]); return Number.isFinite(limit) && limit > 0 ? [[category, limit]] : []; }));
}

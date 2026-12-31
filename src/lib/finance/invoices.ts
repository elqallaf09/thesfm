import { addDays, addMonths, daysBetween, type Day } from './moneyPlan';

/** Invoice lines live in the invoice's notes as readable text, so the website shows them too. */
export type InvoiceLine = { name: string; quantity: number; price: number };
/** `quote` marks a price offer that is not an invoice yet. `paidOn` is the day the invoice was marked paid. */
export type InvoiceBody = { lines: InvoiceLine[]; discount: number; notes: string; quote?: { until: Day; sent: boolean } | null; paidOn?: Day | null };
const LINE = /^• (.+) × (\d+(?:\.\d+)?) × (\d+(?:\.\d+)?)$/, DISCOUNT = /^• − (\d+(?:\.\d+)?)%$/, QUOTE = /^• عرض سعر · (\d{4}-\d{2}-\d{2})( · انرسل)?$/, PAID = /^• ✓ (\d{4}-\d{2}-\d{2})$/;

export function readInvoice(notes: unknown): InvoiceBody {
  const body: InvoiceBody = { lines: [], discount: 0, notes: '' }, rest: string[] = [];
  for (const text of String(notes ?? '').split('\n')) {
    const line = text.match(LINE), discount = text.match(DISCOUNT), quote = text.match(QUOTE), paid = text.match(PAID);
    if (line) body.lines.push({ name: line[1], quantity: Number(line[2]), price: Number(line[3]) });
    else if (discount) body.discount = Number(discount[1]);
    else if (quote) body.quote = { until: quote[1], sent: Boolean(quote[2]) };
    else if (paid) body.paidOn = paid[1];
    else rest.push(text);
  }
  return { ...body, notes: rest.join('\n').trim() };
}
export const writeInvoice = ({ lines, discount, notes, quote, paidOn }: InvoiceBody) => [...(quote ? [`• عرض سعر · ${quote.until}${quote.sent ? ' · انرسل' : ''}`] : []), ...(paidOn ? [`• ✓ ${paidOn}`] : []), ...lines.map(line => `• ${line.name.replace(/[×\n]/g, ' ').trim()} × ${line.quantity} × ${line.price}`), ...(discount > 0 ? [`• − ${discount}%`] : []), ...(notes ? [notes] : [])].join('\n');
export function invoiceTotal({ lines, discount }: Pick<InvoiceBody, 'lines' | 'discount'>, decimals: number) {
  const round = (value: number) => Math.round((value + Number.EPSILON) * 10 ** decimals) / 10 ** decimals;
  const subtotal = round(lines.reduce((sum, line) => sum + line.quantity * line.price, 0)), off = round(subtotal * discount / 100);
  return { subtotal, off, total: round(subtotal - off) };
}
/** One more than the highest number in use. Text around the number, such as INV-, is left out. */
export const nextInvoiceNumber = (used: unknown[]) => String(Math.max(1000, ...used.filter(value => !/^Q-/.test(String(value ?? ''))).map(value => Number(String(value ?? '').match(/\d+(?!.*\d)/)?.[0] ?? 0)).filter(value => value < 1e9)) + 1);

export type InvoiceRow = { id: string; amount: number | string | null; currency: string | null; status: string | null; invoice_date: string | null; due_date: string | null; title: string | null; invoice_number: string | null; notes: string | null; customer_id: string | null };
const statusOf = (row: Pick<InvoiceRow, 'status'>) => String(row.status ?? '').trim().toLowerCase();
export const isOpenInvoice = (row: Pick<InvoiceRow, 'status'>) => ['sent', 'overdue'].includes(statusOf(row));
/** Days past the due date, or null while the invoice is not late. */
export function daysLate(row: Pick<InvoiceRow, 'status' | 'due_date'>, today: Day): number | null {
  if (!isOpenInvoice(row)) return null;
  const late = row.due_date ? daysBetween(row.due_date.slice(0, 10), today) : 0;
  return late > 0 ? late : statusOf(row) === 'overdue' ? 0 : null;
}

/** The number with its country code, or null. A Kuwaiti number is often saved without the code. */
export function phoneDigits(phone: unknown): string | null {
  let digits = String(phone ?? '').replace(/\D/g, '').replace(/^00/, '');
  if (/^[24569]\d{7}$/.test(digits)) digits = `965${digits}`;
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}
export function whatsappUrl(phone: unknown, text: string): string | null {
  const digits = phoneDigits(phone);
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}

export type CashMove = { id: string; day: Day; name: string; amount: number };
/** The balance after each move, in date order. Money out comes first on a shared day, so a shortfall is never hidden. */
export function cashSteps(start: number, moves: CashMove[]) {
  let balance = start, lowest: { balance: number; move: CashMove | null } = { balance, move: null };
  const steps = moves.toSorted((left, right) => left.day.localeCompare(right.day) || left.amount - right.amount).map(move => {
    balance += move.amount;
    if (balance < lowest.balance) lowest = { balance, move };
    return { ...move, balance };
  });
  return { steps, lowest };
}

/** How many days after the due date this customer usually pays. Null until one payment has been marked in the app. */
export function usualDelay(rows: InvoiceRow[]): number | null {
  const delays = rows.flatMap(row => { const { paidOn } = readInvoice(row.notes); return statusOf(row) === 'paid' && paidOn && row.due_date ? [daysBetween(row.due_date.slice(0, 10), paidOn)] : []; }).slice(0, 12);
  return delays.length ? Math.round(delays.reduce((sum, value) => sum + value, 0) / delays.length) : null;
}

export type ProfitMonth = { month: string; sales: number; expenses: number };
type Dated = { amount: number | string | null; day: string | null };
/** Sales and expenses of the last `count` months. A monthly expense counts again in each month after it began. */
export function profitMonths(sales: Dated[], expenses: Array<Dated & { monthly: boolean }>, month: string, count = 6): ProfitMonth[] {
  const total = (rows: Dated[]) => rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  return Array.from({ length: count }, (_, index) => addMonths(`${month}-01`, index - count + 1).slice(0, 7)).map(name => ({
    month: name, sales: total(sales.filter(row => row.day?.startsWith(name))),
    expenses: total(expenses.filter(row => row.day && (row.day.startsWith(name) || row.monthly && row.day.slice(0, 7) < name))),
  }));
}
export const lastDays = (today: Day, count = 7) => Array.from({ length: count }, (_, index) => addDays(today, index - count + 1));

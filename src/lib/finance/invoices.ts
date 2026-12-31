import { addDays, addMonths, daysBetween, type Day } from './moneyPlan';

/** Invoice lines live in the invoice's notes as readable text, so the website shows them too. */
export type InvoiceLine = { name: string; quantity: number; price: number };
export type InvoiceBody = { lines: InvoiceLine[]; discount: number; notes: string };
const LINE = /^• (.+) × (\d+(?:\.\d+)?) × (\d+(?:\.\d+)?)$/, DISCOUNT = /^• − (\d+(?:\.\d+)?)%$/;

export function readInvoice(notes: unknown): InvoiceBody {
  const body: InvoiceBody = { lines: [], discount: 0, notes: '' }, rest: string[] = [];
  for (const text of String(notes ?? '').split('\n')) {
    const line = text.match(LINE), discount = text.match(DISCOUNT);
    if (line) body.lines.push({ name: line[1], quantity: Number(line[2]), price: Number(line[3]) });
    else if (discount) body.discount = Number(discount[1]);
    else rest.push(text);
  }
  return { ...body, notes: rest.join('\n').trim() };
}
export const writeInvoice = ({ lines, discount, notes }: InvoiceBody) => [...lines.map(line => `• ${line.name.replace(/[×\n]/g, ' ').trim()} × ${line.quantity} × ${line.price}`), ...(discount > 0 ? [`• − ${discount}%`] : []), ...(notes ? [notes] : [])].join('\n');
export function invoiceTotal({ lines, discount }: Pick<InvoiceBody, 'lines' | 'discount'>, decimals: number) {
  const round = (value: number) => Math.round((value + Number.EPSILON) * 10 ** decimals) / 10 ** decimals;
  const subtotal = round(lines.reduce((sum, line) => sum + line.quantity * line.price, 0)), off = round(subtotal * discount / 100);
  return { subtotal, off, total: round(subtotal - off) };
}
/** One more than the highest number in use. Text around the number, such as INV-, is left out. */
export const nextInvoiceNumber = (used: unknown[]) => String(Math.max(1000, ...used.map(value => Number(String(value ?? '').match(/\d+(?!.*\d)/)?.[0] ?? 0)).filter(value => value < 1e9)) + 1);

export type InvoiceRow = { id: string; amount: number | string | null; currency: string | null; status: string | null; invoice_date: string | null; due_date: string | null; title: string | null; invoice_number: string | null; notes: string | null; customer_id: string | null };
const statusOf = (row: Pick<InvoiceRow, 'status'>) => String(row.status ?? '').trim().toLowerCase();
export const isOpenInvoice = (row: Pick<InvoiceRow, 'status'>) => ['sent', 'overdue'].includes(statusOf(row));
/** Days past the due date, or null while the invoice is not late. */
export function daysLate(row: Pick<InvoiceRow, 'status' | 'due_date'>, today: Day): number | null {
  if (!isOpenInvoice(row)) return null;
  const late = row.due_date ? daysBetween(row.due_date.slice(0, 10), today) : 0;
  return late > 0 ? late : statusOf(row) === 'overdue' ? 0 : null;
}

/** WhatsApp needs the country code. A Kuwaiti number is often saved without it. */
export function whatsappUrl(phone: unknown, text: string): string | null {
  let digits = String(phone ?? '').replace(/\D/g, '').replace(/^00/, '');
  if (/^[24569]\d{7}$/.test(digits)) digits = `965${digits}`;
  return /^[1-9]\d{9,14}$/.test(digits) ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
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

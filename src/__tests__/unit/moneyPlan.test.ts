import { describe, expect, it } from 'vitest';
import { addMonths, balanceAhead, coming, moneyPlan, monthReview, readExpense, readLimits, spending, suggestedLimits, type MoneyRows } from '@/lib/finance/moneyPlan';
import { daysLate, invoiceTotal, nextInvoiceNumber, profitMonths, readInvoice, whatsappUrl, writeInvoice } from '@/lib/finance/invoices';

const NOW = new Date('2027-01-12T09:00:00Z');
const expense = (name: string, amount: number, date: string, category = 'food', more: object = {}) => ({ id: name + date, name, amount, date, category, currency: 'KWD', ...more });
const rows = (more: Partial<MoneyRows> = {}): MoneyRows => ({
  income: [{ id: 's', label: 'راتب', amount: 1650, category: 'salary', currency: 'KWD', is_recurring: true, frequency: 'monthly', start_date: '2026-05-23' }],
  expenses: [expense('ملابس', 100, '2026-12-28', 'shopping'), expense('قهوة', 10, '2027-01-05'), expense('قديم', 50, '2026-12-20')],
  debts: [{ id: 'car', name: 'قسط السيارة', monthly_payment: 145, remaining_amount: 2000, payment_day: 20, currency: 'KWD', status: 'active', first_payment_date: '2026-01-20' }], ...more,
});

describe('money until payday', () => {
  it('counts from the last payday to the next one and keeps what is due aside', () => {
    const plan = moneyPlan(rows(), 'KWD', NOW);
    expect(plan).toMatchObject({ from: '2026-12-23', next: '2027-01-23', payday: true, daysLeft: 11, income: 1650, spent: 110, left: 1540, due: 145 });
    expect(plan.daily).toBeCloseTo((1540 - 145) / 11);
  });
  it('uses the calendar month when no pay repeats, and never shows a negative allowance', () => {
    const plan = moneyPlan(rows({ income: [{ amount: 120, currency: 'KWD', received_date: '2027-01-02', status: 'received' }] }), 'KWD', NOW);
    expect(plan).toMatchObject({ from: '2027-01-01', next: '2027-02-01', payday: false, income: 120, spent: 10, daily: 0 });
  });
  it('leaves out pay that ended, other currencies and a paid debt', () => {
    const base = rows(), ended = [{ ...base.income[0], recurrence_end_date: '2026-07-22' }];
    expect(moneyPlan(rows({ income: ended }), 'KWD', NOW)).toMatchObject({ payday: false, income: 0 });
    expect(moneyPlan(rows({ expenses: [expense('hotel', 90, '2027-01-04', 'travel', { currency: 'USD' })] }), 'KWD', NOW).spent).toBe(0);
    expect(coming(rows({ debts: [{ ...base.debts[0], status: 'paid' }] }), 'KWD', '2027-01-12', '2027-02-12')).toEqual([]);
  });
  it('does not ask again for an instalment recorded this month, nor for more than is owed', () => {
    const paid = rows({ expenses: [expense('قسط', 145, '2027-01-10', 'debt', { debt_id: 'car' })] });
    expect(coming(paid, 'KWD', '2027-01-12', '2027-01-31')).toEqual([]);
    const small = rows({ debts: [{ ...rows().debts[0], remaining_amount: 200 }] });
    expect(coming(small, 'KWD', '2027-01-12', '2027-04-30').map(item => item.amount)).toEqual([145, 55]);
  });
  it('counts a subscription on each renewal: once as spent, then as due', () => {
    const netflix = rows({ debts: [], expenses: [expense('Netflix', 4, '2026-10-15', 'subscriptions', { enhanced: { billing_frequency: 'monthly', subscription_status: 'active', next_renewal_date: '2026-11-15' } })] });
    expect(spending(netflix, 'KWD', '2026-10-01', '2027-01-12', NOW).map(item => item.day)).toEqual(['2026-12-15', '2026-11-15', '2026-10-15']);
    expect(coming(netflix, 'KWD', '2027-01-12', '2027-01-31').map(item => item.day)).toEqual(['2027-01-15']);
    netflix.expenses[0].enhanced = { subscription_status: 'cancelled' };
    expect(coming(netflix, 'KWD', '2027-01-12', '2027-01-31')).toEqual([]);
  });
  it('finds the lowest balance on the way', () => {
    const { start, steps, lowest } = balanceAhead(rows(), 'KWD', 30, NOW);
    expect(start).toBe(1540);
    expect(steps.map(step => [step.day, step.balance])).toEqual([['2027-01-20', 1395], ['2027-01-23', 3045]]);
    expect(lowest).toEqual({ balance: 1395, day: '2027-01-20' });
  });
  it('keeps the last day of a short month', () => { expect([addMonths('2027-01-31', 1), addMonths('2027-01-31', 2), addMonths('2027-01-15', -1)]).toEqual(['2027-02-28', '2027-03-31', '2026-12-15']); });
});

describe('monthly review and limits', () => {
  it('compares the same days of the month before', () => {
    const review = monthReview(rows({ expenses: [expense('a', 30, '2027-01-03'), expense('b', 20, '2026-12-10'), expense('c', 500, '2026-12-30')] }), 'KWD', '2027-01', NOW);
    expect(review).toMatchObject({ total: 30, before: 20, upTo: '2027-01-12', previousMonth: '2026-12' });
    expect(review.months.at(-2)).toEqual({ month: '2026-12', total: 520 });
  });
  it('suggests a rounded average and reads only sensible limits', () => {
    expect(suggestedLimits(rows({ expenses: [expense('a', 31, '2026-12-03'), expense('b', 40, '2026-11-03')] }), 'KWD', NOW)).toEqual({ food: 40 });
    expect(readLimits({ budgets: { food: 110, shopping: -3, other: 'x', __proto__: 4 } })).toEqual({ food: 110 });
    expect(readLimits(null)).toEqual({});
  });
});

describe('typed or spoken expense', () => {
  it.each([
    ['قهوة 2.750', 'قهوة', 2.75, 'food'], ['جمعية ب 31.4 دينار', 'جمعية', 31.4, 'groceries'], ['بنزين 6', 'بنزين', 6, 'transport'], ['شاي 250 فلس', 'شاي', 0.25, 'food'],
    ['coffee 2.75 KWD', 'coffee', 2.75, 'food'], ['أثاث 1,250', 'أثاث', 1250, 'housing'], ['شي غريب 5', 'شي غريب', 5, 'other'], ['قهوة', 'قهوة', null, 'food'], ['', '', null, 'other'],
  ])('reads %s', (text, name, amount, category) => { expect(readExpense(text)).toEqual({ name, amount, category }); });
});

describe('invoices', () => {
  it('keeps lines in readable notes and reads them back', () => {
    const body = { lines: [{ name: 'تصميم × هوية', quantity: 1, price: 180 }, { name: 'بطاقات', quantity: 500, price: 0.09 }], discount: 5, notes: 'شكراً' }, notes = writeInvoice(body);
    expect(notes).toBe('• تصميم   هوية × 1 × 180\n• بطاقات × 500 × 0.09\n• − 5%\nشكراً');
    expect(readInvoice(notes)).toEqual({ ...body, lines: [{ ...body.lines[0], name: 'تصميم   هوية' }, body.lines[1]] });
    expect(invoiceTotal(body, 3)).toEqual({ subtotal: 225, off: 11.25, total: 213.75 });
    expect(readInvoice('ملاحظة عادية')).toEqual({ lines: [], discount: 0, notes: 'ملاحظة عادية' });
  });
  it('numbers after the highest one in use', () => { expect([nextInvoiceNumber([]), nextInvoiceNumber(['INV-1042', '7', null]), nextInvoiceNumber(['2026-1100'])]).toEqual(['1001', '1043', '1101']); });
  it('counts lateness only for an unpaid invoice', () => {
    expect([daysLate({ status: 'sent', due_date: '2026-12-31' }, '2027-01-12'), daysLate({ status: 'sent', due_date: '2027-01-12' }, '2027-01-12'), daysLate({ status: 'overdue', due_date: null }, '2027-01-12'), daysLate({ status: 'paid', due_date: '2026-01-01' }, '2027-01-12'), daysLate({ status: 'draft', due_date: '2026-01-01' }, '2027-01-12')]).toEqual([12, null, 0, null, null]);
  });
  it('writes to a full number and refuses a doubtful one', () => {
    expect(whatsappUrl('9999 1234', 'هلا')).toBe(`https://wa.me/96599991234?text=${encodeURIComponent('هلا')}`);
    expect(whatsappUrl('+966 50 123 4567', 'a')).toBe('https://wa.me/966501234567?text=a');
    expect([whatsappUrl('12345', 'a'), whatsappUrl(null, 'a')]).toEqual([null, null]);
  });
  it('repeats a fixed monthly expense in later months only', () => {
    const months = profitMonths([{ amount: 100, day: '2027-01-05' }], [{ amount: 40, day: '2026-12-01', monthly: true }, { amount: 5, day: '2026-12-02', monthly: false }], '2027-01', 3);
    expect(months).toEqual([{ month: '2026-11', sales: 0, expenses: 0 }, { month: '2026-12', sales: 0, expenses: 45 }, { month: '2027-01', sales: 100, expenses: 40 }]);
  });
});

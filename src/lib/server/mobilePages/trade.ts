import { businessPermissions, type BusinessRole } from '@/lib/businessOperations';
import { getCurrency } from '@/lib/currencies';
import { rowCurrency } from '@/lib/dashboard/executiveOverview';
import { daysLate, invoiceTotal, isOpenInvoice, lastDays, nextInvoiceNumber, profitMonths, readInvoice, whatsappUrl, writeInvoice, type InvoiceLine, type InvoiceRow } from '@/lib/finance/invoices';
import { addDays, addMonths, kuwaitDay } from '@/lib/finance/moneyPlan';
import { formatDate } from '@/lib/locale';
import type { MobileScreen, PageBlock, PageField, PageRow } from '@/lib/mobile/pageContract';
import { day, invalid, money, notSaved, numberFrom, PageProblem, plain, say, unavailable, UUID, type PageContext, type PageLang } from './context';

export type Sale = { amount: number | string | null; currency: string | null; status: string | null; sale_date: string | null; created_at: string | null; customer_name: string | null };
type Expense = { name: string | null; category: string | null; amount: number | string | null; currency: string | null; expense_date: string | null; created_at: string | null; recurring_monthly: boolean | null };
export type Customer = { id: string; name: string; phone: string | null; company: string | null };
export type Business = { invoices: InvoiceRow[]; sales: Sale[]; expenses: Expense[]; customers: Customer[]; currency: string; skipped: number };
export const INVOICE = 'id,customer_id,invoice_number,title,amount,currency,status,invoice_date,due_date,notes,created_at';

/** The website's business roles. A failed role check stops the page. */
export async function businessOwner(context: PageContext, write = false) {
  const owner = await context.owner(), { data, error } = await owner.client.from('business_user_roles').select('role').eq('user_id', owner.userId).maybeSingle();
  if (error) throw unavailable(context.lang);
  const role = (data?.role ?? 'manager') as BusinessRole, allowed = ['manager', 'accountant', 'employee'].includes(role) && businessPermissions(role)[write ? 'canWriteBusinessModules' : 'canViewBusinessModules'];
  if (!allowed) throw new PageProblem('FORBIDDEN', 403, say(context.lang, 'صلاحيتك ما تسمح بهذا القسم.', 'Your role does not allow this section.', 'Votre rôle ne permet pas cette rubrique.'));
  return owner;
}

export async function loadBusiness(context: PageContext, write = false): Promise<Business> {
  const { client, userId } = await businessOwner(context, write), read = (table: string, columns: string) => client.from(table).select(columns).eq('user_id', userId).order('created_at', { ascending: false }).limit(1000);
  const [invoices, sales, expenses, customers, profile] = await Promise.all([read('business_invoices', INVOICE), read('business_sales', 'amount,currency,status,sale_date,created_at,customer_name'), read('business_operating_expenses', 'name,category,amount,currency,expense_date,created_at,recurring_monthly'), read('business_customers', 'id,name,phone,company'), client.from('profiles').select('default_currency,preferred_currency,currency').eq('id', userId).maybeSingle()]);
  if (invoices.error || sales.error || expenses.error || customers.error || profile.error) throw unavailable(context.lang);
  const currency = rowCurrency((profile.data ?? {}) as Record<string, unknown>, ['default_currency', 'preferred_currency', 'currency']) ?? 'KWD';
  let skipped = 0;
  // Money in another currency is counted apart, never added in.
  const same = <T extends { currency: string | null }>(rows: unknown) => (rows as T[]).filter(row => { const mine = (row.currency || currency).toUpperCase() === currency; if (!mine) skipped += 1; return mine; });
  return { invoices: same<InvoiceRow>(invoices.data ?? []), sales: same<Sale>(sales.data ?? []), expenses: same<Expense>(expenses.data ?? []), customers: (customers.data ?? []) as unknown as Customer[], currency, skipped };
}

const completed = (sale: Sale) => String(sale.status ?? '').trim().toLowerCase() === 'completed';
const saleDay = (sale: Sale) => (sale.sale_date ?? sale.created_at)?.slice(0, 10) ?? null;
const months = (business: Business, month: string) => profitMonths(business.sales.filter(completed).map(sale => ({ amount: sale.amount, day: saleDay(sale) })), business.expenses.map(item => ({ amount: item.amount, day: (item.expense_date ?? item.created_at)?.slice(0, 10) ?? null, monthly: item.recurring_monthly === true })), month);
const monthName = (month: string, lang: PageLang, style: 'long' | 'short' = 'long') => formatDate(`${month}-01`, lang, { month: style });
export const amountOf = (row: { amount: number | string | null }) => Number(row.amount) || 0;
export const sumOf = (rows: Array<{ amount: number | string | null }>) => rows.reduce((sum, row) => sum + amountOf(row), 0);
export const skippedNote = (business: Business, lang: PageLang): PageBlock[] => business.skipped ? [{ kind: 'text', muted: true, body: say(lang, `${business.skipped} سجل بعملة ثانية ما انحسب هني.`, `${business.skipped} records in another currency are not counted here.`, `${business.skipped} enregistrements dans une autre devise ne sont pas comptés.`) }] : [];
const lateWords = (days: number, lang: PageLang) => days === 0 ? say(lang, 'متأخرة', 'Late', 'En retard') : say(lang, `متأخرة ${days} يوم`, `${days} days late`, `${days} jours de retard`);
const invoiceName = (invoice: InvoiceRow, customers: Customer[]) => customers.find(item => item.id === invoice.customer_id)?.name || invoice.title || invoice.invoice_number || '—';

function reminder(invoice: InvoiceRow, business: Business, lang: PageLang) {
  const customer = business.customers.find(item => item.id === invoice.customer_id), amount = money(amountOf(invoice), business.currency, lang), number = invoice.invoice_number ?? '';
  return whatsappUrl(customer?.phone, say(lang, `السلام عليكم، نذكركم بفاتورة رقم ${number} بمبلغ ${amount}. إذا تم الدفع تجاهلوا الرسالة، وشكراً لكم.`, `Hello, a reminder about invoice ${number} for ${amount}. If it is already paid, please ignore this message. Thank you.`, `Bonjour, un rappel pour la facture ${number} de ${amount}. Si elle est déjà réglée, ignorez ce message. Merci.`));
}
export function invoiceRow(invoice: InvoiceRow, business: Business, today: string, lang: PageLang): PageRow {
  const late = daysLate(invoice, today), url = late === null ? null : reminder(invoice, business, lang), amount = money(amountOf(invoice), business.currency, lang);
  return { id: invoice.id, title: invoiceName(invoice, business.customers), icon: 'invoice', link: { page: 'invoice', params: { id: invoice.id } },
    detail: [url ? amount : null, late !== null ? lateWords(late, lang) : invoice.due_date ? say(lang, `موعدها ${day(invoice.due_date, lang)}`, `Due ${day(invoice.due_date, lang)}`, `Échéance ${day(invoice.due_date, lang)}`) : null].filter(Boolean).join(say(lang, '، ', ', ', ', ')) || undefined,
    ...(url ? { button: { label: say(lang, 'ذكّره', 'Remind', 'Relancer'), url } } : { value: amount, ...(late !== null ? { tone: 'fall' as const } : {}) }) };
}

export async function businessTodayPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, business = await loadBusiness(context), { currency } = business, today = kuwaitDay(), month = today.slice(0, 7), cash = (value: number) => money(value, currency, lang);
  const { client, userId } = await context.owner(), soon = addDays(today, 3);
  const [payments, tasks] = await Promise.all([
    client.from('payments').select('id,client_id,amount_due,currency,due_date,status').eq('user_id', userId).in('status', ['pending', 'overdue', 'late']).lte('due_date', soon).order('due_date', { ascending: true }).limit(5),
    client.from('project_tasks').select('id,title,due_date,status').eq('user_id', userId).lte('due_date', today).order('due_date', { ascending: true }).limit(20),
  ]);
  const clientIds = [...new Set((payments.data ?? []).map(row => String(row.client_id)))], names = clientIds.length ? await client.from('clients').select('id,full_name').eq('user_id', userId).in('id', clientIds) : { data: [] };
  const [previous, current] = months(business, month).slice(-2), profit = current.sales - current.expenses, gap = profit - (previous.sales - previous.expenses);
  const open = business.invoices.filter(isOpenInvoice), late = open.filter(row => daysLate(row, today) !== null).sort((left, right) => (daysLate(right, today) ?? 0) - (daysLate(left, today) ?? 0));
  const todo: PageRow[] = [
    ...late.slice(0, 3).map(row => invoiceRow(row, business, today, lang)),
    ...(payments.data ?? []).slice(0, 3).map((row): PageRow => ({ id: String(row.id), icon: 'subscriptions', title: (names.data ?? []).find(item => item.id === row.client_id)?.full_name ?? say(lang, 'اشتراك عميل', 'Client subscription', 'Abonnement client'), detail: `${say(lang, 'دفعة اشتراك', 'Subscription payment', 'Paiement d’abonnement')} · ${day(row.due_date, lang)}`, value: money(Number(row.amount_due) || 0, String(row.currency ?? currency), lang), tone: String(row.due_date) < today ? 'fall' : undefined, link: { page: 'client', params: { id: String(row.client_id) } } })),
    ...(tasks.data ?? []).filter(row => !['done', 'completed', 'cancelled', 'canceled'].includes(String(row.status ?? '').toLowerCase())).slice(0, 3).map((row): PageRow => ({ id: String(row.id), icon: 'task', title: String(row.title), detail: String(row.due_date) < today ? say(lang, `كان موعدها ${day(row.due_date, lang)}`, `Was due ${day(row.due_date, lang)}`, `Prévue le ${day(row.due_date, lang)}`) : say(lang, 'موعدها اليوم', 'Due today', 'Pour aujourd’hui'), link: { page: 'resource', params: { id: 'tasks' } } })),
  ];
  const week = lastDays(today).map(date => ({ date, total: sumOf(business.sales.filter(sale => completed(sale) && saleDay(sale) === date)) })), most = Math.max(...week.map(item => item.total));
  const byCustomer = new Map<string, { total: number; count: number }>();
  for (const sale of business.sales) if (completed(sale) && saleDay(sale)?.startsWith(today.slice(0, 4)) && sale.customer_name?.trim()) { const known = byCustomer.get(sale.customer_name.trim()) ?? { total: 0, count: 0 }; byCustomer.set(sale.customer_name.trim(), { total: known.total + amountOf(sale), count: known.count + 1 }); }
  const best = [...byCustomer].sort((left, right) => right[1].total - left[1].total).slice(0, 3), before = monthName(previous.month, lang), started = previous.sales > 0 || previous.expenses > 0;
  const blocks: PageBlock[] = [
    { kind: 'hero', label: profit < 0 ? say(lang, `خسارة ${monthName(month, lang)}`, `Loss in ${monthName(month, lang)}`, `Perte de ${monthName(month, lang)}`) : say(lang, `ربح ${monthName(month, lang)}`, `Profit in ${monthName(month, lang)}`, `Bénéfice de ${monthName(month, lang)}`), value: cash(Math.abs(profit)),
      ...(started ? { detail: gap === 0 ? say(lang, `نفس ${before}`, `Same as ${before}`, `Comme en ${before}`) : gap > 0 ? say(lang, `أحسن من ${before} بـ ${cash(gap)}`, `${cash(gap)} better than ${before}`, `${cash(gap)} de mieux qu’en ${before}`) : say(lang, `أقل من ${before} بـ ${cash(-gap)}`, `${cash(-gap)} below ${before}`, `${cash(-gap)} de moins qu’en ${before}`) } : {}),
      stats: [{ label: say(lang, 'مبيعات', 'Sales', 'Ventes'), value: cash(current.sales) }, { label: say(lang, 'مصروفات', 'Expenses', 'Charges'), value: cash(current.expenses) }, { label: say(lang, 'لك عندهم', 'Owed to you', 'On vous doit'), value: cash(sumOf(open)) }] },
    { kind: 'tiles', items: [
      { label: say(lang, 'فاتورة', 'Invoice', 'Facture'), icon: 'invoice', link: { page: 'invoice-new' } }, { label: say(lang, 'بيع', 'Sale', 'Vente'), icon: 'sale', link: { page: 'resource', params: { id: 'sales', add: '1' } } },
      { label: say(lang, 'مصروف', 'Expense', 'Charge'), icon: 'debt', link: { page: 'resource', params: { id: 'operating-expenses', add: '1' } } }, { label: say(lang, 'عميل', 'Customer', 'Client'), icon: 'people', link: { page: 'resource', params: { id: 'customers', add: '1' } } },
    ] },
    { kind: 'rows', title: say(lang, 'سوّها اليوم', 'Do today', 'À faire aujourd’hui'), empty: say(lang, 'ما عليك شي اليوم.', 'Nothing is waiting today.', 'Rien à faire aujourd’hui.'), items: todo },
  ];
  if (most > 0) blocks.push({ kind: 'columns', title: say(lang, 'مبيعات آخر 7 أيام', 'Sales in the last 7 days', 'Ventes des 7 derniers jours'), items: week.map((item, index) => ({ label: index === 6 ? say(lang, 'اليوم', 'Today', 'Auj.') : formatDate(item.date, lang, { weekday: 'short' }), value: plain(item.total, lang, 0), shares: [item.total / most] })) });
  if (best.length) blocks.push({ kind: 'rows', title: say(lang, 'أفضل عملائك هالسنة', 'Best customers this year', 'Meilleurs clients de l’année'), items: best.map(([name, item]) => ({ id: name, title: name, icon: 'people' as const, detail: say(lang, `${item.count} عمليات بيع`, `${item.count} sales`, `${item.count} ventes`), value: cash(item.total) })) });
  blocks.push({ kind: 'tiles', title: say(lang, 'فلوس شغلك', 'Business money', 'Argent de l’activité'), items: [{ label: say(lang, 'لك عند العملاء', 'Owed to you', 'On vous doit'), icon: 'invoice', link: { page: 'collect' } }, { label: say(lang, 'ربح وخسارة', 'Profit and loss', 'Résultat'), icon: 'bars', link: { page: 'profit' } },
    { label: say(lang, 'الكاش الجاي', 'Cash ahead', 'Trésorerie à venir'), icon: 'calendar', link: { page: 'cash' } }, { label: say(lang, 'عروض السعر', 'Quotes', 'Devis'), icon: 'task', link: { page: 'quotes' } }, { label: say(lang, 'ملفات العملاء', 'Customer files', 'Fiches clients'), icon: 'people', link: { page: 'customer-files' } }] }, ...skippedNote(business, lang));
  return { title: say(lang, 'أعمالي', 'My business', 'Mon activité'), add: { label: say(lang, 'فاتورة جديدة', 'New invoice', 'Nouvelle facture'), link: { page: 'invoice-new' } }, widget: { title: say(lang, 'لك عند العملاء', 'Owed to you', 'On vous doit'), value: cash(sumOf(open)), detail: late.length ? say(lang, `${late.length} فواتير متأخرة`, `${late.length} late invoices`, `${late.length} factures en retard`) : say(lang, 'ما فيه شي متأخر', 'Nothing is late', 'Rien en retard') }, blocks };
}

const LARGEST = 1e9;
export function lineFrom(context: PageContext): InvoiceLine {
  const { lang, values } = context, name = values.item?.replace(/[×\n]/g, ' ').trim().slice(0, 120), quantity = numberFrom(values.quantity || '1'), price = numberFrom(values.price);
  if (!name) throw invalid(lang, 'اكتب اسم الصنف.', 'Name the item.', 'Nommez l’article.');
  if (quantity === null || quantity <= 0 || quantity > LARGEST) throw invalid(lang, 'اكتب كمية أكبر من صفر.', 'Enter a quantity above zero.', 'Saisissez une quantité supérieure à zéro.');
  if (price === null || price <= 0 || price > LARGEST) throw invalid(lang, 'اكتب سعر أكبر من صفر.', 'Enter a price above zero.', 'Saisissez un prix supérieur à zéro.');
  return { name, quantity, price };
}
export const lineFields = (currency: string, lang: PageLang) => [
  { key: 'item', type: 'text' as const, required: true, label: say(lang, 'الصنف أو الخدمة', 'Item or service', 'Article ou service') },
  { key: 'quantity', type: 'number' as const, label: say(lang, 'الكمية', 'Quantity', 'Quantité'), value: '1' },
  { key: 'price', type: 'number' as const, required: true, label: say(lang, `سعر الوحدة (${currency})`, `Unit price (${currency})`, `Prix unitaire (${currency})`) },
];

/** The chosen customer, or a new one saved from the name and number in the form. */
export async function customerFrom(context: PageContext, { customers }: Business): Promise<Customer> {
  const { lang, values } = context, { client, userId } = await context.owner(), known = customers.find(item => item.id === values.customer), name = values.name?.trim().slice(0, 160);
  if (known) return known;
  if (!name) throw invalid(lang, 'اختر العميل أو اكتب اسمه.', 'Choose a customer or enter a name.', 'Choisissez un client ou saisissez son nom.');
  const created = await client.from('business_customers').insert({ user_id: userId, name, phone: values.phone?.trim().slice(0, 40) || null }).select('id,name,phone,company').single();
  if (created.error || !created.data) throw notSaved(lang);
  return created.data as unknown as Customer;
}
export const customerFields = (customers: Customer[], { lang, params }: PageContext): PageField[] => [
  ...(customers.length ? [{ key: 'customer', type: 'choice' as const, label: say(lang, 'العميل', 'Customer', 'Client'), value: customers.find(item => item.id === params.get('customer'))?.id ?? customers[0].id, options: [...customers.slice(0, 200).map(item => ({ value: item.id, label: item.name })), { value: '', label: say(lang, 'عميل جديد', 'New customer', 'Nouveau client') }] }] : []),
  { key: 'name', type: 'text' as const, label: customers.length ? say(lang, 'اسم العميل الجديد', 'New customer’s name', 'Nom du nouveau client') : say(lang, 'اسم العميل', 'Customer', 'Client'), required: !customers.length, placeholder: customers.length ? say(lang, 'إذا اخترت عميل جديد', 'Only for a new customer', 'Seulement pour un nouveau client') : undefined },
  { key: 'phone', type: 'text' as const, label: say(lang, 'رقمه في الواتساب', 'WhatsApp number', 'Numéro WhatsApp'), placeholder: '+965' },
];

export async function invoiceNewPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context, business = await loadBusiness(context, context.action !== null), { currency, customers } = business, title = say(lang, 'فاتورة جديدة', 'New invoice', 'Nouvelle facture');
  if (context.action === 'create') {
    const { client, userId } = await context.owner(), line = lineFrom(context), discount = numberFrom(values.discount) ?? 0, days = ['0', '7', '14', '30'].includes(values.days ?? '') ? Number(values.days) : 14, today = kuwaitDay();
    if (discount < 0 || discount >= 100) throw invalid(lang, 'الخصم يكون من 0 إلى 99%.', 'A discount is from 0 to 99%.', 'La remise va de 0 à 99 %.');
    const customer = await customerFrom(context, business);
    // Every number in use counts, whatever its currency.
    const used = await client.from('business_invoices').select('invoice_number').eq('user_id', userId).order('created_at', { ascending: false }).limit(1000);
    if (used.error) throw notSaved(lang);
    const body = { lines: [line], discount, notes: '' }, number = nextInvoiceNumber((used.data ?? []).map(row => row.invoice_number));
    const { data, error } = await client.from('business_invoices').insert({ user_id: userId, customer_id: customer.id, invoice_number: number, title: customer.name, amount: invoiceTotal(body, getCurrency(currency).decimals).total, currency, status: 'draft', invoice_date: today, due_date: addDays(today, days), notes: writeInvoice(body) }).select('id').single();
    if (error || !data) throw notSaved(lang);
    return { title, message: say(lang, `انحفظت الفاتورة ${number}.`, `Invoice ${number} saved.`, `Facture ${number} enregistrée.`), blocks: [
      { kind: 'text', title: say(lang, 'الخطوة الجاية', 'Next step', 'Étape suivante'), body: say(lang, 'افتحها عشان تضيف أصناف، أو ترسلها واتساب، أو تطلعها PDF.', 'Open it to add items, send it on WhatsApp or make a PDF.', 'Ouvrez-la pour ajouter des articles, l’envoyer par WhatsApp ou créer un PDF.') },
      { kind: 'buttons', items: [{ label: say(lang, 'افتح الفاتورة', 'Open invoice', 'Ouvrir la facture'), primary: true, link: { page: 'invoice', params: { id: String(data.id) } } }] },
    ] };
  }
  return { title, blocks: [{ kind: 'form', method: 'POST', action: 'create', submit: say(lang, 'احفظ الفاتورة', 'Save invoice', 'Enregistrer'), note: say(lang, 'رقم الفاتورة ينحسب بروحه، وتقدر تضيف أصناف بعد الحفظ.', 'The number is set for you. You can add more items after saving.', 'Le numéro est automatique. Vous pourrez ajouter des articles ensuite.'), fields: [
    ...customerFields(customers, context),
    ...lineFields(currency, lang),
    { key: 'discount', type: 'number', label: say(lang, 'خصم %', 'Discount %', 'Remise %') },
    { key: 'days', type: 'choice', label: say(lang, 'موعد الدفع', 'Payment due', 'Échéance'), value: '14', options: [['0', say(lang, 'اليوم', 'Today', 'Aujourd’hui')], ['7', say(lang, 'بعد أسبوع', 'In a week', 'Dans une semaine')], ['14', say(lang, 'بعد أسبوعين', 'In two weeks', 'Dans deux semaines')], ['30', say(lang, 'بعد شهر', 'In a month', 'Dans un mois')]].map(([value, label]) => ({ value, label })) },
  ] }] };
}

const STATUS: Record<string, [string, string, string]> = { draft: ['مسودة', 'Draft', 'Brouillon'], sent: ['مرسلة', 'Sent', 'Envoyée'], paid: ['مدفوعة', 'Paid', 'Payée'], overdue: ['متأخرة', 'Late', 'En retard'] };
export async function invoicePage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, id = params.get('id') ?? '', { client, userId } = await businessOwner(context, context.action !== null);
  const missing = () => invalid(lang, 'الفاتورة غير موجودة.', 'That invoice does not exist.', 'Cette facture n’existe pas.');
  if (!UUID.test(id)) throw missing();
  const { data, error } = await client.from('business_invoices').select(INVOICE).eq('user_id', userId).eq('id', id).maybeSingle();
  if (error) throw unavailable(lang);
  if (!data) throw missing();
  let invoice = data as unknown as InvoiceRow, message: string | undefined;
  const currency = invoice.currency || 'KWD', { decimals } = getCurrency(currency);
  if (context.action) {
    const body = readInvoice(invoice.notes), target = { sent: 'sent', paid: 'paid', draft: 'draft' }[context.action];
    if (context.action === 'delete') {
      const removed = await client.from('business_invoices').delete().eq('user_id', userId).eq('id', id).select('id');
      if (removed.error || !removed.data?.length) throw notSaved(lang);
      return { title: say(lang, 'فاتورة', 'Invoice', 'Facture'), done: true, blocks: [{ kind: 'text', body: say(lang, 'انحذفت الفاتورة.', 'Invoice deleted.', 'Facture supprimée.') }] };
    }
    let change: Partial<InvoiceRow>;
    if (target) change = { status: target, notes: writeInvoice({ ...body, paidOn: target === 'paid' ? kuwaitDay() : null }) || null };
    else if (context.action === 'add-line') {
      if (invoice.status !== 'draft') throw invalid(lang, 'الفاتورة انرسلت، فما تنضاف لها أصناف.', 'A sent invoice cannot take new items.', 'Une facture envoyée ne peut plus être modifiée.');
      // An invoice made on the website has an amount and no lines. Its amount stays as the first line.
      const lines = [...(body.lines.length ? body.lines : [{ name: invoice.title ?? say(lang, 'المبلغ السابق', 'Earlier amount', 'Montant précédent'), quantity: 1, price: amountOf(invoice) }].filter(line => line.price > 0)), lineFrom(context)], next = { ...body, lines };
      change = { notes: writeInvoice(next), amount: invoiceTotal(next, decimals).total };
    } else throw invalid(lang, 'الطلب غير معروف.', 'Unknown request.', 'Demande inconnue.');
    const saved = await client.from('business_invoices').update({ ...change, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('id', id).select('id');
    if (saved.error || !saved.data?.length) throw notSaved(lang);
    invoice = { ...invoice, ...change };
    message = target === 'paid' ? say(lang, 'تسجلت مدفوعة.', 'Marked as paid.', 'Marquée payée.') : say(lang, 'انحفظ التغيير.', 'Change saved.', 'Modification enregistrée.');
  }
  if (readInvoice(invoice.notes).quote) return { title: say(lang, 'عرض سعر', 'Quote', 'Devis'), blocks: [{ kind: 'text', body: say(lang, 'هذا عرض سعر، وللحين ما صار فاتورة.', 'This is a quote and is not an invoice yet.', 'Ceci est un devis, pas encore une facture.') }, { kind: 'buttons', items: [{ label: say(lang, 'افتح العرض', 'Open quote', 'Ouvrir le devis'), primary: true, link: { page: 'quote', params: { id } } }] }] };
  const customer = invoice.customer_id ? (await client.from('business_customers').select('id,name,phone,company').eq('user_id', userId).eq('id', invoice.customer_id).maybeSingle()).data as unknown as Customer | null : null;
  const { lines, discount, notes } = readInvoice(invoice.notes), cash = (value: number) => money(value, currency, lang), sums = invoiceTotal({ lines, discount }, decimals), late = daysLate(invoice, kuwaitDay()), number = invoice.invoice_number ?? '', name = customer?.name ?? invoice.title ?? '', status = late !== null ? 'overdue' : String(invoice.status ?? 'draft');
  // Edits on the website change the amount alone, so the lines count only while they add up to it.
  const matches = lines.length > 0 && Math.abs(sums.total - amountOf(invoice)) < 0.001, title = say(lang, `فاتورة ${number}`, `Invoice ${number}`, `Facture ${number}`);
  const text = say(lang, `السلام عليكم ${name}، هذي فاتورة رقم ${number} بمبلغ ${cash(amountOf(invoice))}${invoice.due_date ? `، وموعد دفعها ${day(invoice.due_date, lang)}` : ''}.${matches ? `\n${lines.map(line => `${line.name}: ${cash(line.quantity * line.price)}`).join('\n')}` : ''}\nشكراً لكم.`, `Hello ${name}, here is invoice ${number} for ${cash(amountOf(invoice))}${invoice.due_date ? `, due ${day(invoice.due_date, lang)}` : ''}.${matches ? `\n${lines.map(line => `${line.name}: ${cash(line.quantity * line.price)}`).join('\n')}` : ''}\nThank you.`, `Bonjour ${name}, voici la facture ${number} de ${cash(amountOf(invoice))}${invoice.due_date ? `, à régler le ${day(invoice.due_date, lang)}` : ''}.${matches ? `\n${lines.map(line => `${line.name} : ${cash(line.quantity * line.price)}`).join('\n')}` : ''}\nMerci.`);
  const url = late === null ? whatsappUrl(customer?.phone, text) : reminder(invoice, { customers: customer ? [customer] : [], currency, invoices: [], sales: [], expenses: [], skipped: 0 }, lang), act = (action: string, label: string) => ({ label, action: { action, id, label } });
  return { title, message, blocks: [
    { kind: 'headline', label: name, value: cash(amountOf(invoice)), tone: late !== null ? 'fall' : status === 'paid' ? 'rise' : undefined, detail: [say(lang, ...(STATUS[status] ?? STATUS.draft)), status !== 'paid' && invoice.due_date ? say(lang, `موعد الدفع ${day(invoice.due_date, lang)}`, `due ${day(invoice.due_date, lang)}`, `échéance ${day(invoice.due_date, lang)}`) : null].filter(Boolean).join(say(lang, '، ', ', ', ', ')) },
    ...(customer ? [{ kind: 'rows' as const, items: [{ id: customer.id, icon: 'people' as const, title: say(lang, 'ملف العميل', 'Customer file', 'Fiche client'), detail: customer.name, link: { page: 'customer', params: { id: customer.id } } }] }] : []),
    ...(matches ? [{ kind: 'rows' as const, title: say(lang, 'الأصناف', 'Items', 'Articles'), items: [...lines.map((line, index): PageRow => ({ id: String(index), title: line.name, detail: `${plain(line.quantity, lang, 3)} × ${cash(line.price)}`, value: cash(line.quantity * line.price) })), ...(sums.off > 0 ? [{ id: 'discount', title: say(lang, `خصم ${plain(discount, lang)}%`, `${plain(discount, lang)}% discount`, `Remise ${plain(discount, lang)} %`), value: money(-sums.off, currency, lang) }] : [])] }] : []),
    ...(status === 'paid' ? [] : [{ kind: 'buttons' as const, items: [...(url ? [{ label: late === null ? say(lang, 'أرسلها واتساب', 'Send on WhatsApp', 'Envoyer par WhatsApp') : say(lang, 'ذكّره واتساب', 'Remind on WhatsApp', 'Relancer par WhatsApp'), primary: true, url }] : []), ...(status === 'draft' ? [act('sent', say(lang, 'علّمها مرسلة', 'Mark as sent', 'Marquer envoyée'))] : []), act('paid', say(lang, 'علّمها مدفوعة', 'Mark as paid', 'Marquer payée'))] }]),
    ...(url || status === 'paid' ? [] : [{ kind: 'text' as const, muted: true, body: say(lang, 'أضف رقم العميل في صفحة العملاء عشان ترسلها واتساب.', 'Add the customer’s number to send it on WhatsApp.', 'Ajoutez le numéro du client pour l’envoyer par WhatsApp.') }]),
    { kind: 'document', label: say(lang, 'شارك ملف PDF', 'Share as PDF', 'Partager en PDF'), file: `invoice-${number.replace(/[^\w-]/g, '') || 'sfm'}`, title, subtitle: name, note: notes || undefined, lines: [
      ...(invoice.invoice_date ? [{ label: say(lang, 'تاريخ الفاتورة', 'Date', 'Date'), value: day(invoice.invoice_date, lang) }] : []), ...(invoice.due_date ? [{ label: say(lang, 'موعد الدفع', 'Due', 'Échéance'), value: day(invoice.due_date, lang) }] : []),
      ...(matches ? [...lines.map(line => ({ label: `${line.name} (${plain(line.quantity, lang, 3)} × ${cash(line.price)})`, value: cash(line.quantity * line.price) })), ...(sums.off > 0 ? [{ label: say(lang, `خصم ${plain(discount, lang)}%`, `${plain(discount, lang)}% discount`, `Remise ${plain(discount, lang)} %`), value: money(-sums.off, currency, lang) }] : [])] : []),
      { label: say(lang, 'المطلوب', 'Total due', 'Total à payer'), value: cash(amountOf(invoice)), strong: true },
    ] },
    ...(invoice.status === 'draft' ? [{ kind: 'form' as const, method: 'POST' as const, action: 'add-line', id, title: say(lang, 'أضف صنف', 'Add an item', 'Ajouter un article'), submit: say(lang, 'أضفه', 'Add', 'Ajouter'), fields: lineFields(currency, lang) }] : []),
    { kind: 'buttons', items: [{ label: say(lang, 'احذف الفاتورة', 'Delete invoice', 'Supprimer'), action: { action: 'delete', id, label: say(lang, 'احذف', 'Delete', 'Supprimer'), destructive: true, confirm: say(lang, `تحذف فاتورة ${number}؟ ما ترجع.`, `Delete invoice ${number}? This cannot be undone.`, `Supprimer la facture ${number} ? Action irréversible.`) } }] },
  ] };
}

export async function collectPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, business = await loadBusiness(context), today = kuwaitDay(), open = business.invoices.filter(isOpenInvoice), cash = (value: number) => money(value, business.currency, lang), title = say(lang, 'فلوسك عند العملاء', 'Owed to you', 'On vous doit');
  const late = open.filter(row => daysLate(row, today) !== null), waiting = open.filter(row => daysLate(row, today) === null), paid = business.invoices.filter(row => row.status === 'paid').slice(0, 30), total = sumOf(open);
  const part = (label: string, rows: InvoiceRow[]) => ({ label, amount: cash(sumOf(rows)), value: total > 0 ? `${plain(sumOf(rows) / total * 100, lang, 0)}%` : '0%', share: total > 0 ? sumOf(rows) / total : 0 });
  const choice = ['late', 'waiting', 'paid'].find(item => item === params.get('show')) ?? (late.length || !waiting.length ? 'late' : 'waiting'), shown = { late: late.toSorted((left, right) => (daysLate(right, today) ?? 0) - (daysLate(left, today) ?? 0)), waiting: waiting.toSorted((left, right) => String(left.due_date).localeCompare(String(right.due_date))), paid }[choice]!;
  return { title, add: { label: say(lang, 'فاتورة جديدة', 'New invoice', 'Nouvelle facture'), link: { page: 'invoice-new' } }, blocks: [
    { kind: 'headline', label: say(lang, `${open.length} فواتير ما اندفعت`, `${open.length} unpaid invoices`, `${open.length} factures impayées`), value: cash(total), detail: late.length ? say(lang, `منها ${cash(sumOf(late))} متأخرة`, `${cash(sumOf(late))} of it is late`, `dont ${cash(sumOf(late))} en retard`) : say(lang, 'ما فيه شي متأخر.', 'Nothing is late.', 'Rien n’est en retard.'), tone: late.length ? 'fall' : undefined },
    ...(total > 0 ? [{ kind: 'split' as const, items: [part(say(lang, 'ما وصل موعدها', 'Not due yet', 'Pas encore dues'), waiting), part(say(lang, 'متأخرة لين شهر', 'Up to a month late', 'Jusqu’à un mois de retard'), late.filter(row => daysLate(row, today)! <= 30)), part(say(lang, 'متأخرة أكثر من شهر', 'Over a month late', 'Plus d’un mois de retard'), late.filter(row => daysLate(row, today)! > 30))].filter(item => item.share > 0) }] : []),
    { kind: 'chips', param: 'show', value: choice, options: [['late', say(lang, 'المتأخرة', 'Late', 'En retard')], ['waiting', say(lang, 'الجاية', 'Coming', 'À venir')], ['paid', say(lang, 'المدفوعة', 'Paid', 'Payées')]].map(([value, label]) => ({ value, label })) },
    { kind: 'rows', empty: say(lang, 'ما فيه فواتير هني.', 'No invoices here.', 'Aucune facture ici.'), items: shown.map(row => invoiceRow(row, business, today, lang)) },
    ...(late.some(row => !reminder(row, business, lang)) ? [{ kind: 'text' as const, muted: true, body: say(lang, 'زر التذكير يطلع للعميل اللي رقمه محفوظ. المسودات ما تنحسب هني.', 'The reminder button appears for customers with a saved number. Drafts are not counted.', 'Le bouton de relance apparaît si le numéro du client est enregistré. Les brouillons ne comptent pas.') }] : []),
    ...skippedNote(business, lang),
  ] };
}

const EXPENSES: Record<string, [string, string, string]> = { rent: ['إيجار', 'Rent', 'Loyer'], salaries: ['رواتب', 'Salaries', 'Salaires'], subscriptions: ['اشتراكات', 'Subscriptions', 'Abonnements'], operating_purchases: ['مشتريات', 'Purchases', 'Achats'], marketing: ['إعلانات وتسويق', 'Marketing', 'Marketing'], maintenance: ['صيانة', 'Maintenance', 'Entretien'], shipping_delivery: ['توصيل', 'Delivery', 'Livraison'], other: ['غيرها', 'Other', 'Autres'] };
export async function profitPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, business = await loadBusiness(context), now = kuwaitDay().slice(0, 7), options = [0, -1, -2, -3].map(offset => addMonths(`${now}-01`, offset).slice(0, 7)), month = options.find(item => item === params.get('month')) ?? now, cash = (value: number) => money(value, business.currency, lang), title = say(lang, 'ربح وخسارة', 'Profit and loss', 'Résultat');
  const series = months(business, month), current = series.at(-1)!, previous = series.at(-2)!, profit = current.sales - current.expenses, before = previous.sales - previous.expenses, most = Math.max(...series.flatMap(item => [item.sales, item.expenses]));
  const chips: PageBlock = { kind: 'chips', param: 'month', value: month, options: options.map(value => ({ value, label: monthName(value, lang) })) };
  if (most <= 0) return { title, blocks: [chips, { kind: 'text', title: say(lang, 'ما فيه حركة مسجلة', 'Nothing recorded', 'Rien d’enregistré'), body: say(lang, 'سجّل مبيعاتك ومصروفاتك وتشوف ربحك هني.', 'Record sales and expenses to see your profit.', 'Notez ventes et charges pour voir votre résultat.') }] };
  const costs = new Map<string, number>();
  for (const item of business.expenses) { const date = (item.expense_date ?? item.created_at)?.slice(0, 7); if (date === month || item.recurring_monthly && date && date < month) { const key = item.category && item.category in EXPENSES ? item.category : 'other'; costs.set(key, (costs.get(key) ?? 0) + amountOf(item)); } }
  const parts = [...costs].filter(([, value]) => value > 0).sort((left, right) => right[1] - left[1]), change = profit - before, words = { sales: say(lang, 'المبيعات', 'Sales', 'Ventes'), costs: say(lang, 'المصروفات', 'Expenses', 'Charges'), profit: profit < 0 ? say(lang, 'الخسارة', 'Loss', 'Perte') : say(lang, 'الربح', 'Profit', 'Bénéfice') };
  return { title, blocks: [
    chips,
    { kind: 'figures', items: [{ label: words.sales, value: cash(current.sales) }, { label: words.costs, value: cash(current.expenses) }, { label: words.profit, value: cash(Math.abs(profit)), tone: profit < 0 ? 'fall' : 'rise' }, ...(current.sales > 0 ? [{ label: say(lang, 'يبقى لك من كل 100', 'Kept from every 100', 'Conservé sur 100'), value: plain(profit / current.sales * 100, lang, 1) }] : [])] },
    { kind: 'columns', series: [words.sales, words.costs], items: series.map(item => ({ label: monthName(item.month, lang, 'short'), shares: [item.sales / most, item.expenses / most] })) },
    ...(parts.length ? [{ kind: 'split' as const, title: say(lang, 'وين راحت المصروفات؟', 'Where did expenses go?', 'Où vont les charges ?'), items: parts.slice(0, 6).map(([key, value]) => ({ label: say(lang, ...EXPENSES[key]), amount: cash(value), value: `${plain(value / current.expenses * 100, lang, 0)}%`, share: value / current.expenses })) }] : []),
    ...((previous.sales > 0 || previous.expenses > 0) && change !== 0 ? [{ kind: 'text' as const, title: change > 0 ? say(lang, `أحسن من ${monthName(previous.month, lang)} بـ ${cash(change)}`, `${cash(change)} better than ${monthName(previous.month, lang)}`, `${cash(change)} de mieux qu’en ${monthName(previous.month, lang)}`) : say(lang, `أقل من ${monthName(previous.month, lang)} بـ ${cash(-change)}`, `${cash(-change)} below ${monthName(previous.month, lang)}`, `${cash(-change)} de moins qu’en ${monthName(previous.month, lang)}`),
      body: [[words.sales, current.sales - previous.sales], [words.costs, current.expenses - previous.expenses]].map(([label, value]) => Number(value) === 0 ? say(lang, `${label} ما تغيرت`, `${label} did not change`, `${label} : sans changement`) : Number(value) > 0 ? say(lang, `${label} زادت ${cash(Number(value))}`, `${label} rose ${cash(Number(value))}`, `${label} : +${cash(Number(value))}`) : say(lang, `${label} نقصت ${cash(-Number(value))}`, `${label} fell ${cash(-Number(value))}`, `${label} : −${cash(-Number(value))}`)).join(say(lang, '، و', ', and ', ' ; ')) + '.' }] : []),
    { kind: 'document', label: say(lang, 'شارك التقرير PDF', 'Share report as PDF', 'Partager le rapport'), file: `profit-${month}`, title: `${title}: ${formatDate(`${month}-01`, lang, { month: 'long', year: 'numeric' })}`, lines: [{ label: words.sales, value: cash(current.sales) }, ...parts.map(([key, value]) => ({ label: say(lang, ...EXPENSES[key]), value: money(-value, business.currency, lang) })), { label: words.costs, value: money(-current.expenses, business.currency, lang) }, { label: words.profit, value: cash(Math.abs(profit)), strong: true }] },
    { kind: 'text', muted: true, body: say(lang, 'المبيعات المكتملة بس، والمصروف الشهري الثابت ينحسب كل شهر.', 'Completed sales only. A fixed monthly expense counts each month.', 'Ventes terminées seulement. Une charge mensuelle fixe compte chaque mois.') }, ...skippedNote(business, lang),
  ] };
}

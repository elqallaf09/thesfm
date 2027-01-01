import { getCurrency } from '@/lib/currencies';
import { cashSteps, daysLate, invoiceTotal, isOpenInvoice, nextInvoiceNumber, phoneDigits, readInvoice, usualDelay, whatsappUrl, writeInvoice, type CashMove, type InvoiceRow } from '@/lib/finance/invoices';
import { addDays, addMonths, kuwaitDay } from '@/lib/finance/moneyPlan';
import { formatDate } from '@/lib/locale';
import type { MobileScreen, PageBlock, PageRow } from '@/lib/mobile/pageContract';
import { day, invalid, money, notSaved, numberFrom, plain, say, unavailable, UUID, type PageContext } from './context';
import { amountOf, customerFields, customerFrom, INVOICE, invoiceRow, lineFields, lineFrom, loadBusiness, businessOwner, skippedNote, sumOf, type Business, type Customer } from './trade';

const isQuote = (row: InvoiceRow) => Boolean(readInvoice(row.notes).quote);
const paidDay = (row: InvoiceRow) => readInvoice(row.notes).paidOn ?? row.invoice_date?.slice(0, 10) ?? null;

export async function customerFilesPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, business = await loadBusiness(context), title = say(lang, 'ملفات العملاء', 'Customer files', 'Fiches clients');
  const list = business.customers.map(customer => ({ customer, open: sumOf(business.invoices.filter(row => row.customer_id === customer.id && isOpenInvoice(row))) })).sort((left, right) => right.open - left.open || left.customer.name.localeCompare(right.customer.name));
  return { title, add: { label: say(lang, 'عميل جديد', 'New customer', 'Nouveau client'), link: { page: 'resource', params: { id: 'customers', add: '1' } } }, blocks: [{ kind: 'rows', empty: say(lang, 'ما عندك عملاء. أضف أول عميل من زر +.', 'No customers yet. Add the first with +.', 'Aucun client. Ajoutez-en un avec +.'), items: list.map(({ customer, open }): PageRow => ({ id: customer.id, icon: 'people', title: customer.name, detail: open > 0 ? say(lang, 'عليه لك', 'Owes you', 'Vous doit') : say(lang, 'ما عليه شي', 'Owes nothing', 'Ne doit rien'), value: open > 0 ? money(open, business.currency, lang) : undefined, link: { page: 'customer', params: { id: customer.id } } })) }] };
}

export async function customerPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, business = await loadBusiness(context), id = params.get('id') ?? '', customer = business.customers.find(item => item.id === id);
  if (!customer) throw invalid(lang, 'العميل غير موجود.', 'That customer does not exist.', 'Ce client n’existe pas.');
  const today = kuwaitDay(), rows = business.invoices.filter(row => row.customer_id === id && !isQuote(row)), open = rows.filter(isOpenInvoice), late = open.filter(row => daysLate(row, today) !== null), paid = rows.filter(row => String(row.status).toLowerCase() === 'paid'), delay = usualDelay(rows), cash = (value: number) => money(value, business.currency, lang);
  const hello = whatsappUrl(customer.phone, say(lang, `السلام عليكم ${customer.name}،`, `Hello ${customer.name},`, `Bonjour ${customer.name},`)), phone = phoneDigits(customer.phone);
  const habit = delay === null ? say(lang, 'ما عرفناها', 'Not known yet', 'Pas encore connue') : delay > 0 ? say(lang, `متأخر ${delay} يوم`, `${delay} days late`, `${delay} jours de retard`) : delay < 0 ? say(lang, `قبل الموعد بـ ${-delay} يوم`, `${-delay} days early`, `${-delay} jours d’avance`) : say(lang, 'بالموعد', 'On time', 'À l’heure');
  return { title: customer.name, blocks: [
    { kind: 'headline', label: say(lang, 'عليه الحين', 'Owes you now', 'Vous doit'), value: cash(sumOf(open)), detail: late.length ? say(lang, `منها ${cash(sumOf(late))} متأخرة`, `${cash(sumOf(late))} of it is late`, `dont ${cash(sumOf(late))} en retard`) : open.length ? say(lang, 'ما فيه شي متأخر.', 'Nothing is late.', 'Rien n’est en retard.') : undefined, tone: late.length ? 'fall' : undefined },
    { kind: 'buttons', items: [...(hello ? [{ label: say(lang, 'واتساب', 'WhatsApp', 'WhatsApp'), primary: true, url: hello }] : []), { label: say(lang, 'فاتورة جديدة له', 'New invoice', 'Nouvelle facture'), primary: !hello, link: { page: 'invoice-new', params: { customer: id } } }, { label: say(lang, 'عرض سعر له', 'New quote', 'Nouveau devis'), link: { page: 'quote-new', params: { customer: id } } }] },
    phone ? { kind: 'call', label: say(lang, 'اتصال', 'Call', 'Appeler'), phone } : { kind: 'text', muted: true, body: say(lang, 'أضف رقمه في صفحة العملاء عشان تتصل أو ترسل له.', 'Add a number in Customers to call or message.', 'Ajoutez son numéro dans Clients pour l’appeler ou lui écrire.') },
    { kind: 'figures', items: [{ label: say(lang, 'دفع لك هالسنة', 'Paid this year', 'Payé cette année'), value: cash(sumOf(paid.filter(row => paidDay(row)?.startsWith(today.slice(0, 4))))) }, { label: say(lang, 'يدفع عادة', 'Usually pays', 'Paie d’habitude'), value: habit, tone: delay !== null && delay > 0 ? 'fall' : undefined }, { label: say(lang, 'عدد الفواتير', 'Invoices', 'Factures'), value: plain(rows.length, lang, 0) }] },
    delay === null ? { kind: 'text', muted: true, body: say(lang, 'عادته بالدفع تنحسب من أول فاتورة تعلّمها مدفوعة بالتطبيق.', 'The habit appears after you mark one invoice as paid in the app.', 'L’habitude apparaît après une facture marquée payée dans l’app.') } : delay > 2 ? { kind: 'text', body: say(lang, 'يتأخر عادة. ذكّره قبل الموعد بيومين.', 'This customer is usually late. Remind them two days before.', 'Ce client paie souvent en retard. Relancez-le deux jours avant.') } : { kind: 'text', muted: true, body: say(lang, 'يدفع قريب من الموعد.', 'Pays close to the due date.', 'Paie proche de l’échéance.') },
    { kind: 'rows', title: say(lang, 'فواتيره', 'Invoices', 'Factures'), empty: say(lang, 'ما له فواتير.', 'No invoices yet.', 'Aucune facture.'), items: rows.slice(0, 40).map((row): PageRow => ({ ...invoiceRow(row, business, today, lang), title: say(lang, `فاتورة ${row.invoice_number ?? ''}`, `Invoice ${row.invoice_number ?? ''}`, `Facture ${row.invoice_number ?? ''}`), ...(String(row.status).toLowerCase() === 'paid' ? { detail: say(lang, `مدفوعة ${day(paidDay(row), lang)}`, `Paid ${day(paidDay(row), lang)}`, `Payée ${day(paidDay(row), lang)}`) } : {}) })) },
    ...skippedNote(business, lang),
  ] };
}

const AHEAD = 30;
/** Money in and out over the next 30 days. A customer who usually pays late is expected late. */
export function cashMoves(business: Business, today: string): { moves: CashMove[]; unsure: InvoiceRow[]; rows: Map<string, InvoiceRow> } {
  const end = addDays(today, AHEAD), moves: CashMove[] = [], unsure: InvoiceRow[] = [], rows = new Map<string, InvoiceRow>();
  for (const row of business.invoices.filter(isOpenInvoice)) {
    const delay = usualDelay(business.invoices.filter(item => item.customer_id === row.customer_id && item.customer_id !== null)) ?? 0, expected = row.due_date ? addDays(row.due_date.slice(0, 10), Math.max(0, delay)) : null;
    // Nobody knows when an invoice past its expected day arrives, so it is left out of the balance.
    if (!expected || expected < today) { unsure.push(row); continue; }
    if (expected > end) continue;
    rows.set(row.id, row);
    moves.push({ id: row.id, day: expected, name: business.customers.find(item => item.id === row.customer_id)?.name || row.title || row.invoice_number || '—', amount: amountOf(row) });
  }
  business.expenses.forEach((item, index) => {
    const start = (item.expense_date ?? item.created_at)?.slice(0, 10);
    if (!start || amountOf(item) <= 0) return;
    const days = item.recurring_monthly ? [0, 1, 2].map(offset => addMonths(`${today.slice(0, 7)}-01`, offset, Number(start.slice(8)))).filter(date => date >= start) : [start];
    for (const date of days) if (date >= today && date <= end) moves.push({ id: `out-${index}-${date}`, day: date, name: item.name ?? '—', amount: -amountOf(item) });
  });
  return { moves, unsure, rows };
}

export async function cashPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context, business = await loadBusiness(context, context.action !== null), title = say(lang, 'الكاش الجاي', 'Cash ahead', 'Trésorerie à venir'), today = kuwaitDay(), cash = (value: number) => money(value, business.currency, lang), { client, userId } = await context.owner();
  const profile = await client.from('profiles').select('dashboard_prefs').eq('id', userId).maybeSingle();
  if (profile.error) throw unavailable(lang);
  const found = (profile.data as { dashboard_prefs?: unknown } | null)?.dashboard_prefs, prefs: Record<string, unknown> = found && typeof found === 'object' && !Array.isArray(found) ? { ...found } : {};
  let message: string | undefined;
  if (context.action === 'balance') {
    const amount = numberFrom(values.amount);
    if (amount === null || Math.abs(amount) > 1e12) throw invalid(lang, 'اكتب رصيدك الحالي.', 'Enter the current balance.', 'Saisissez le solde actuel.');
    prefs.business_cash = { amount, day: today, currency: business.currency };
    const { data, error } = await client.from('profiles').update({ dashboard_prefs: prefs }).eq('id', userId).select('id');
    if (error || !data?.length) throw notSaved(lang);
    message = say(lang, 'انحفظ الرصيد.', 'Balance saved.', 'Solde enregistré.');
  }
  const saved = prefs.business_cash as { amount?: unknown; day?: unknown; currency?: unknown } | undefined, start = saved && saved.currency === business.currency && typeof saved.amount === 'number' ? saved.amount : null, asOf = typeof saved?.day === 'string' ? saved.day : today;
  const form: PageBlock = { kind: 'form', method: 'POST', action: 'balance', title: start === null ? undefined : say(lang, 'حدّث رصيدك', 'Update your balance', 'Mettre le solde à jour'), submit: say(lang, 'احفظ الرصيد', 'Save balance', 'Enregistrer'), fields: [{ key: 'amount', type: 'number', required: true, label: say(lang, `رصيد شغلك الحين (${business.currency})`, `Business balance now (${business.currency})`, `Solde actuel (${business.currency})`), value: start === null ? '' : String(start) }] };
  if (start === null) return { title, message, blocks: [{ kind: 'text', title: say(lang, 'كم عندك الحين؟', 'How much do you have now?', 'Combien avez-vous ?'), body: say(lang, 'اكتب رصيد شغلك، ونحسب لك وين يوصل خلال 30 يوم.', 'Enter your business balance to see where it goes over 30 days.', 'Saisissez le solde de l’activité pour voir son évolution sur 30 jours.') }, form] };
  const { moves, unsure, rows } = cashMoves(business, today), { steps, lowest } = cashSteps(start, moves), short = (value: string) => formatDate(value, lang, { month: 'long', day: 'numeric' }), late = steps.find(step => step.amount > 0 && rows.has(step.id) && (lowest.move ? step.day > lowest.move.day : false)), chase = late ? invoiceUrl(rows.get(late.id)!, business, context) : null;
  return { title, message, blocks: [
    { kind: 'headline', label: say(lang, 'أقل رصيد في 30 يوم', 'Lowest balance in 30 days', 'Solde le plus bas sur 30 jours'), value: cash(lowest.balance), tone: lowest.balance < 0 ? 'fall' : undefined, detail: lowest.move ? say(lang, `يوم ${short(lowest.move.day)}، بعد ${lowest.move.name}`, `On ${short(lowest.move.day)}, after ${lowest.move.name}`, `Le ${short(lowest.move.day)}, après ${lowest.move.name}`) : say(lang, 'رصيدك ما ينزل عن اللي عندك الحين.', 'Your balance stays above today’s.', 'Le solde ne descend pas sous celui d’aujourd’hui.') },
    ...(lowest.balance < 0 ? [{ kind: 'text' as const, warning: true, title: say(lang, `ناقصك ${cash(-lowest.balance)}.`, `You are ${cash(-lowest.balance)} short.`, `Il manque ${cash(-lowest.balance)}.`), body: say(lang, 'أجّل مصروف، أو خذ دفعة مقدمة من عميل.', 'Delay an expense or ask a customer for an advance.', 'Reportez une charge ou demandez un acompte.') }] : []),
    ...(chase ? [{ kind: 'buttons' as const, items: [{ label: say(lang, `ذكّر ${late!.name}`, `Remind ${late!.name}`, `Relancer ${late!.name}`), primary: true, url: chase }] }] : []),
    { kind: 'rows', title: say(lang, 'شنو داخل وشنو طالع', 'In and out', 'Entrées et sorties'), empty: say(lang, 'ما فيه دفعات معروفة خلال 30 يوم.', 'No known payments in the next 30 days.', 'Aucun mouvement connu sur 30 jours.'), items: steps.map((step): PageRow => ({ id: step.id, icon: step.amount > 0 ? 'income' : 'debt', title: step.name, detail: step.amount > 0 ? say(lang, `متوقع ${short(step.day)}`, `Expected ${short(step.day)}`, `Attendu le ${short(step.day)}`) : short(step.day), value: `${step.amount > 0 ? '+' : ''}${cash(step.amount)}`, valueDetail: say(lang, `يصير ${cash(step.balance)}`, `Then ${cash(step.balance)}`, `Puis ${cash(step.balance)}`), tone: step.amount > 0 ? 'rise' : 'fall', ...(rows.has(step.id) ? { link: { page: 'invoice', params: { id: step.id } } } : {}) })) },
    ...(unsure.length ? [{ kind: 'rows' as const, title: say(lang, 'ما حسبناها، لأن موعدها فات', 'Not counted: past their date', 'Non comptées : échéance passée'), items: unsure.slice(0, 5).map(row => invoiceRow(row, business, today, lang)) }] : []),
    form,
    { kind: 'text', muted: true, body: say(lang, `الرصيد كتبته يوم ${day(asOf, lang)}. الفواتير متوقعة حسب عادة كل عميل، والمصروفات من الشهرية الثابتة واللي سجلت لها موعد جاي.`, `Balance entered ${day(asOf, lang)}. Invoices follow each customer’s habit. Expenses are the fixed monthly ones and those with a coming date.`, `Solde saisi le ${day(asOf, lang)}. Les factures suivent l’habitude du client ; les charges sont les fixes et celles déjà datées.`) },
    ...skippedNote(business, lang),
  ] };
}
function invoiceUrl(row: InvoiceRow, business: Business, { lang }: PageContext) {
  const customer = business.customers.find(item => item.id === row.customer_id), amount = money(amountOf(row), business.currency, lang), number = row.invoice_number ?? '';
  return whatsappUrl(customer?.phone, say(lang, `السلام عليكم، نذكركم بفاتورة رقم ${number} بمبلغ ${amount}${row.due_date ? `، وموعدها ${day(row.due_date, lang)}` : ''}. شكراً لكم.`, `Hello, a reminder about invoice ${number} for ${amount}${row.due_date ? `, due ${day(row.due_date, lang)}` : ''}. Thank you.`, `Bonjour, un rappel pour la facture ${number} de ${amount}${row.due_date ? `, échéance ${day(row.due_date, lang)}` : ''}. Merci.`));
}

const quoteState = (row: InvoiceRow, context: PageContext) => {
  const { lang } = context, { until, sent } = readInvoice(row.notes).quote!, over = until < kuwaitDay();
  return over ? say(lang, `انتهى ${day(until, lang)}`, `Expired ${day(until, lang)}`, `Expiré le ${day(until, lang)}`) : `${sent ? say(lang, 'انرسل', 'Sent', 'Envoyé') : say(lang, 'ما انرسل', 'Not sent', 'Non envoyé')}${say(lang, '، ساري لين ', ', valid until ', ', valable jusqu’au ')}${day(until, lang)}`;
};
export async function quotesPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, business = await loadBusiness(context), quotes = business.invoices.filter(isQuote);
  return { title: say(lang, 'عروض السعر', 'Quotes', 'Devis'), add: { label: say(lang, 'عرض جديد', 'New quote', 'Nouveau devis'), link: { page: 'quote-new' } }, blocks: [{ kind: 'rows', empty: say(lang, 'ما عندك عروض. سو أول عرض من زر +.', 'No quotes yet. Make one with +.', 'Aucun devis. Créez-en un avec +.'), items: quotes.map((row): PageRow => ({ id: row.id, icon: 'task', title: business.customers.find(item => item.id === row.customer_id)?.name || row.title || '—', detail: quoteState(row, context), value: money(amountOf(row), business.currency, lang), link: { page: 'quote', params: { id: row.id } } })) }] };
}

export async function quoteNewPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context, business = await loadBusiness(context, context.action !== null), { currency } = business, title = say(lang, 'عرض سعر جديد', 'New quote', 'Nouveau devis');
  if (context.action === 'create') {
    const { client, userId } = await context.owner(), line = lineFrom(context), days = ['7', '14', '30'].includes(values.days ?? '') ? Number(values.days) : 14, customer = await customerFrom(context, business), today = kuwaitDay();
    const used = await client.from('business_invoices').select('invoice_number').eq('user_id', userId).like('invoice_number', 'Q-%').limit(1000);
    if (used.error) throw notSaved(lang);
    const body = { lines: [line], discount: 0, notes: '', quote: { until: addDays(today, days), sent: false } }, number = `Q-${nextInvoiceNumber((used.data ?? []).map(row => String(row.invoice_number ?? '').replace(/^Q-/, '')))}`;
    const { data, error } = await client.from('business_invoices').insert({ user_id: userId, customer_id: customer.id, invoice_number: number, title: customer.name, amount: invoiceTotal(body, getCurrency(currency).decimals).total, currency, status: 'draft', invoice_date: today, due_date: null, notes: writeInvoice(body) }).select('id').single();
    if (error || !data) throw notSaved(lang);
    return { title, message: say(lang, 'انحفظ العرض.', 'Quote saved.', 'Devis enregistré.'), blocks: [{ kind: 'text', body: say(lang, 'افتحه عشان تضيف أصناف أو ترسله للعميل.', 'Open it to add items or send it.', 'Ouvrez-le pour ajouter des articles ou l’envoyer.') }, { kind: 'buttons', items: [{ label: say(lang, 'افتح العرض', 'Open quote', 'Ouvrir le devis'), primary: true, link: { page: 'quote', params: { id: String(data.id) } } }] }] };
  }
  return { title, blocks: [{ kind: 'form', method: 'POST', action: 'create', submit: say(lang, 'احفظ العرض', 'Save quote', 'Enregistrer'), note: say(lang, 'العرض ما ينحسب من مبيعاتك إلا بعد ما يصير فاتورة.', 'A quote counts only after it becomes an invoice.', 'Un devis ne compte qu’une fois facturé.'), fields: [...customerFields(business.customers, context), ...lineFields(currency, lang), { key: 'days', type: 'choice', label: say(lang, 'ساري لمدة', 'Valid for', 'Valable'), value: '14', options: [['7', say(lang, 'أسبوع', 'A week', 'Une semaine')], ['14', say(lang, 'أسبوعين', 'Two weeks', 'Deux semaines')], ['30', say(lang, 'شهر', 'A month', 'Un mois')]].map(([value, label]) => ({ value, label })) }] }] };
}

export async function quotePage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, id = params.get('id') ?? '', { client, userId } = await businessOwner(context, context.action !== null), title = say(lang, 'عرض سعر', 'Quote', 'Devis'), missing = () => invalid(lang, 'العرض غير موجود.', 'That quote does not exist.', 'Ce devis n’existe pas.');
  if (!UUID.test(id)) throw missing();
  const { data, error } = await client.from('business_invoices').select(INVOICE).eq('user_id', userId).eq('id', id).maybeSingle();
  if (error) throw unavailable(lang);
  let row = data as unknown as InvoiceRow | null;
  if (!row) throw missing();
  let body = readInvoice(row.notes), message: string | undefined;
  const currency = row.currency || 'KWD', { decimals } = getCurrency(currency), cash = (value: number) => money(value, currency, lang), today = kuwaitDay(), open = (text: string): MobileScreen => ({ title, message: text, blocks: [{ kind: 'text', body: say(lang, 'صار فاتورة الحين، وينحسب من فلوسك أول ما ترسلها.', 'It is an invoice now and counts once you send it.', 'C’est maintenant une facture ; elle compte dès l’envoi.') }, { kind: 'buttons', items: [{ label: say(lang, 'افتح الفاتورة', 'Open invoice', 'Ouvrir la facture'), primary: true, link: { page: 'invoice', params: { id } } }] }] });
  if (!body.quote) return open('');
  if (context.action) {
    if (context.action === 'delete') {
      const removed = await client.from('business_invoices').delete().eq('user_id', userId).eq('id', id).select('id');
      if (removed.error || !removed.data?.length) throw notSaved(lang);
      return { title, done: true, blocks: [{ kind: 'text', body: say(lang, 'انحذف العرض.', 'Quote deleted.', 'Devis supprimé.') }] };
    }
    let change: Partial<InvoiceRow>;
    if (context.action === 'sent') change = { notes: writeInvoice({ ...body, quote: { ...body.quote, sent: true } }) };
    else if (context.action === 'add-line') { const next = { ...body, lines: [...body.lines, lineFrom(context)] }; change = { notes: writeInvoice(next), amount: invoiceTotal(next, decimals).total }; }
    else if (context.action === 'convert') {
      const used = await client.from('business_invoices').select('invoice_number').eq('user_id', userId).order('created_at', { ascending: false }).limit(1000);
      if (used.error) throw notSaved(lang);
      change = { invoice_number: nextInvoiceNumber((used.data ?? []).map(item => item.invoice_number)), invoice_date: today, due_date: addDays(today, 14), notes: writeInvoice({ ...body, quote: null }) };
    } else throw invalid(lang, 'الطلب غير معروف.', 'Unknown request.', 'Demande inconnue.');
    const saved = await client.from('business_invoices').update({ ...change, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('id', id).select('id');
    if (saved.error || !saved.data?.length) throw notSaved(lang);
    if (context.action === 'convert') return open(say(lang, `صار فاتورة ${change.invoice_number}.`, `Now invoice ${change.invoice_number}.`, `Devenu facture ${change.invoice_number}.`));
    row = { ...row, ...change }; body = readInvoice(row.notes); message = say(lang, 'انحفظ التغيير.', 'Change saved.', 'Modification enregistrée.');
  }
  const customer = row.customer_id ? (await client.from('business_customers').select('id,name,phone,company').eq('user_id', userId).eq('id', row.customer_id).maybeSingle()).data as unknown as Customer | null : null, name = customer?.name ?? row.title ?? '', quote = body.quote!, until = day(quote.until, lang), total = cash(amountOf(row));
  const items = body.lines.map(line => `${line.name}: ${cash(line.quantity * line.price)}`).join('\n'), url = whatsappUrl(customer?.phone, say(lang, `السلام عليكم ${name}، هذا عرض السعر بمبلغ ${total}، ساري لين ${until}.\n${items}\nإذا يناسبكم خبرونا، وشكراً لكم.`, `Hello ${name}, here is our quote for ${total}, valid until ${until}.\n${items}\nLet us know if it suits you. Thank you.`, `Bonjour ${name}, voici notre devis de ${total}, valable jusqu’au ${until}.\n${items}\nDites-nous s’il vous convient. Merci.`)), act = (action: string, label: string, confirm?: string) => ({ label, action: { action, id, label, ...(confirm ? { confirm } : {}) } });
  return { title, message, blocks: [
    { kind: 'headline', label: name, value: total, detail: quoteState(row, context), share: quote.sent ? 0.67 : 0.33 },
    { kind: 'rows', title: say(lang, 'الأصناف', 'Items', 'Articles'), items: body.lines.map((line, index): PageRow => ({ id: String(index), title: line.name, detail: `${plain(line.quantity, lang, 3)} × ${cash(line.price)}`, value: cash(line.quantity * line.price) })) },
    { kind: 'buttons', items: [{ ...act('convert', say(lang, 'العميل وافق، حوّله فاتورة', 'Accepted: make it an invoice', 'Accepté : facturer'), say(lang, 'يصير فاتورة برقم جديد وموعد دفع بعد أسبوعين.', 'It becomes an invoice with a new number, due in two weeks.', 'Il devient une facture numérotée, à régler sous deux semaines.')), primary: quote.sent }, ...(url ? [{ label: say(lang, 'أرسله واتساب', 'Send on WhatsApp', 'Envoyer par WhatsApp'), primary: !quote.sent, url }] : []), ...(quote.sent ? [] : [act('sent', say(lang, 'علّمه مرسل', 'Mark as sent', 'Marquer envoyé'))])] },
    { kind: 'document', label: say(lang, 'شارك ملف PDF', 'Share as PDF', 'Partager en PDF'), file: `quote-${(row.invoice_number ?? '').replace(/[^\w-]/g, '') || 'sfm'}`, title, subtitle: name, note: body.notes || undefined, lines: [{ label: say(lang, 'ساري لين', 'Valid until', 'Valable jusqu’au'), value: until }, ...body.lines.map(line => ({ label: `${line.name} (${plain(line.quantity, lang, 3)} × ${cash(line.price)})`, value: cash(line.quantity * line.price) })), { label: say(lang, 'المجموع', 'Total', 'Total'), value: total, strong: true }] },
    { kind: 'form', method: 'POST', action: 'add-line', id, title: say(lang, 'أضف صنف', 'Add an item', 'Ajouter un article'), submit: say(lang, 'أضفه', 'Add', 'Ajouter'), fields: lineFields(currency, lang) },
    { kind: 'text', muted: true, body: say(lang, 'العرض ما ينحسب من مبيعاتك ولا من فلوسك عند العملاء إلا بعد ما يصير فاتورة.', 'A quote is not counted in sales or in what you are owed until it becomes an invoice.', 'Un devis ne compte ni dans les ventes ni dans les créances avant d’être facturé.') },
    { kind: 'buttons', items: [{ label: say(lang, 'احذف العرض', 'Delete quote', 'Supprimer'), action: { action: 'delete', id, label: say(lang, 'احذف', 'Delete', 'Supprimer'), destructive: true, confirm: say(lang, 'تحذف العرض؟ ما يرجع.', 'Delete this quote? This cannot be undone.', 'Supprimer ce devis ? Action irréversible.') } }] },
  ] };
}

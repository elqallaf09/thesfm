import { categories, statuses } from '@/app/charity-projects/_utils';
import { TEXT as CHARITY_PROJECT_TEXT } from '@/app/charity-projects/_text';
import { LEGACY_CHARITY_PREFIX, parseLegacyCharityRow, type LegacyCharityRow } from '@/app/charity/_data';
import { calculateKhums, type KhumsStatus } from '@/lib/khums';
import { MAJOR_CURRENCIES } from '@/lib/mobile/pageCurrencies';
import type { MobileScreen, PageBlock, PageField } from '@/lib/mobile/pageContract';
import { CURRENCY, DATE, day, invalid, money, monthName, notSaved, numberFrom, plain, say, unavailable, UUID, type PageContext, type PageLang, type PageOwner } from './context';

const today = () => new Date().toISOString().slice(0, 10);
const label = (key: string, lang: PageLang) => (CHARITY_PROJECT_TEXT[lang] as Record<string, string>)[key] ?? key;
const sum = (values: Array<number | string | null>) => values.reduce<number>((total, value) => total + (Number(value) || 0), 0);

function currencyField(lang: PageLang, value = 'KWD'): PageField {
  return { key: 'currency', type: 'choice', label: say(lang, 'العملة', 'Currency', 'Devise'), value, options: [...new Set([value, ...MAJOR_CURRENCIES])].map(code => ({ value: code, label: code })) };
}
function positive(context: PageContext, key: string) {
  const value = numberFrom(context.values[key]);
  if (value === null || value <= 0) throw invalid(context.lang, 'اكتب مبلغاً أكبر من صفر.', 'Enter an amount above zero.', 'Saisissez un montant supérieur à zéro.');
  return value;
}
function amountOrZero(context: PageContext, key: string) {
  const text = context.values[key]?.trim();
  const value = text ? numberFrom(text) : 0;
  if (value === null || value < 0) throw invalid(context.lang, 'تأكد من المبالغ، أرقام فقط.', 'Check the amounts: numbers only.', 'Vérifiez les montants : chiffres uniquement.');
  return value;
}
function currencyOf(context: PageContext) {
  const code = (context.values.currency ?? '').toUpperCase();
  if (!CURRENCY.test(code)) throw invalid(context.lang, 'اختر العملة.', 'Choose a currency.', 'Choisissez une devise.');
  return code;
}
function validDate(value: string | undefined) {
  return Boolean(value && DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value);
}
const totalsText = (rows: Array<{ amount: number | string | null; currency: string | null }>, lang: PageLang) => {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.currency || 'KWD', (totals.get(row.currency || 'KWD') ?? 0) + (Number(row.amount) || 0));
  return [...totals].map(([currency, total]) => money(total, currency, lang)).join(' · ');
};

type KhumsYear = {
  id: string; start_date: string; end_date: string; currency: string; marja_name: string | null;
  total_income: number; total_expenses: number; khums_due: number; imam_share: number; sayyid_share: number;
  imam_share_percent: number | null; sayyid_share_percent: number | null;
};
type KhumsPayment = { id: string; khums_year_id: string; amount: number; currency: string | null; payment_date: string; recipient: string | null; share_type: string };
const YEAR_COLUMNS = 'id,start_date,end_date,currency,marja_name,total_income,total_expenses,khums_due,imam_share,sayyid_share,imam_share_percent,sayyid_share_percent';

const khumsStatus = (status: KhumsStatus, lang: PageLang) => ({
  not_due: say(lang, 'ما عليك خمس', 'Nothing due', 'Rien à payer'), incomplete: say(lang, 'باقي عليك', 'Still due', 'Reste à payer'),
  complete: say(lang, 'مدفوع بالكامل', 'Paid in full', 'Entièrement payé'), overpaid: say(lang, 'دفعت أكثر من المطلوب', 'Paid more than due', 'Trop-perçu'),
})[status];

function khumsOf(year: KhumsYear, payments: KhumsPayment[]) {
  return calculateKhums({
    totalIncome: Number(year.total_income), totalExpenses: Number(year.total_expenses),
    imamSharePercent: Number(year.imam_share_percent ?? 0.5), sayyidSharePercent: Number(year.sayyid_share_percent ?? 0.5),
    paidAmount: sum(payments.filter(payment => payment.khums_year_id === year.id && (payment.currency || 'KWD') === year.currency).map(payment => payment.amount)),
  });
}

async function readYear(owner: PageOwner, id: string | null, lang: PageLang) {
  if (!id || !UUID.test(id)) throw invalid(lang, 'السنة غير موجودة.', 'That year does not exist.', 'Cette année n’existe pas.');
  const [year, payments] = await Promise.all([
    owner.client.from('khums_years').select(YEAR_COLUMNS).eq('id', id).eq('user_id', owner.userId).maybeSingle(),
    owner.client.from('khums_payments').select('id,khums_year_id,amount,currency,payment_date,recipient,share_type').eq('khums_year_id', id).eq('user_id', owner.userId).order('payment_date', { ascending: false }).limit(500),
  ]);
  if (year.error || payments.error) throw unavailable(lang);
  if (!year.data) throw invalid(lang, 'السنة غير موجودة.', 'That year does not exist.', 'Cette année n’existe pas.');
  return { year: year.data as unknown as KhumsYear, payments: payments.data as KhumsPayment[] };
}

export async function khumsPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context;
  const owner = await context.owner();
  let message: string | undefined;
  if (context.action === 'add-year') {
    if (!validDate(values.start_date) || !validDate(values.end_date)) throw invalid(lang, 'اختر بداية ونهاية السنة الخمسية.', 'Choose the start and end of the khums year.', 'Choisissez le début et la fin de l’année.');
    if (values.end_date < values.start_date) throw invalid(lang, 'نهاية السنة لازم تكون بعد بدايتها.', 'The end must be after the start.', 'La fin doit suivre le début.');
    const imam = values.imam_percent?.trim() ? numberFrom(values.imam_percent) : 50;
    if (imam === null || imam < 0 || imam > 100) throw invalid(lang, 'نسبة سهم الإمام بين 0 و100.', 'The Imam’s share is between 0 and 100.', 'La part de l’Imam est comprise entre 0 et 100.');
    const income = amountOrZero(context, 'income'), expenses = amountOrZero(context, 'expenses');
    const result = calculateKhums({ totalIncome: income, totalExpenses: expenses, imamSharePercent: imam / 100, sayyidSharePercent: 1 - imam / 100 });
    const saved = await owner.client.from('khums_years').insert({
      user_id: owner.userId, start_date: values.start_date, end_date: values.end_date, currency: currencyOf(context), marja_name: values.marja_name?.trim().slice(0, 120) || null,
      total_income: income, total_expenses: expenses, surplus: result.surplus, khums_due: result.khumsDue, imam_share: result.imamShare, sayyid_share: result.sayyidShare,
      imam_share_percent: imam / 100, sayyid_share_percent: 1 - imam / 100, status: result.status,
    }).select('id').single();
    if (saved.error || !saved.data) throw notSaved(lang);
    // The website builds a year from its entries, so the totals are stored as entries too.
    const entry = { user_id: owner.userId, khums_year_id: saved.data.id, category: 'other', currency: currencyOf(context), date: values.end_date };
    const rows = [
      { ...entry, type: 'income', amount: income, description: say(lang, 'مجموع الدخل', 'Total income', 'Revenu total') },
      { ...entry, type: 'expense', amount: expenses, description: say(lang, 'مجموع المصروفات', 'Total expenses', 'Dépenses totales') },
    ].filter(row => row.amount > 0);
    const entries = rows.length ? await owner.client.from('khums_entries').insert(rows) : { error: null };
    if (entries.error) {
      await owner.client.from('khums_years').delete().eq('id', saved.data.id).eq('user_id', owner.userId);
      throw notSaved(lang);
    }
    message = say(lang, 'انحسب الخمس وانحفظت السنة.', 'Khums calculated and the year saved.', 'Khoms calculé et année enregistrée.');
  }
  const [years, payments] = await Promise.all([
    owner.client.from('khums_years').select(YEAR_COLUMNS).eq('user_id', owner.userId).order('end_date', { ascending: false }).limit(60),
    owner.client.from('khums_payments').select('id,khums_year_id,amount,currency,payment_date,recipient,share_type').eq('user_id', owner.userId).limit(1000),
  ]);
  if (years.error || payments.error) throw unavailable(lang);
  const rows = years.data as unknown as KhumsYear[], paid = payments.data as KhumsPayment[];
  return {
    title: say(lang, 'الخمس', 'Khums', 'Khoms'), message,
    blocks: [
      { kind: 'text', body: say(lang, 'خُمس الفائض بعد مصروفات السنة، مقسوم بين سهم الإمام وسهم السادة. راجع مرجعك في التفاصيل.', 'One fifth of the surplus after the year’s expenses, split between the Imam’s and the Sadat’s shares. Check the details with your marja.', 'Un cinquième de l’excédent annuel, réparti entre la part de l’Imam et celle des Sadat. Vérifiez auprès de votre marja.') },
      { kind: 'rows', title: say(lang, 'السنوات الخمسية', 'Khums years', 'Années de khoms'), empty: say(lang, 'ما سجلت سنة خمسية. ابدأ من النموذج تحت.', 'No khums year yet. Start with the form below.', 'Aucune année. Commencez avec le formulaire ci-dessous.'), items: rows.map(year => {
        const result = khumsOf(year, paid);
        return { id: year.id, title: say(lang, `تنتهي ${day(year.end_date, lang)}`, `Ends ${day(year.end_date, lang)}`, `Fin le ${day(year.end_date, lang)}`), detail: khumsStatus(result.status, lang), value: money(result.remainingBalance, year.currency, lang), valueDetail: say(lang, 'الباقي', 'Remaining', 'Reste'), link: { page: 'khums-year', params: { id: year.id } } };
      }) },
      { kind: 'form', method: 'POST', action: 'add-year', title: say(lang, 'سنة جديدة', 'New year', 'Nouvelle année'), submit: say(lang, 'احسب واحفظ', 'Calculate and save', 'Calculer et enregistrer'), fields: [
        { key: 'start_date', type: 'date', required: true, label: say(lang, 'بداية السنة', 'Year starts', 'Début') },
        { key: 'end_date', type: 'date', required: true, label: say(lang, 'نهاية السنة', 'Year ends', 'Fin'), value: today() },
        { key: 'income', type: 'number', required: true, label: say(lang, 'مجموع الدخل', 'Total income', 'Revenu total') },
        { key: 'expenses', type: 'number', required: true, label: say(lang, 'مجموع مصروفات المعيشة', 'Total living expenses', 'Dépenses courantes') },
        currencyField(lang),
        { key: 'imam_percent', type: 'number', label: say(lang, 'سهم الإمام من الخمس %', 'Imam’s share of khums %', 'Part de l’Imam %'), value: '50' },
        { key: 'marja_name', type: 'text', label: say(lang, 'المرجع (اختياري)', 'Marja (optional)', 'Marja (facultatif)') },
      ] },
    ],
  };
}

export async function khumsYearPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context;
  const owner = await context.owner(), id = context.params.get('id');
  let { year, payments } = await readYear(owner, id, lang);
  let message: string | undefined;
  if (context.action) {
    if (context.action === 'add-payment') {
      const amount = positive(context, 'amount');
      if (!validDate(values.payment_date)) throw invalid(lang, 'اختر تاريخ الدفعة.', 'Choose the payment date.', 'Choisissez la date du paiement.');
      const share = ['imam', 'sayyid'].includes(values.share_type) ? values.share_type : 'unspecified';
      const saved = await owner.client.from('khums_payments').insert({ user_id: owner.userId, khums_year_id: year.id, amount, currency: year.currency, payment_date: values.payment_date, recipient: values.recipient?.trim().slice(0, 160) || null, share_type: share });
      if (saved.error) throw notSaved(lang);
      message = say(lang, 'انحفظت الدفعة.', 'Payment saved.', 'Paiement enregistré.');
    } else if (context.action === 'delete-payment' && context.id && UUID.test(context.id)) {
      const removed = await owner.client.from('khums_payments').delete().eq('id', context.id).eq('khums_year_id', year.id).eq('user_id', owner.userId);
      if (removed.error) throw notSaved(lang);
      message = say(lang, 'انحذفت الدفعة.', 'Payment deleted.', 'Paiement supprimé.');
    } else throw invalid(lang, 'العملية غير معروفة.', 'Unknown action.', 'Action inconnue.');
    ({ year, payments } = await readYear(owner, id, lang));
    const updated = await owner.client.from('khums_years').update({ status: khumsOf(year, payments).status, updated_at: new Date().toISOString() }).eq('id', year.id).eq('user_id', owner.userId);
    if (updated.error) throw unavailable(lang);
  }
  const result = khumsOf(year, payments);
  const share = { imam: say(lang, 'سهم الإمام', 'Imam’s share', 'Part de l’Imam'), sayyid: say(lang, 'سهم السادة', 'Sadat’s share', 'Part des Sadat'), unspecified: say(lang, 'غير محدد', 'Not specified', 'Non précisé') } as Record<string, string>;
  return {
    title: say(lang, 'السنة الخمسية', 'Khums year', 'Année de khoms'), message,
    blocks: [
      { kind: 'headline', label: say(lang, 'الباقي من الخمس', 'Khums remaining', 'Khoms restant'), value: money(result.remainingBalance, year.currency, lang), detail: khumsStatus(result.status, lang), share: result.khumsDue > 0 ? Math.min(1, result.paidAmount / result.khumsDue) : undefined },
      { kind: 'figures', note: say(lang, `من ${day(year.start_date, lang)} إلى ${day(year.end_date, lang)}`, `${day(year.start_date, lang)} to ${day(year.end_date, lang)}`, `Du ${day(year.start_date, lang)} au ${day(year.end_date, lang)}`), items: [
        { label: say(lang, 'الدخل', 'Income', 'Revenus'), value: money(result.totalIncome, year.currency, lang) }, { label: say(lang, 'المصروفات', 'Expenses', 'Dépenses'), value: money(result.totalExpenses, year.currency, lang) },
        { label: say(lang, 'الفائض', 'Surplus', 'Excédent'), value: money(result.surplus, year.currency, lang) }, { label: say(lang, 'الخمس', 'Khums', 'Khoms'), value: money(result.khumsDue, year.currency, lang) },
        { label: share.imam, value: money(result.imamShare, year.currency, lang) }, { label: share.sayyid, value: money(result.sayyidShare, year.currency, lang) },
      ] },
      { kind: 'rows', title: say(lang, 'الدفعات', 'Payments', 'Paiements'), empty: say(lang, 'ما فيه دفعات.', 'No payments.', 'Aucun paiement.'), items: payments.map(payment => ({
        id: payment.id, title: payment.recipient || share[payment.share_type] || share.unspecified, detail: day(payment.payment_date, lang), value: money(Number(payment.amount), payment.currency || year.currency, lang),
        actions: [{ action: 'delete-payment', id: payment.id, label: say(lang, 'حذف', 'Delete', 'Supprimer'), destructive: true, confirm: say(lang, 'تحذف هذي الدفعة؟', 'Delete this payment?', 'Supprimer ce paiement ?') }],
      })) },
      { kind: 'form', method: 'POST', action: 'add-payment', title: say(lang, 'سجّل دفعة', 'Record a payment', 'Enregistrer un paiement'), submit: say(lang, 'احفظ الدفعة', 'Save payment', 'Enregistrer'), fields: [
        { key: 'amount', type: 'number', required: true, label: say(lang, `المبلغ (${year.currency})`, `Amount (${year.currency})`, `Montant (${year.currency})`) },
        { key: 'payment_date', type: 'date', required: true, label: say(lang, 'التاريخ', 'Date', 'Date'), value: today() },
        { key: 'share_type', type: 'choice', label: say(lang, 'السهم', 'Share', 'Part'), value: 'imam', options: Object.entries(share).map(([value, text]) => ({ value, label: text })) },
        { key: 'recipient', type: 'text', label: say(lang, 'المستلم (اختياري)', 'Recipient (optional)', 'Bénéficiaire (facultatif)') },
      ] },
    ],
  };
}

export async function charityPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context;
  const owner = await context.owner();
  let message: string | undefined;
  if (context.action === 'add-donation') {
    const amount = positive(context, 'amount'), name = values.name?.trim().slice(0, 120), month = values.month ?? '';
    if (!name) throw invalid(lang, 'اكتب لمن الصدقة.', 'Say who the donation is for.', 'Indiquez le bénéficiaire du don.');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw invalid(lang, 'اختر الشهر.', 'Choose the month.', 'Choisissez le mois.');
    const saved = await owner.client.from('expense_items').insert({ user_id: owner.userId, name: `${LEGACY_CHARITY_PREFIX}:${month}:${name}`, amount });
    if (saved.error) throw notSaved(lang);
    message = say(lang, 'انحفظت الصدقة وانضافت لمصروفاتك.', 'Donation saved and added to your expenses.', 'Don enregistré et ajouté à vos dépenses.');
  } else if (context.action === 'delete-donation' && context.id) {
    const removed = await owner.client.from('expense_items').delete().eq('id', context.id).eq('user_id', owner.userId).like('name', `${LEGACY_CHARITY_PREFIX}:%`);
    if (removed.error) throw notSaved(lang);
    message = say(lang, 'انحذفت الصدقة.', 'Donation deleted.', 'Don supprimé.');
  }
  const [donations, projectDonations, projects] = await Promise.all([
    owner.client.from('expense_items').select('id,user_id,name,amount,currency,created_at').eq('user_id', owner.userId).like('name', `${LEGACY_CHARITY_PREFIX}:%`).order('created_at', { ascending: false }).limit(1000),
    owner.client.from('charity_project_donations').select('amount,currency,donation_date').eq('user_id', owner.userId).limit(1000),
    owner.client.from('charity_projects').select('id', { count: 'exact', head: true }).eq('user_id', owner.userId),
  ]);
  if (donations.error || projectDonations.error || projects.error) throw unavailable(lang);
  const rows = (donations.data as Array<LegacyCharityRow & { currency: string | null }>).map(row => ({ ...parseLegacyCharityRow(row, say(lang, 'صدقة', 'Donation', 'Don')), currency: row.currency }));
  const year = String(new Date().getUTCFullYear());
  const thisYear = [...rows.filter(row => row.month.startsWith(year)), ...(projectDonations.data ?? []).filter(row => String(row.donation_date).startsWith(year))];
  return {
    title: say(lang, 'الصدقات', 'Charity', 'Dons'), message,
    blocks: [
      { kind: 'headline', label: say(lang, `تبرعاتك في ${year}`, `Your giving in ${year}`, `Vos dons en ${year}`), value: totalsText(thisYear, lang) || plain(0, lang), detail: say(lang, 'صدقاتك وتبرعات مشاريعك', 'Donations and project contributions', 'Dons et contributions aux projets') },
      { kind: 'rows', items: [{ id: 'projects', title: say(lang, 'المشاريع الخيرية', 'Charity projects', 'Projets caritatifs'), value: plain(projects.count ?? 0, lang, 0), link: { page: 'charity-projects' } }] },
      { kind: 'rows', title: say(lang, 'الصدقات', 'Donations', 'Dons'), empty: say(lang, 'ما سجلت صدقات.', 'No donations recorded.', 'Aucun don enregistré.'), items: rows.slice(0, 100).map(row => ({
        id: row.id, title: row.name, detail: monthName(`${row.month}-01`, lang), value: money(row.amount, row.currency || 'KWD', lang),
        actions: [{ action: 'delete-donation', id: row.id, label: say(lang, 'حذف', 'Delete', 'Supprimer'), destructive: true, confirm: say(lang, 'تحذف هذي الصدقة من سجلاتك ومصروفاتك؟', 'Delete this donation from your records and expenses?', 'Supprimer ce don de vos données et dépenses ?') }],
      })) },
      { kind: 'form', method: 'POST', action: 'add-donation', title: say(lang, 'سجّل صدقة', 'Record a donation', 'Enregistrer un don'), submit: say(lang, 'احفظ الصدقة', 'Save donation', 'Enregistrer'), fields: [
        { key: 'name', type: 'text', required: true, label: say(lang, 'لمن؟', 'For whom?', 'Pour qui ?') },
        { key: 'amount', type: 'number', required: true, label: say(lang, 'المبلغ (د.ك)', 'Amount (KWD)', 'Montant (KWD)') },
        { key: 'month', type: 'month', required: true, label: say(lang, 'الشهر', 'Month', 'Mois'), value: today().slice(0, 7) },
      ] },
    ],
  };
}

type Project = { id: string; organization_id: string | null; name: string; category: string; status: string; target_amount: number | null; collected_amount: number | null; currency: string | null; start_date: string | null; end_date: string | null; organization_name: string | null; notes: string | null };
const PROJECT_COLUMNS = 'id,organization_id,name,category,status,target_amount,collected_amount,currency,start_date,end_date,organization_name,notes';
const share = (project: Project) => Number(project.target_amount) > 0 ? Math.min(1, Number(project.collected_amount ?? 0) / Number(project.target_amount)) : undefined;

export async function charityProjectsPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context;
  const owner = await context.owner();
  let message: string | undefined;
  if (context.action === 'add-project') {
    const name = values.name?.trim().slice(0, 160);
    if (!name) throw invalid(lang, 'اكتب اسم المشروع.', 'Enter the project name.', 'Saisissez le nom du projet.');
    if (!(categories as string[]).includes(values.category)) throw invalid(lang, 'اختر الفئة.', 'Choose a category.', 'Choisissez une catégorie.');
    if (values.end_date && !validDate(values.end_date)) throw invalid(lang, 'تأكد من تاريخ النهاية.', 'Check the end date.', 'Vérifiez la date de fin.');
    const saved = await owner.client.from('charity_projects').insert({
      user_id: owner.userId, name, category: values.category, status: 'fundraising', target_amount: amountOrZero(context, 'target_amount'), collected_amount: 0, currency: currencyOf(context),
      start_date: today(), end_date: values.end_date || null, organization_name: values.organization_name?.trim().slice(0, 160) || null, notes: values.notes?.trim().slice(0, 1000) || null,
    });
    if (saved.error) throw notSaved(lang);
    message = say(lang, 'انحفظ المشروع.', 'Project saved.', 'Projet enregistré.');
  }
  const result = await owner.client.from('charity_projects').select(PROJECT_COLUMNS).eq('user_id', owner.userId).order('created_at', { ascending: false }).limit(200);
  if (result.error) throw unavailable(lang);
  const projects = result.data as unknown as Project[];
  return {
    title: say(lang, 'المشاريع الخيرية', 'Charity projects', 'Projets caritatifs'), message,
    blocks: [
      { kind: 'rows', empty: say(lang, 'ما فيه مشاريع. أضف أول مشروع من تحت.', 'No projects. Add the first below.', 'Aucun projet. Ajoutez le premier ci-dessous.'), items: projects.map(project => {
        const done = share(project);
        return { id: project.id, title: project.name, detail: `${label(project.category, lang)} · ${label(project.status, lang)}`, value: money(Number(project.collected_amount ?? 0), project.currency || 'KWD', lang), valueDetail: done === undefined ? undefined : `${plain(done * 100, lang, 0)}%`, link: { page: 'charity-project', params: { id: project.id } } };
      }) },
      { kind: 'form', method: 'POST', action: 'add-project', title: say(lang, 'مشروع جديد', 'New project', 'Nouveau projet'), submit: say(lang, 'احفظ المشروع', 'Save project', 'Enregistrer'), fields: [
        { key: 'name', type: 'text', required: true, label: say(lang, 'اسم المشروع', 'Project name', 'Nom du projet') },
        { key: 'category', type: 'choice', required: true, label: say(lang, 'الفئة', 'Category', 'Catégorie'), value: 'ongoing', options: categories.map(value => ({ value, label: label(value, lang) })) },
        { key: 'target_amount', type: 'number', label: say(lang, 'المبلغ المستهدف', 'Target amount', 'Montant visé') }, currencyField(lang),
        { key: 'end_date', type: 'date', label: say(lang, 'تاريخ النهاية (اختياري)', 'End date (optional)', 'Date de fin (facultatif)') },
        { key: 'organization_name', type: 'text', label: say(lang, 'الجهة (اختياري)', 'Organisation (optional)', 'Organisme (facultatif)') },
        { key: 'notes', type: 'multiline', label: say(lang, 'ملاحظات', 'Notes', 'Notes') },
      ] },
    ],
  };
}

async function readProject(context: PageContext, owner: PageOwner) {
  const id = context.params.get('id') ?? '', missing = () => invalid(context.lang, 'المشروع غير موجود.', 'That project does not exist.', 'Ce projet n’existe pas.');
  if (!UUID.test(id)) throw missing();
  const result = await owner.client.from('charity_projects').select(PROJECT_COLUMNS).eq('id', id).eq('user_id', owner.userId).maybeSingle();
  if (result.error) throw unavailable(context.lang);
  if (!result.data) throw missing();
  return result.data as unknown as Project;
}

export async function charityProjectPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context;
  const owner = await context.owner();
  let project = await readProject(context, owner), message: string | undefined;
  if (context.action === 'donate') {
    const amount = positive(context, 'amount'), currency = project.currency || 'KWD', before = project.collected_amount;
    const saved = await owner.client.from('charity_project_donations').insert({ user_id: owner.userId, project_id: project.id, organization_id: project.organization_id, amount, currency, donation_date: today(), donation_type: project.category }).select('id').single();
    if (saved.error || !saved.data) throw notSaved(lang);
    // Only the total that was read may be replaced, so two donations at once cannot lose one.
    const update = owner.client.from('charity_projects').update({ collected_amount: Number(before ?? 0) + amount }).eq('id', project.id).eq('user_id', owner.userId);
    const updated = await (before === null ? update.is('collected_amount', null) : update.eq('collected_amount', before)).select('id');
    if (updated.error || !updated.data?.length) {
      await owner.client.from('charity_project_donations').delete().eq('id', saved.data.id).eq('user_id', owner.userId);
      throw notSaved(lang);
    }
    message = say(lang, 'انضاف التبرع.', 'Donation added.', 'Don ajouté.');
  } else if (context.action === 'set-status') {
    if (!(statuses as string[]).includes(values.status)) throw invalid(lang, 'اختر الحالة.', 'Choose a status.', 'Choisissez un statut.');
    const updated = await owner.client.from('charity_projects').update({ status: values.status }).eq('id', project.id).eq('user_id', owner.userId);
    if (updated.error) throw notSaved(lang);
    message = say(lang, 'تحدثت الحالة.', 'Status updated.', 'Statut mis à jour.');
  }
  if (context.action) project = await readProject(context, owner);
  const donations = await owner.client.from('charity_project_donations').select('id,amount,currency,donation_date').eq('project_id', project.id).eq('user_id', owner.userId).order('donation_date', { ascending: false }).limit(200);
  if (donations.error) throw unavailable(lang);
  const currency = project.currency || 'KWD', target = Number(project.target_amount ?? 0);
  const about: PageBlock[] = project.notes ? [{ kind: 'text', body: project.notes }] : [];
  return {
    title: project.name, message,
    blocks: [
      { kind: 'headline', label: say(lang, 'المجموع', 'Raised', 'Collecté'), value: money(Number(project.collected_amount ?? 0), currency, lang), detail: target > 0 ? say(lang, `من ${money(target, currency, lang)}`, `Of ${money(target, currency, lang)}`, `Sur ${money(target, currency, lang)}`) : undefined, share: share(project) },
      { kind: 'figures', items: [
        { label: say(lang, 'الفئة', 'Category', 'Catégorie'), value: label(project.category, lang) }, { label: say(lang, 'الحالة', 'Status', 'Statut'), value: label(project.status, lang) },
        ...(project.organization_name ? [{ label: say(lang, 'الجهة', 'Organisation', 'Organisme'), value: project.organization_name }] : []), ...(project.end_date ? [{ label: say(lang, 'النهاية', 'Ends', 'Fin'), value: day(project.end_date, lang) }] : []),
      ] },
      ...about,
      { kind: 'form', method: 'POST', action: 'donate', title: say(lang, 'أضف تبرع', 'Add a donation', 'Ajouter un don'), submit: say(lang, 'أضف التبرع', 'Add donation', 'Ajouter'), fields: [{ key: 'amount', type: 'number', required: true, label: say(lang, `المبلغ (${currency})`, `Amount (${currency})`, `Montant (${currency})`) }] },
      { kind: 'rows', title: say(lang, 'التبرعات', 'Donations', 'Dons'), empty: say(lang, 'ما فيه تبرعات.', 'No donations.', 'Aucun don.'), items: (donations.data ?? []).map(row => ({ id: row.id, title: day(row.donation_date, lang), value: money(Number(row.amount), row.currency || currency, lang) })) },
      { kind: 'form', method: 'POST', action: 'set-status', title: say(lang, 'حالة المشروع', 'Project status', 'Statut du projet'), submit: say(lang, 'حدّث الحالة', 'Update status', 'Mettre à jour'), fields: [{ key: 'status', type: 'choice', label: say(lang, 'الحالة', 'Status', 'Statut'), value: project.status, options: statuses.map(value => ({ value, label: label(value, lang) })) }] },
    ],
  };
}

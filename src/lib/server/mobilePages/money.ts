import { rowCurrency } from '@/lib/dashboard/executiveOverview';
import type { FinancialRow } from '@/lib/dashboard/financialMetrics';
import { addDays, addMonths, balanceAhead, byCategory, coming, kuwaitDay, moneyPlan, monthReview, readExpense, readLimits, SPENDING, spending, suggestedLimits, type Coming, type MoneyRows, type Spending } from '@/lib/finance/moneyPlan';
import { formatDate, normalizeDigits } from '@/lib/locale';
import type { MobileScreen, PageBlock, PageRow } from '@/lib/mobile/pageContract';
import { invalid, money, notSaved, numberFrom, plain, say, unavailable, type PageContext, type PageLang } from './context';

const NAMES: Record<Spending, [string, string, string]> = {
  food: ['مطاعم وكافيهات', 'Eating out', 'Restaurants'], groceries: ['بقالة', 'Groceries', 'Courses'], transport: ['سيارة ومواصلات', 'Transport', 'Transport'], shopping: ['تسوق', 'Shopping', 'Shopping'],
  utilities: ['فواتير', 'Bills', 'Factures'], housing: ['سكن', 'Housing', 'Logement'], health: ['صحة', 'Health', 'Santé'], education: ['تعليم', 'Education', 'Éducation'],
  entertainment: ['ترفيه', 'Entertainment', 'Loisirs'], subscriptions: ['اشتراكات', 'Subscriptions', 'Abonnements'], debt: ['أقساط', 'Instalments', 'Mensualités'], other: ['غيرها', 'Other', 'Autres'],
};
export const nameOf = (category: Spending, lang: PageLang) => say(lang, ...NAMES[category]);
export const shortDay = (value: string, lang: PageLang) => formatDate(value, lang, { month: 'long', day: 'numeric' });
const shortMonth = (value: string, lang: PageLang) => formatDate(`${value}-01`, lang, { month: 'long' });
const signed = (value: number, currency: string, lang: PageLang) => `${value > 0 ? '+' : ''}${money(value, currency, lang)}`;
const LIMIT_NEAR = 0.8;

type Loaded = { rows: MoneyRows; currency: string; prefs: Record<string, unknown> };
export async function load(context: PageContext): Promise<Loaded> {
  const { client, userId } = await context.owner();
  const read = (table: string) => client.from(table).select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(1000);
  const [income, expenses, debts, profile] = await Promise.all([read('monthly_income_sources'), read('expense_items'), read('debts'), client.from('profiles').select('default_currency,preferred_currency,currency,dashboard_prefs').eq('id', userId).maybeSingle()]);
  if (income.error || expenses.error || debts.error || profile.error) throw unavailable(context.lang);
  const found = (profile.data ?? {}) as FinancialRow, prefs = found.dashboard_prefs;
  return {
    rows: { income: (income.data ?? []) as FinancialRow[], expenses: (expenses.data ?? []) as FinancialRow[], debts: (debts.data ?? []) as FinancialRow[] },
    currency: rowCurrency(found, ['default_currency', 'preferred_currency', 'currency']) ?? 'KWD',
    prefs: prefs && typeof prefs === 'object' && !Array.isArray(prefs) ? prefs as Record<string, unknown> : {},
  };
}

const quick = (lang: PageLang, value?: string): PageBlock => ({ kind: 'quick', page: 'expense-add', param: 'text', clear: ['category', 'amounts'], scan: 'amounts', value, placeholder: say(lang, 'اكتب أو قول: قهوة 2.750', 'Type or say: coffee 2.750', 'Écrivez ou dites : café 2.750'), submit: say(lang, 'سجّل', 'Record', 'Noter') });
const comingRow = (item: Coming, currency: string, lang: PageLang): PageRow => ({ id: item.id, title: item.name || nameOf(item.kind === 'debt' ? 'debt' : 'subscriptions', lang), detail: shortDay(item.day, lang), value: money(item.amount, currency, lang), icon: item.kind === 'debt' ? 'debt' : 'subscriptions' });

type LimitState = { category: Spending; limit: number; spent: number };
function limitStates({ rows, currency, prefs }: Loaded, now = new Date()): LimitState[] {
  const today = kuwaitDay(now), spent = byCategory(spending(rows, currency, `${today.slice(0, 7)}-01`, today, now)), limits = readLimits(prefs);
  return SPENDING.flatMap(category => limits[category] ? [{ category, limit: limits[category]!, spent: spent.get(category) ?? 0 }] : []);
}
function limitWords(state: LimitState, currency: string, lang: PageLang): { title: string; detail: string } {
  const name = nameOf(state.category, lang), rest = state.limit - state.spent;
  return rest < 0
    ? { title: say(lang, `${name}: تعدت ميزانيتها`, `${name}: over budget`, `${name} : budget dépassé`), detail: say(lang, `زادت ${money(-rest, currency, lang)} عن الحد`, `${money(-rest, currency, lang)} over the limit`, `${money(-rest, currency, lang)} au-dessus du plafond`) }
    : { title: say(lang, `${name}: وصلت ${plain(state.spent / state.limit * 100, lang, 0)}%`, `${name}: ${plain(state.spent / state.limit * 100, lang, 0)}% used`, `${name} : ${plain(state.spent / state.limit * 100, lang, 0)}% utilisé`), detail: say(lang, `باقي ${money(rest, currency, lang)} لآخر الشهر`, `${money(rest, currency, lang)} left this month`, `Reste ${money(rest, currency, lang)} ce mois-ci`) };
}

export async function financeTodayPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, loaded = await load(context), { rows, currency } = loaded, now = new Date(), plan = moneyPlan(rows, currency, now), cash = (value: number) => money(value, currency, lang);
  const week = Array.from({ length: 7 }, (_, index) => addDays(plan.today, index - 6)), spent = spending(rows, currency, week[0], plan.today, now);
  const daily = week.map(day => ({ day, total: spent.filter(item => item.day === day).reduce((sum, item) => sum + item.amount, 0) })), most = Math.max(...daily.map(item => item.total));
  const near = limitStates(loaded, now).filter(state => state.spent >= state.limit * LIMIT_NEAR).sort((left, right) => right.spent / right.limit - left.spent / left.limit).slice(0, 3);
  const ahead = coming(rows, currency, plan.today, addDays(plan.today, 30)).slice(0, 3), days = plain(plan.daysLeft, lang, 0), short = plan.left - plan.due;
  const until = plan.payday ? say(lang, `الراتب بعد ${days} يوم`, `Payday is in ${days} days`, `Paie dans ${days} jours`) : say(lang, `باقي ${days} يوم على آخر الشهر`, `${days} days left this month`, `Encore ${days} jours ce mois-ci`);
  const hero: Extract<PageBlock, { kind: 'hero' }> = plan.income > 0 ? {
    kind: 'hero', label: say(lang, 'تقدر تصرف باليوم', 'You can spend per day', 'Vous pouvez dépenser par jour'), value: cash(plan.daily), share: Math.min(1, plan.spent / plan.income),
    detail: short < 0 ? say(lang, `ناقصك ${cash(-short)} عشان تغطي اللي عليك. ${until}.`, `You are ${cash(-short)} short of what is due. ${until}.`, `Il manque ${cash(-short)} pour ce qui est dû. ${until}.`) : say(lang, `${until}، وبعد ما نحسب اللي عليك.`, `${until}, after what is due.`, `${until}, après les échéances.`),
    stats: [{ label: say(lang, 'باقي معاك', 'Left', 'Reste'), value: cash(plan.left) }, { label: say(lang, 'عليك', 'Due', 'À payer'), value: cash(plan.due) }, { label: say(lang, 'صرفت', 'Spent', 'Dépensé'), value: cash(plan.spent) }],
  } : { kind: 'hero', label: say(lang, 'صرفت هالشهر', 'Spent this month', 'Dépensé ce mois-ci'), value: cash(plan.spent), detail: say(lang, 'أضف راتبك عشان نحسب لك كم تقدر تصرف باليوم.', 'Add your salary to see what you can spend each day.', 'Ajoutez votre salaire pour voir votre budget quotidien.') };
  const blocks: PageBlock[] = [hero];
  if (plan.income <= 0) blocks.push({ kind: 'buttons', items: [{ label: say(lang, 'أضف دخلك', 'Add income', 'Ajouter un revenu'), primary: true, link: { page: 'resource', params: { id: 'income' } } }] });
  else if (!plan.expensesSeen) blocks.push({ kind: 'text', warning: true, title: say(lang, `ما سجلت أي مصروف من ${shortDay(plan.from, lang)}.`, `No spending recorded since ${shortDay(plan.from, lang)}.`, `Aucune dépense notée depuis le ${shortDay(plan.from, lang)}.`), body: say(lang, 'الرقم فوق ما يكون دقيق إلا إذا سجلت مصاريفك.', 'The figure above is only right when your spending is recorded.', 'Le montant ci-dessus n’est juste que si vos dépenses sont notées.') });
  blocks.push(quick(lang));
  if (ahead.length) blocks.push({ kind: 'rows', title: say(lang, 'عليك قريب', 'Due soon', 'Bientôt dû'), items: ahead.map(item => comingRow(item, currency, lang)) });
  if (most > 0) blocks.push({ kind: 'columns', title: say(lang, 'صرفك هالأسبوع', 'Spending this week', 'Dépenses de la semaine'), items: daily.map((item, index) => ({ label: index === 6 ? say(lang, 'اليوم', 'Today', 'Auj.') : formatDate(item.day, lang, { weekday: 'short' }), value: plain(item.total, lang, 1), shares: [item.total / most] })) });
  if (near.length) blocks.push({ kind: 'rows', title: say(lang, 'يحتاج انتباهك', 'Needs your attention', 'À vérifier'), items: near.map(state => ({ id: state.category, ...limitWords(state, currency, lang), icon: state.category, tone: state.spent > state.limit ? 'fall' as const : undefined, link: { page: 'budget' } })) });
  blocks.push({ kind: 'tiles', title: say(lang, 'أموالك', 'Your money', 'Votre argent'), items: [
    { label: say(lang, 'الميزانية', 'Budget', 'Budget'), icon: 'target', link: { page: 'budget' } }, { label: say(lang, 'وين راحت فلوسك؟', 'Where did it go?', 'Où est-il passé ?'), icon: 'bars', link: { page: 'spending' } },
    { label: say(lang, 'الجاي عليك', 'What is ahead', 'À venir'), icon: 'calendar', link: { page: 'ahead' } }, { label: say(lang, 'كل المصاريف', 'All expenses', 'Toutes les dépenses'), icon: 'shopping', link: { page: 'resource', params: { id: 'expenses' } } },
    { label: say(lang, 'خطة الهدف', 'Goal plan', 'Plan d’objectif'), icon: 'check', link: { page: 'goal' } }, { label: say(lang, 'ملخص سنتك', 'Your year', 'Votre année'), icon: 'spark', link: { page: 'year' } },
  ] });
  return { title: say(lang, 'اليوم', 'Today', 'Aujourd’hui'), add: { label: say(lang, 'مصروف جديد', 'New expense', 'Nouvelle dépense'), link: { page: 'expense-add' } }, widget: { title: hero.label, value: hero.value, detail: plan.income > 0 ? until : undefined }, blocks };
}

const CHOICES: Spending[] = ['food', 'groceries', 'transport', 'shopping', 'utilities', 'housing', 'health', 'other'];
export async function expenseAddPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, values } = context, title = say(lang, 'مصروف جديد', 'New expense', 'Nouvelle dépense');
  if (context.action === 'save') {
    const { client, userId } = await context.owner(), loaded = await load(context), amount = numberFrom(values.amount), name = values.name?.trim().slice(0, 120), category = SPENDING.find(item => item === values.category) ?? 'other', date = values.date || kuwaitDay();
    if (!name) throw invalid(lang, 'اكتب اسم المصروف.', 'Name the expense.', 'Nommez la dépense.');
    if (amount === null || amount <= 0 || amount > 1e9) throw invalid(lang, 'اكتب مبلغ أكبر من صفر.', 'Enter an amount above zero.', 'Saisissez un montant supérieur à zéro.');
    if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date) || date > kuwaitDay()) throw invalid(lang, 'اختر تاريخ اليوم أو قبله.', 'Choose today or an earlier date.', 'Choisissez aujourd’hui ou une date passée.');
    const { data, error } = await client.from('expense_items').insert({ user_id: userId, name, amount, category, currency: loaded.currency, date, source: 'mobile_quick' }).select('id');
    if (error || !data?.length) throw notSaved(lang);
    const state = limitStates({ ...loaded, rows: { ...loaded.rows, expenses: [{ id: 'new', name, amount, category, currency: loaded.currency, date }, ...loaded.rows.expenses] } }).find(item => item.category === category), cash = money(amount, loaded.currency, lang);
    // A limit that is close is worth staying for. Otherwise the page closes by itself.
    if (state && date.slice(0, 7) === kuwaitDay().slice(0, 7) && state.spent >= state.limit * LIMIT_NEAR) return {
      title, message: say(lang, `انحفظ: ${name} ${cash}`, `Saved: ${name} ${cash}`, `Enregistré : ${name} ${cash}`),
      blocks: [{ kind: 'text', warning: true, ...(words => ({ title: `${words.title}.`, body: words.detail }))(limitWords(state, loaded.currency, lang)) }, quick(lang, ''), { kind: 'buttons', items: [{ label: say(lang, 'شوف الميزانية', 'See the budget', 'Voir le budget'), primary: true, link: { page: 'budget' } }] }],
    };
    return { title, done: true, blocks: [{ kind: 'text', body: say(lang, `انحفظ: ${name} ${cash}`, `Saved: ${name} ${cash}`, `Enregistré : ${name} ${cash}`) }] };
  }
  const { rows, currency } = await load(context), text = normalizeDigits(params.get('text') ?? '').slice(0, 200), heard = readExpense(text), category = SPENDING.find(item => item === params.get('category')) ?? heard.category;
  // Amounts read from a photographed receipt, largest first. The reader picks another when the guess is wrong.
  const amounts = [...new Set((params.get('amounts') ?? '').split(',').map(numberFrom).filter((value): value is number => value !== null && value > 0 && value <= 1e9))].slice(0, 4), lines = amounts.map(value => ({ value: `${heard.name} ${value}`.trim(), label: money(value, currency, lang) }));
  const seen = new Set<string>(), repeats = spending(rows, currency, addDays(kuwaitDay(), -60), kuwaitDay()).filter(item => item.category !== 'debt' && item.category !== 'subscriptions' && item.name && !seen.has(item.name) && seen.add(item.name)).slice(0, 3);
  return { title, blocks: [
    quick(lang, text),
    ...(lines.length > 1 ? [{ kind: 'text' as const, body: say(lang, 'قرينا هذي المبالغ من الفاتورة. إذا المبلغ غلط، اختر الصح.', 'These amounts were read from the receipt. Pick another if the total is wrong.', 'Montants lus sur le reçu. Choisissez-en un autre si le total est faux.') }, { kind: 'chips' as const, param: 'text', value: lines.find((_, index) => amounts[index] === heard.amount)?.value ?? '', options: lines }] : []),
    ...(text && heard.amount === null ? [{ kind: 'text' as const, warning: true, body: say(lang, 'ما لقينا المبلغ في كلامك. اكتبه تحت.', 'No amount was found. Enter it below.', 'Aucun montant trouvé. Saisissez-le ci-dessous.') }] : []),
    { kind: 'form', method: 'POST', action: 'save', submit: say(lang, 'احفظ المصروف', 'Save expense', 'Enregistrer'), fields: [
      { key: 'amount', type: 'number', required: true, label: say(lang, `المبلغ (${currency})`, `Amount (${currency})`, `Montant (${currency})`), value: heard.amount === null ? '' : String(heard.amount) },
      { key: 'name', type: 'text', required: true, label: say(lang, 'على شنو؟', 'What for?', 'Pour quoi ?'), value: heard.name || (text ? nameOf(category, lang) : '') },
      { key: 'date', type: 'date', label: say(lang, 'التاريخ', 'Date', 'Date'), value: kuwaitDay() },
      { key: 'category', type: 'choice', label: say(lang, 'التصنيف', 'Category', 'Catégorie'), value: category, options: (CHOICES.includes(category) ? CHOICES : [...CHOICES, category]).map(value => ({ value, label: nameOf(value, lang), icon: value })) },
    ] },
    ...(repeats.length ? [{ kind: 'rows' as const, title: say(lang, 'كررها بضغطة', 'Repeat', 'Répéter'), items: repeats.map((item, index) => ({ id: String(index), title: item.name, value: money(item.amount, currency, lang), icon: item.category, link: { page: 'expense-add', params: { text: `${item.name} ${item.amount}`, category: item.category } } })) }] : []),
  ] };
}

export async function budgetPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context, loaded = await load(context), { rows, currency } = loaded, now = new Date(), title = say(lang, 'الميزانية', 'Budget', 'Budget'), cash = (value: number) => money(value, currency, lang);
  let message: string | undefined;
  if (context.action === 'save' || context.action === 'suggest') {
    const limits: Record<string, number> = context.action === 'suggest' ? suggestedLimits(rows, currency, now) as Record<string, number> : {};
    if (context.action === 'save') for (const category of SPENDING) { const limit = numberFrom(values[category]); if (limit !== null && (limit < 0 || limit > 1e9)) throw invalid(lang, 'الحد ما يكون بالسالب.', 'A limit cannot be negative.', 'Un plafond ne peut pas être négatif.'); if (limit) limits[category] = limit; }
    if (context.action === 'suggest' && !Object.keys(limits).length) throw invalid(lang, 'ما عندك مصاريف مسجلة في آخر 3 شهور نقترح منها.', 'There is no spending in the last 3 months to suggest from.', 'Aucune dépense sur 3 mois pour proposer des plafonds.');
    const { client, userId } = await context.owner(), prefs = { ...loaded.prefs, budgets: limits };
    const { data, error } = await client.from('profiles').update({ dashboard_prefs: prefs }).eq('id', userId).select('id');
    if (error || !data?.length) throw notSaved(lang);
    loaded.prefs = prefs;
    message = say(lang, 'انحفظت الميزانية.', 'Budget saved.', 'Budget enregistré.');
  }
  const states = limitStates(loaded, now), limits = readLimits(loaded.prefs), suggested = suggestedLimits(rows, currency, now), spent = states.reduce((sum, item) => sum + item.spent, 0), limit = states.reduce((sum, item) => sum + item.limit, 0), rest = limit - spent;
  const form: PageBlock = { kind: 'form', method: 'POST', action: 'save', title: say(lang, states.length ? 'عدّل الحدود' : 'حط حدودك', states.length ? 'Change limits' : 'Set limits', states.length ? 'Modifier les plafonds' : 'Fixer les plafonds'), submit: say(lang, 'احفظ الميزانية', 'Save budget', 'Enregistrer'), note: say(lang, `حد كل تصنيف في الشهر، بـ ${currency}. اترك الخانة فاضية إذا ما تبي حد.`, `A monthly limit for each category, in ${currency}. Leave a box empty for no limit.`, `Un plafond mensuel par catégorie, en ${currency}. Laissez vide pour aucun plafond.`),
    fields: SPENDING.map(category => ({ key: category, type: 'number' as const, label: nameOf(category, lang), value: limits[category] ? String(limits[category]) : '', placeholder: suggested[category] ? say(lang, `نقترح ${suggested[category]}`, `Suggested ${suggested[category]}`, `Suggéré ${suggested[category]}`) : undefined })) };
  if (!states.length) return { title, message, blocks: [
    { kind: 'text', title: say(lang, 'ما حطيت ميزانية', 'No budget yet', 'Pas encore de budget'), body: Object.keys(suggested).length ? say(lang, 'نقدر نقترح لك حدود من متوسط مصاريفك في آخر 3 شهور، وتعدلها بعدين.', 'We can suggest limits from your average spending over the last 3 months. You can change them later.', 'Nous pouvons proposer des plafonds d’après vos 3 derniers mois.') : say(lang, 'حط حد لكل تصنيف، ونقول لك إذا وصلت 80% منه.', 'Set a limit for each category and we tell you at 80%.', 'Fixez un plafond par catégorie ; nous vous prévenons à 80 %.') },
    ...(Object.keys(suggested).length ? [{ kind: 'buttons' as const, items: [{ label: say(lang, 'اقترح لي', 'Suggest limits', 'Proposer'), primary: true, action: { action: 'suggest', label: say(lang, 'اقترح لي', 'Suggest limits', 'Proposer') } }] }] : []), form,
  ] };
  return { title, message, blocks: [
    { kind: 'headline', label: shortMonth(kuwaitDay(now).slice(0, 7), lang), value: cash(spent), share: Math.min(1, spent / limit), tone: rest < 0 ? 'fall' : undefined, detail: rest < 0 ? say(lang, `زدت ${cash(-rest)} عن حدودك (${cash(limit)}).`, `${cash(-rest)} over your limits (${cash(limit)}).`, `${cash(-rest)} au-dessus de vos plafonds (${cash(limit)}).`) : say(lang, `من ${cash(limit)}، باقي لك ${cash(rest)}.`, `Of ${cash(limit)}, ${cash(rest)} left.`, `Sur ${cash(limit)}, il reste ${cash(rest)}.`) },
    { kind: 'rows', items: states.toSorted((left, right) => right.spent / right.limit - left.spent / left.limit).map((state): PageRow => { const used = state.spent / state.limit; return { id: state.category, title: nameOf(state.category, lang), icon: state.category, value: used > 1 ? say(lang, `زاد ${cash(state.spent - state.limit)}`, `${cash(state.spent - state.limit)} over`, `${cash(state.spent - state.limit)} de trop`) : say(lang, `باقي ${cash(state.limit - state.spent)}`, `${cash(state.limit - state.spent)} left`, `Reste ${cash(state.limit - state.spent)}`), tone: used >= LIMIT_NEAR && used !== 1 ? 'fall' : undefined, progress: { share: Math.min(1, used), start: cash(state.spent), end: cash(state.limit) } }; }) },
    { kind: 'text', muted: true, body: say(lang, 'إذا سجلت مصروف ووصل تصنيفه 80% من حده، نقول لك وقتها.', 'When an expense takes a category to 80% of its limit, we tell you then.', 'Quand une dépense atteint 80 % d’un plafond, nous vous le disons aussitôt.') }, form,
  ] };
}

export async function spendingPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, { rows, currency } = await load(context), now = new Date(), current = kuwaitDay(now).slice(0, 7), cash = (value: number) => money(value, currency, lang);
  const options = [0, -1, -2, -3, -4, -5].map(offset => addMonths(`${current}-01`, offset).slice(0, 7)), month = options.find(item => item === params.get('month')) ?? current, review = monthReview(rows, currency, month, now);
  const most = Math.max(...review.months.map(item => item.total)), gap = review.total - review.before, before = shortMonth(review.previousMonth, lang), biggest = review.categories.find(item => item.now > item.before), title = say(lang, 'وين راحت فلوسك؟', 'Where did it go?', 'Où est passé l’argent ?');
  const chips: PageBlock = { kind: 'chips', param: 'month', value: month, options: options.slice(0, 4).map(value => ({ value, label: shortMonth(value, lang) })) };
  if (most <= 0) return { title, blocks: [chips, { kind: 'text', title: say(lang, 'ما فيه مصاريف مسجلة', 'No spending recorded', 'Aucune dépense notée'), body: say(lang, 'سجّل مصاريفك وتشوف هني وين تروح فلوسك كل شهر.', 'Record your spending to see where your money goes each month.', 'Notez vos dépenses pour voir où va votre argent.') }, quick(lang)] };
  const partial = month === current;
  return { title, blocks: [
    chips,
    { kind: 'headline', label: partial ? say(lang, `صرفت لين ${shortDay(review.upTo, lang)}`, `Spent up to ${shortDay(review.upTo, lang)}`, `Dépensé jusqu’au ${shortDay(review.upTo, lang)}`) : say(lang, `صرفت في ${shortMonth(month, lang)}`, `Spent in ${shortMonth(month, lang)}`, `Dépensé en ${shortMonth(month, lang)}`), value: cash(review.total),
      detail: review.before <= 0 ? say(lang, `ما فيه مصاريف مسجلة في ${before} نقارن فيها.`, `Nothing recorded in ${before} to compare with.`, `Rien en ${before} pour comparer.`) : Math.abs(gap) < 0.0005 ? say(lang, `نفس ${before}.`, `Same as ${before}.`, `Comme en ${before}.`) : `${gap > 0 ? say(lang, 'أكثر', 'More', 'Plus') : say(lang, 'أقل', 'Less', 'Moins')} ${say(lang, partial ? `من نفس الأيام في ${before} بـ ${cash(Math.abs(gap))}` : `من ${before} بـ ${cash(Math.abs(gap))}`, partial ? `than the same days of ${before} by ${cash(Math.abs(gap))}` : `than ${before} by ${cash(Math.abs(gap))}`, partial ? `qu’aux mêmes jours de ${before} : ${cash(Math.abs(gap))}` : `qu’en ${before} : ${cash(Math.abs(gap))}`)}`, tone: review.before > 0 && gap > 0 ? 'fall' : undefined },
    { kind: 'columns', items: review.months.map(item => ({ label: formatDate(`${item.month}-01`, lang, { month: 'short' }), value: plain(item.total, lang, 0), shares: [item.total / most] })) },
    ...(review.categories.length ? [{ kind: 'rows' as const, title: review.before > 0 ? say(lang, `شنو تغيّر عن ${before}`, `What changed since ${before}`, `Ce qui a changé depuis ${before}`) : say(lang, 'التصنيفات', 'Categories', 'Catégories'), items: review.categories.map((item): PageRow => { const move = item.now - item.before; return { id: item.category, title: nameOf(item.category, lang), icon: item.category, value: cash(item.now), ...(review.before > 0 ? { detail: say(lang, `كان ${cash(item.before)}`, `Was ${cash(item.before)}`, `Avant : ${cash(item.before)}`), ...(Math.abs(move) >= 0.0005 ? { valueDetail: signed(move, currency, lang), tone: move > 0 ? 'fall' as const : 'rise' as const } : {}) } : {}) }; }) }] : []),
    ...(review.before > 0 && gap > 0 && biggest ? [{ kind: 'text' as const, title: say(lang, `السبب الأكبر: ${nameOf(biggest.category, lang)}`, `Biggest reason: ${nameOf(biggest.category, lang)}`, `Cause principale : ${nameOf(biggest.category, lang)}`), body: say(lang, `زاد ${cash(biggest.now - biggest.before)} عن ${before}.`, `Up ${cash(biggest.now - biggest.before)} on ${before}.`, `En hausse de ${cash(biggest.now - biggest.before)} par rapport à ${before}.`) }] : []),
  ] };
}

export async function aheadPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, { rows, currency } = await load(context), now = new Date(), { start, steps, lowest } = balanceAhead(rows, currency, 30, now), today = kuwaitDay(now), cash = (value: number) => money(value, currency, lang), title = say(lang, 'الجاي عليك', 'What is ahead', 'À venir');
  if (!steps.length) return { title, blocks: [{ kind: 'text', title: say(lang, 'ما فيه مواعيد مسجلة', 'No dates recorded', 'Aucune échéance'), body: say(lang, 'أضف راتبك وأقساطك واشتراكاتك، ونرتب لك مواعيدها هني.', 'Add your salary, instalments and subscriptions to see their dates here.', 'Ajoutez salaire, mensualités et abonnements pour voir leurs dates.') }, { kind: 'buttons', items: [{ label: say(lang, 'أضف دخل', 'Add income', 'Ajouter un revenu'), primary: true, link: { page: 'resource', params: { id: 'income' } } }, { label: say(lang, 'أضف قسط', 'Add an instalment', 'Ajouter une mensualité'), link: { page: 'resource', params: { id: 'debts' } } }] }] };
  const balances = Array.from({ length: 31 }, (_, index) => { const date = addDays(today, index); return { date, value: steps.findLast(step => step.day <= date)?.balance ?? start }; });
  const due = steps.filter(step => step.amount < 0);
  return { title, blocks: [
    { kind: 'headline', label: say(lang, 'أقل رصيد متوقع', 'Lowest expected balance', 'Solde le plus bas attendu'), value: cash(lowest.balance), tone: lowest.balance < 0 ? 'fall' : undefined, detail: lowest.day === today ? say(lang, 'اليوم، وبعده يزيد.', 'Today, then it rises.', 'Aujourd’hui, puis il remonte.') : say(lang, `يوم ${shortDay(lowest.day, lang)}.`, `On ${shortDay(lowest.day, lang)}.`, `Le ${shortDay(lowest.day, lang)}.`) },
    { kind: 'chart', points: balances.map(item => ({ date: item.date, label: shortDay(item.date, lang), value: item.value, text: cash(item.value) })), ranges: [] },
    { kind: 'rows', items: steps.map((step, index) => ({ id: String(index), title: step.name || nameOf(step.kind === 'debt' ? 'debt' : 'subscriptions', lang), detail: shortDay(step.day, lang), icon: step.kind === 'income' ? 'income' as const : step.kind === 'debt' ? 'debt' as const : 'subscriptions' as const, value: signed(step.amount, currency, lang), tone: step.amount > 0 ? 'rise' as const : undefined, valueDetail: say(lang, `يصير ${cash(step.balance)}`, `Then ${cash(step.balance)}`, `Puis ${cash(step.balance)}`) })) },
    { kind: 'text', muted: true, body: say(lang, 'يبدأ من اللي باقي من دخلك المسجل، وما يحسب مصاريفك اليومية الجاية.', 'It starts from what is left of your recorded income and leaves out future daily spending.', 'Part du reste de vos revenus notés, sans les dépenses quotidiennes à venir.') },
    ...(due.length ? [{ kind: 'reminders' as const, id: 'due', label: say(lang, 'ذكرني قبل كل موعد بيوم', 'Remind me a day before', 'Me rappeler la veille'), detail: say(lang, 'إشعار على جهازك الساعة 9 الصبح.', 'A notice on this device at 9 in the morning.', 'Une notification sur cet appareil à 9 h.'),
      items: due.map((step, index) => ({ id: `${step.day}-${index}`, title: say(lang, `باجر: ${step.name}`, `Tomorrow: ${step.name}`, `Demain : ${step.name}`), body: cash(-step.amount), at: `${addDays(step.day, -1)}T09:00:00+03:00` })).filter(item => Date.parse(item.at) > now.getTime()) }] : []),
  ] };
}


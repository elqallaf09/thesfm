import type { MobileScreen, PageBlock, PageRow } from '@/lib/mobile/pageContract';
import { addMonths, byCategory, daysBetween, kuwaitDay, spending } from '@/lib/finance/moneyPlan';
import { formatDate } from '@/lib/locale';
import { invalid, money, notSaved, plain, say, unavailable, UUID, type PageContext, type PageLang } from './context';
import { load, nameOf, shortDay } from './money';

const monthYear = (day: string, lang: PageLang) => formatDate(day, lang, { month: 'long', year: 'numeric' });

export async function yearPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, { rows, currency } = await load(context), today = kuwaitDay(), now = Number(today.slice(0, 4));
  // In January the year people look back on is the one that just ended.
  const usual = today.slice(5, 7) === '01' ? now - 1 : now, asked = Number(params.get('year')), year = asked >= now - 3 && asked <= now ? asked : usual;
  const last = `${year}-12-31`, end = last > today ? today : last, items = spending(rows, currency, `${year}-01-01`, end), cash = (value: number) => money(value, currency, lang), title = say(lang, `سنتك ${year}`, `Your ${year}`, `Votre année ${year}`);
  const chips: PageBlock = { kind: 'chips', param: 'year', value: String(year), options: [now, now - 1].map(value => ({ value: String(value), label: String(value) })) };
  if (!items.length) return { title, blocks: [chips, { kind: 'text', title: say(lang, 'ما فيه مصاريف مسجلة', 'No spending recorded', 'Aucune dépense notée'), body: say(lang, `ما سجلت مصاريف في ${year}.`, `Nothing was recorded in ${year}.`, `Rien n’a été noté en ${year}.`) }] };
  const total = items.reduce((sum, item) => sum + item.amount, 0), name = (month: string) => formatDate(`${month}-01`, lang, { month: 'long' });
  const first = items.at(-1)!.day.slice(0, 7), final = items[0].day.slice(0, 7), count = Number(final.slice(5)) - Number(first.slice(5)) + 1;
  const months = Array.from({ length: count }, (_, index) => addMonths(`${first}-01`, index).slice(0, 7)).map(month => ({ month, total: items.filter(item => item.day.startsWith(month)).reduce((sum, item) => sum + item.amount, 0) }));
  const top = months.toSorted((left, right) => right.total - left.total)[0], biggest = items.toSorted((left, right) => right.amount - left.amount)[0], most = Math.max(...months.map(item => item.total));
  // Subscriptions renew by themselves, so only written expenses show how far the record goes.
  const written = items.find(item => item.category !== 'subscriptions')?.day ?? null, gap = written ? daysBetween(written, end) : null;
  const parts = [...byCategory(items)].sort((left, right) => Number(left[0] === 'other') - Number(right[0] === 'other') || right[1] - left[1]);
  const span = count === 1 ? say(lang, `في ${name(first)}`, `In ${name(first)}`, `En ${name(first)}`) : say(lang, `من ${name(first)} إلى ${name(final)}`, `From ${name(first)} to ${name(final)}`, `De ${name(first)} à ${name(final)}`);
  return { title, blocks: [
    chips,
    { kind: 'hero', label: say(lang, 'سجلت مصاريف', 'You recorded', 'Dépenses notées'), value: cash(total), detail: span, stats: [
      { label: say(lang, 'أعلى شهر', 'Highest month', 'Mois le plus haut'), value: name(top.month) }, { label: say(lang, 'متوسط الشهر', 'Monthly average', 'Moyenne'), value: plain(total / count, lang, 0) }, { label: say(lang, 'أكبر مصروف', 'Largest', 'La plus grande'), value: plain(biggest.amount, lang, 0) }] },
    ...(count > 1 ? [{ kind: 'columns' as const, items: months.map(item => ({ label: formatDate(`${item.month}-01`, lang, { month: 'short' }), value: plain(item.total, lang, 0), shares: [item.total / most] })) }] : []),
    { kind: 'rows', title: say(lang, 'وين راحت؟', 'Where did it go?', 'Où est-il passé ?'), items: parts.map(([category, value]): PageRow => ({ id: category, icon: category, title: category === 'other' ? say(lang, 'بدون تصنيف وغيرها', 'Unsorted and other', 'Non classé et autres') : nameOf(category, lang),
      detail: category === 'other' && value > total * 0.2 ? say(lang, 'صنّفها ويصير الملخص أدق', 'Sort these for a truer summary', 'Classez-les pour un meilleur résumé') : say(lang, `${plain(value / total * 100, lang, 0)}% من مصاريفك`, `${plain(value / total * 100, lang, 0)}% of spending`, `${plain(value / total * 100, lang, 0)} % des dépenses`), value: cash(value), ...(category === 'other' ? { link: { page: 'resource', params: { id: 'expenses' } } } : {}) })) },
    ...(written && gap !== null && gap > 31 ? [{ kind: 'text' as const, warning: true, title: say(lang, 'الملخص ناقص.', 'This summary is incomplete.', 'Ce résumé est incomplet.'), body: say(lang, `آخر مصروف سجلته يوم ${shortDay(written, lang)}، والاشتراكات بعده محسوبة بروحها.`, `Your last recorded expense was on ${shortDay(written, lang)}. Later subscriptions are counted by themselves.`, `Votre dernière dépense notée date du ${shortDay(written, lang)}. Les abonnements suivants sont comptés automatiquement.`) }] : []),
    { kind: 'document', label: say(lang, 'شارك ملخص السنة PDF', 'Share the year as PDF', 'Partager l’année en PDF'), file: `year-${year}`, title, subtitle: span, lines: [...parts.map(([category, value]) => ({ label: nameOf(category, lang), value: cash(value) })), { label: say(lang, 'المجموع', 'Total', 'Total'), value: cash(total), strong: true }] },
  ] };
}

type Goal = { id: string; goal: string | null; amount: number | string | null; current_amount: number | string | null; duration: number | string | null; duration_unit: string | null; created_at: string | null };
/** Whole months until the rest is saved, and the month that is. */
export function arrival(rest: number, monthly: number, today: string) {
  const months = Math.max(1, Math.ceil(rest / monthly - 1e-9));
  return { months, month: addMonths(`${today.slice(0, 7)}-01`, months) };
}
const LONGEST = 600;
/** A tidy amount for the plus and minus buttons. */
const stepFor = (monthly: number) => [500, 100, 50, 25, 10, 5].find(step => monthly >= step * 3) ?? 1;

export async function goalPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, title = say(lang, 'خطة الهدف', 'Goal plan', 'Plan d’objectif'), { client, userId } = await context.owner();
  const [loaded, answer] = await Promise.all([load(context), client.from('financial_goals').select('id,goal,amount,current_amount,duration,duration_unit,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(50)]);
  if (answer.error) throw unavailable(lang);
  const goals = (answer.data ?? []) as unknown as Goal[], { currency, prefs } = loaded, today = kuwaitDay(), cash = (value: number) => money(value, currency, lang);
  const plans: Record<string, unknown> = prefs.goal_plans && typeof prefs.goal_plans === 'object' && !Array.isArray(prefs.goal_plans) ? { ...prefs.goal_plans } : {};
  let message: string | undefined;
  if (context.action === 'plan') {
    const [id, text] = (context.id ?? '').split(':'), monthly = Number(text);
    if (!UUID.test(id) || !goals.some(goal => goal.id === id) || !(monthly > 0 && monthly <= 1e9)) throw invalid(lang, 'الخطة غير صحيحة.', 'That plan is not valid.', 'Ce plan n’est pas valide.');
    plans[id] = monthly;
    const { data, error } = await client.from('profiles').update({ dashboard_prefs: { ...prefs, goal_plans: plans } }).eq('id', userId).select('id');
    if (error || !data?.length) throw notSaved(lang);
    message = say(lang, 'انحفظت الخطة.', 'Plan saved.', 'Plan enregistré.');
  }
  const goal = goals.find(item => item.id === params.get('id')) ?? goals.find(item => Number(item.amount) > (Number(item.current_amount) || 0)) ?? goals[0];
  const all: PageBlock = { kind: 'buttons', items: [{ label: goal ? say(lang, 'حدّث المبلغ أو أضف هدف', 'Update or add a goal', 'Modifier ou ajouter un objectif') : say(lang, 'أضف هدف', 'Add a goal', 'Ajouter un objectif'), primary: !goal, link: { page: 'resource', params: { id: 'goals' } } }] };
  if (!goal) return { title, message, blocks: [{ kind: 'text', title: say(lang, 'ما عندك هدف مسجل', 'No goal yet', 'Aucun objectif'), body: say(lang, 'أضف هدف ومبلغه، ونقول لك متى توصل له.', 'Add a goal and its amount to see when you reach it.', 'Ajoutez un objectif et son montant pour voir quand vous l’atteindrez.') }, all] };
  const need = Number(goal.amount) || 0, have = Math.max(0, Number(goal.current_amount) || 0), rest = need - have, name = goal.goal?.trim() || title;
  const head: PageBlock[] = [
    ...(goals.length > 1 ? [{ kind: 'chips' as const, menu: say(lang, 'الهدف', 'Goal', 'Objectif'), param: 'id', value: goal.id, options: goals.map(item => ({ value: item.id, label: item.goal?.trim() || '—' })) }] : []),
    { kind: 'headline', label: name, value: cash(have), detail: say(lang, `من ${cash(need)}`, `Of ${cash(need)}`, `Sur ${cash(need)}`), share: need > 0 ? Math.min(1, have / need) : 0 },
  ];
  if (rest <= 0) return { title, message, blocks: [...head, { kind: 'text', title: say(lang, 'وصلت لهدفك', 'Goal reached', 'Objectif atteint'), body: need > 0 ? say(lang, 'جمعت المبلغ كامل. أضف هدف جديد وقت ما تبي.', 'You saved the full amount. Add a new goal any time.', 'Vous avez réuni tout le montant.') : say(lang, 'حط مبلغ للهدف عشان نحسب لك الخطة.', 'Give the goal an amount to plan it.', 'Donnez un montant à l’objectif pour le planifier.') }, all] };
  const length = (Number(goal.duration) || 0) * (/year/i.test(goal.duration_unit ?? '') ? 12 : 1), passed = goal.created_at ? Math.floor(daysBetween(goal.created_at.slice(0, 10), today) / 30.44) : 0, planned = Number(plans[goal.id]) > 0 ? Number(plans[goal.id]) : null;
  // The date the reader set for the goal gives the first suggestion.
  const suggested = length > passed ? rest / (length - passed) : rest / 12, rounded = Math.max(1, Math.ceil(suggested / 5) * 5), asked = Number(params.get('monthly')), monthly = asked > 0 && asked <= 1e9 ? asked : planned ?? rounded, step = stepFor(monthly), when = arrival(rest, monthly, today);
  const other = (amount: number): PageRow[] => {
    if (amount <= 0) return [];
    const next = arrival(rest, amount, today), gap = when.months - next.months;
    if (gap === 0 || next.months > LONGEST) return [];
    return [{ id: String(amount), icon: gap > 0 ? 'up' : 'calendar', title: say(lang, `${cash(amount)} بالشهر`, `${cash(amount)} a month`, `${cash(amount)} par mois`), detail: say(lang, `توصل ${monthYear(next.month, lang)}`, `You arrive in ${monthYear(next.month, lang)}`, `Atteint en ${monthYear(next.month, lang)}`), value: gap > 0 ? say(lang, `أبدر ${gap} شهر`, `${gap} months sooner`, `${gap} mois plus tôt`) : say(lang, `أبطأ ${-gap} شهر`, `${-gap} months later`, `${-gap} mois plus tard`), tone: gap > 0 ? 'rise' : 'fall' }];
  };
  const change = Math.max(step, Math.round(monthly / 3 / step) * step), options = [...other(monthly + change), ...other(monthly - change)];
  return { title, message, blocks: [
    ...head,
    { kind: 'stepper', label: say(lang, 'كم تحط كل شهر؟', 'How much each month?', 'Combien par mois ?'), text: cash(monthly), value: monthly, step, param: 'monthly' },
    when.months > LONGEST ? { kind: 'text', warning: true, body: say(lang, 'بهذا المبلغ تحتاج أكثر من 50 سنة. زيد المبلغ الشهري.', 'At this amount it takes over 50 years. Raise the monthly amount.', 'À ce rythme, il faut plus de 50 ans. Augmentez le montant.') }
      : { kind: 'headline', label: say(lang, 'توصل له في', 'You reach it in', 'Atteint en'), value: monthYear(when.month, lang), detail: say(lang, `بعد ${when.months} شهر`, `In ${when.months} months`, `Dans ${when.months} mois`) },
    ...(options.length ? [{ kind: 'rows' as const, title: say(lang, 'لو غيّرت المبلغ', 'If you change it', 'Si vous changez'), items: options }] : []),
    ...(planned === monthly ? [] : [{ kind: 'buttons' as const, items: [{ label: say(lang, 'ثبّت الخطة', 'Keep this plan', 'Garder ce plan'), primary: true, action: { action: 'plan', id: `${goal.id}:${monthly}`, label: say(lang, 'ثبّت الخطة', 'Keep this plan', 'Garder ce plan') } }] }]),
    ...(planned === monthly ? [{ kind: 'reminders' as const, id: 'goal', label: say(lang, 'ذكرني أول كل شهر', 'Remind me on the 1st', 'Me rappeler le 1er'), detail: say(lang, 'إشعار على جهازك الساعة 9 الصبح.', 'A notice on this device at 9 in the morning.', 'Une notification sur cet appareil à 9 h.'), items: monthly1st(today, Math.min(12, when.months)).map(date => ({ id: date, title: name, body: say(lang, `حط ${cash(monthly)} لهدفك.`, `Set aside ${cash(monthly)} for your goal.`, `Mettez ${cash(monthly)} de côté.`), at: `${date}T09:00:00+03:00` })) }] : []),
    all,
  ] };
}
/** The first day of each of the next `count` months. */
export const monthly1st = (today: string, count: number) => Array.from({ length: count }, (_, index) => addMonths(`${today.slice(0, 7)}-01`, index + 1));

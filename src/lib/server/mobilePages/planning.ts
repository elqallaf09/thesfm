import { NextRequest } from 'next/server';
import { GET as loadPlans, POST as runAdvisor } from '@/app/api/economic-intelligence/advisor-plans/route';
import { GET as loadCloses, POST as changeClose } from '@/app/api/mobile/finance/month-close/route';
import { advisorCopy, advisorLabels, advisorTerm } from '@/components/platform/advisorCopy';
import { ADVISOR_CAPABILITIES, type AdvisorMetric, type AdvisorReport } from '@/domain/economic-intelligence/advisorCapabilities';
import { MAJOR_CURRENCIES } from '@/lib/mobile/pageCurrencies';
import type { MobileScreen, PageBlock, PageField } from '@/lib/mobile/pageContract';
import { invalid, money, monthName, notSaved, numberFrom, PageProblem, plain, say, unavailable, type PageContext, type PageLang } from './context';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function forwarded(context: PageContext, path: string, body?: unknown) {
  const headers = new Headers({ authorization: context.request.headers.get('authorization') ?? '' });
  if (body) headers.set('content-type', 'application/json');
  return new NextRequest(new URL(path, context.request.url), { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
}

export function previousMonth(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

type CloseTotal = { kind: 'income' | 'expense'; currency: string | null; amount: string; count: number };
type Close = { month: string; closed_at: string; totals: CloseTotal[] | null };
type CloseEvent = { id: string; month: string; action: string; reason: string | null; created_at: string };

export async function monthClosePage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context;
  await context.owner();
  let message: string | undefined;
  if (context.action) {
    const reopening = context.action === 'reopen';
    const month = reopening ? context.id ?? '' : context.values.month ?? '';
    if (!MONTH.test(month)) throw invalid(lang, 'اختر شهراً مكتملاً.', 'Choose a completed month.', 'Choisissez un mois terminé.');
    if (reopening && (context.reason ?? '').trim().length < 5) throw invalid(lang, 'اكتب سبب إعادة الفتح، خمسة حروف على الأقل.', 'Give a reason of at least five characters.', 'Indiquez un motif d’au moins cinq caractères.');
    if (!reopening && month >= new Date().toISOString().slice(0, 7)) throw invalid(lang, 'تقدر تقفل شهراً انتهى فقط.', 'Only a finished month can be closed.', 'Seul un mois terminé peut être clôturé.');
    const response = await changeClose(forwarded(context, '/api/mobile/finance/month-close', reopening ? { action: 'reopen', month, reason: context.reason!.trim() } : { action: 'close', month, confirmed: true }));
    if (response.status === 409) throw new PageProblem('CONFLICT', 409, reopening ? say(lang, 'هذا الشهر مفتوح أصلاً.', 'That month is already open.', 'Ce mois est déjà ouvert.') : say(lang, 'هذا الشهر مقفل من قبل.', 'That month is already closed.', 'Ce mois est déjà clôturé.'));
    if (!response.ok) throw notSaved(lang);
    message = reopening ? say(lang, 'انفتح الشهر من جديد.', 'Month reopened.', 'Mois rouvert.') : say(lang, 'انقفل الشهر وانحفظت نسخة منه.', 'Month closed and its copy saved.', 'Mois clôturé et copie enregistrée.');
  }
  const response = await loadCloses(forwarded(context, '/api/mobile/finance/month-close'));
  if (!response.ok) throw unavailable(lang);
  const { closes, events } = await response.json() as { closes: Close[]; events: CloseEvent[] };
  const total = (row: CloseTotal) => `${row.kind === 'income' ? say(lang, 'دخل', 'Income', 'Revenus') : say(lang, 'مصروف', 'Expenses', 'Dépenses')} ${row.currency ? money(Number(row.amount), row.currency, lang) : plain(Number(row.amount), lang)}`;
  return {
    title: say(lang, 'إقفال الشهر', 'Month close', 'Clôture mensuelle'), message,
    blocks: [
      { kind: 'text', body: say(lang, 'الإقفال يحفظ نسخة من دخل ومصروفات الشهر ويمنع تعديلها. ما يحذف شي، وتقدر تعيد فتحه.', 'Closing keeps a copy of the month’s income and expenses and stops edits to them. Nothing is deleted, and you can reopen it.', 'La clôture conserve une copie des revenus et dépenses du mois et bloque leur modification. Rien n’est supprimé et vous pouvez rouvrir.') },
      { kind: 'form', method: 'POST', action: 'close', submit: say(lang, 'أقفل الشهر', 'Close month', 'Clôturer'), confirm: say(lang, 'راجعت دخل ومصروفات هذا الشهر؟ بعد الإقفال ما تتعدل إلا إذا أعدت فتحه.', 'Have you checked this month’s income and expenses? After closing they can only be edited by reopening it.', 'Avez-vous vérifié ce mois ? Après la clôture, il faudra le rouvrir pour le modifier.'),
        fields: [{ key: 'month', type: 'month', required: true, label: say(lang, 'الشهر', 'Month', 'Mois'), value: previousMonth() }] },
      { kind: 'rows', title: say(lang, 'الشهور المقفلة', 'Closed months', 'Mois clôturés'), empty: say(lang, 'ما فيه شهور مقفلة.', 'No closed months.', 'Aucun mois clôturé.'), items: closes.map(close => ({
        id: close.month, title: monthName(close.month, lang), detail: (close.totals ?? []).map(total).join(' · ') || say(lang, 'بدون سجلات', 'No records', 'Aucune donnée'),
        actions: [{ action: 'reopen', id: close.month.slice(0, 7), label: say(lang, 'إعادة فتح', 'Reopen', 'Rouvrir'), prompt: say(lang, 'سبب إعادة الفتح', 'Reason for reopening', 'Motif de réouverture') }],
      })) },
      ...(events.length ? [{ kind: 'rows' as const, title: say(lang, 'آخر العمليات', 'Recent actions', 'Opérations récentes'), items: events.slice(0, 12).map(event => ({
        id: event.id, title: `${event.action === 'close' ? say(lang, 'إقفال', 'Closed', 'Clôture') : say(lang, 'إعادة فتح', 'Reopened', 'Réouverture')} · ${monthName(event.month, lang)}`, detail: event.reason ?? undefined,
      })) }] : []),
    ],
  };
}

const NOTES: Record<typeof ADVISOR_CAPABILITIES[number], [string, string, string]> = {
  coach: ['فائضك واحتياطيك هذا الشهر', 'Your surplus and reserve this month', 'Excédent et réserve du mois'],
  planner: ['وين توصل مدخراتك إذا التزمت', 'Where steady saving takes you', 'Où mène une épargne régulière'],
  portfolio: ['توزيع أصولك وتركيزها', 'How your holdings are spread', 'Répartition de vos positions'],
  spending: ['وين راحت مصروفاتك', 'Where your money went', 'Où part votre argent'],
  retirement: ['كم تحتاج للتقاعد وكم ينقصك', 'What retirement needs and the gap', 'Besoin et écart pour la retraite'],
  debt: ['أسرع طريقة لسداد ديونك', 'The quickest way out of debt', 'Le remboursement le plus rapide'],
  goals: ['المطلوب شهرياً لكل هدف', 'What each goal needs monthly', 'Le montant mensuel de chaque objectif'],
  investment: ['قدرتك على الاستثمار', 'How much you can invest', 'Votre capacité d’investissement'],
  risk: ['نقاط الضعف في وضعك المالي', 'Weak points in your finances', 'Points faibles de vos finances'],
  wealth: ['صافي ثروتك وتوزيعها', 'Your net worth and its spread', 'Patrimoine net et répartition'],
};
const name = (index: number, lang: PageLang) => advisorLabels[lang][index];

type AssumptionKey = 'horizonMonths' | 'monthlyContribution' | 'annualReturn' | 'inflation' | 'annualFees' | 'retirementYears' | 'retirementSpending' | 'reserveMonths' | 'extraDebtPayment';
/** Only the assumptions each advisor uses, so the form stays short. */
const ASSUMPTIONS: Partial<Record<typeof ADVISOR_CAPABILITIES[number], AssumptionKey[]>> = {
  coach: ['reserveMonths'], planner: ['horizonMonths', 'monthlyContribution', 'annualReturn', 'reserveMonths'],
  retirement: ['horizonMonths', 'monthlyContribution', 'annualReturn', 'inflation', 'retirementYears', 'retirementSpending'],
  debt: ['extraDebtPayment'], goals: ['monthlyContribution'], investment: ['horizonMonths', 'monthlyContribution', 'annualReturn', 'annualFees', 'reserveMonths'],
  risk: ['reserveMonths'], wealth: ['horizonMonths', 'monthlyContribution', 'annualReturn'],
};
const DEFAULTS: Record<AssumptionKey, number> = { horizonMonths: 12, monthlyContribution: 0, annualReturn: 0, inflation: 0, annualFees: 0, retirementYears: 25, retirementSpending: 0, reserveMonths: 6, extraDebtPayment: 0 };

function metricValue(metric: AdvisorMetric, currency: string, lang: PageLang) {
  if (metric.value === null) return '—';
  if (metric.unit === 'money') return money(metric.value, currency, lang);
  if (metric.unit === 'percent') return `${plain(metric.value, lang, 1)}%`;
  if (metric.unit === 'months') return say(lang, `${plain(metric.value, lang, 1)} شهر`, `${plain(metric.value, lang, 1)} months`, `${plain(metric.value, lang, 1)} mois`);
  return plain(metric.value, lang, 0);
}

export async function advisorsPage({ lang, owner }: PageContext): Promise<MobileScreen> {
  await owner();
  return {
    title: advisorCopy[lang].title,
    blocks: [
      { kind: 'text', body: say(lang, 'كل مستشار يحسب من سجلاتك جانباً واحداً ويعطيك تقريراً.', 'Each advisor works out one side of your finances from your records.', 'Chaque conseiller calcule un aspect de vos finances à partir de vos données.') },
      { kind: 'rows', items: ADVISOR_CAPABILITIES.map((capability, index) => ({ id: capability, title: name(index, lang), detail: say(lang, ...NOTES[capability]), link: { page: 'advisor', params: { capability } } })) },
    ],
  };
}

function reportBlocks(report: AdvisorReport, lang: PageLang): PageBlock[] {
  const text = advisorCopy[lang];
  const blocks: PageBlock[] = [{ kind: 'figures', title: text.result, note: `${monthName(report.month, lang)} · ${report.currency}`, items: report.metrics.map(metric => ({ label: advisorTerm(metric.key, lang), value: metricValue(metric, report.currency, lang) })) }];
  if (report.allocation.length) {
    blocks.push({ kind: 'bars', title: text.allocation, items: report.allocation.slice(0, 12).map(row => ({
      label: advisorTerm(row.name, lang), value: money(row.amount, report.currency, lang), share: Math.min(1, Math.max(0, (row.percent ?? 0) / 100)),
    })) });
  }
  const last = report.schedule.at(-1);
  if (last && report.schedule.length > 1) {
    const step = Math.max(1, Math.ceil(report.schedule.length / 6));
    const points = report.schedule.filter((point, index) => index % step === 0 || point === last);
    blocks.push({ kind: 'rows', title: text.plan, items: points.map(point => ({ id: String(point.month), title: say(lang, `بعد ${point.month} شهر`, `Month ${point.month}`, `Mois ${point.month}`), value: money(point.value, report.currency, lang) })) });
  }
  if (report.missing.length) blocks.push({ kind: 'rows', title: text.missing, items: report.missing.map(key => ({ id: key, title: advisorTerm(key, lang) })) });
  if (report.actions.length) blocks.push({ kind: 'rows', title: say(lang, 'خطوتك الجاية', 'Next steps', 'Prochaines étapes'), items: report.actions.map(action => ({ id: action.code, title: advisorTerm(action.code, lang) })) });
  if (report.warnings.length) blocks.push({ kind: 'text', muted: true, title: text.limits, body: report.warnings.map(key => advisorTerm(key, lang)).join('\n') });
  return blocks;
}

export async function advisorPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params, values } = context;
  const { userId, client } = await context.owner();
  const index = ADVISOR_CAPABILITIES.findIndex(item => item === params.get('capability'));
  if (index < 0) throw invalid(lang, 'اختر مستشاراً من القائمة.', 'Choose an advisor from the list.', 'Choisissez un conseiller.');
  const capability = ADVISOR_CAPABILITIES[index];
  const text = advisorCopy[lang];
  const keys = ASSUMPTIONS[capability] ?? [];
  const blocks: PageBlock[] = [];
  let message: string | undefined;
  if (context.action === 'analyze') {
    const input: Record<string, unknown> = { capability, currency: values.currency, month: values.month, save: true };
    for (const key of keys) {
      const value = numberFrom(values[key]);
      if (values[key]?.trim() && value === null) throw invalid(lang, `تأكد من الرقم في «${text[key]}».`, `Check the number in “${text[key]}”.`, `Vérifiez le nombre : ${text[key]}.`);
      input[key] = value ?? DEFAULTS[key];
    }
    const response = await runAdvisor(forwarded(context, '/api/economic-intelligence/advisor-plans', input));
    if (response.status === 400) throw invalid(lang, 'فيه رقم خارج الحدود المسموحة. راجع القيم.', 'One of the numbers is out of range. Check the values.', 'Une valeur est hors limites. Vérifiez les champs.');
    if (response.status === 429) throw new PageProblem('RATE_LIMITED', 429, say(lang, 'طلبات كثيرة. انتظر دقيقة وأعد المحاولة.', 'Too many requests. Wait a minute and retry.', 'Trop de demandes. Patientez une minute.'));
    if (!response.ok) throw unavailable(lang);
    blocks.push(...reportBlocks((await response.json() as { report: AdvisorReport }).report, lang));
    message = say(lang, 'انحسب التقرير وانحفظ في حسابك.', 'Report calculated and saved to your account.', 'Rapport calculé et enregistré.');
  } else {
    const response = await loadPlans(forwarded(context, '/api/economic-intelligence/advisor-plans'));
    if (!response.ok) throw unavailable(lang);
    const saved = (await response.json() as { plans: Array<{ report: AdvisorReport }> }).plans.find(plan => plan.report?.capability === capability);
    if (saved) blocks.push(...reportBlocks(saved.report, lang));
  }
  const profile = await client.from('profiles').select('preferred_currency,default_currency').eq('id', userId).maybeSingle();
  const currency = values.currency || profile.data?.preferred_currency || profile.data?.default_currency || 'KWD';
  const fields: PageField[] = [
    { key: 'month', type: 'month', required: true, label: text.month, value: values.month || new Date().toISOString().slice(0, 7) },
    { key: 'currency', type: 'choice', required: true, label: text.currency, value: currency, options: [...new Set([currency, ...MAJOR_CURRENCIES])].map(value => ({ value, label: value })) },
    ...keys.map((key): PageField => ({ key, type: 'number', label: text[key], value: values[key] ?? String(DEFAULTS[key]) })),
  ];
  const form: PageBlock = { kind: 'form', method: 'POST', action: 'analyze', title: blocks.length ? say(lang, 'احسب من جديد', 'Calculate again', 'Recalculer') : undefined, note: say(lang, ...NOTES[capability]), submit: say(lang, 'احسب التقرير', 'Calculate report', 'Calculer'), fields };
  return { title: name(index, lang), message, blocks: [...blocks, form] };
}

import { NextRequest } from 'next/server';
import { INVESTOR_TEXT } from '@/app/investment-offers/_text';
import { POST as submitListing } from '@/app/api/company-listings/route';
import { GET as loadListings } from '@/app/api/company-listings/owner/route';
import { calculateNextPaymentDate, effectivePaymentStatus, isDateInput, isPaymentOpen, monthlyEquivalent, nextOpenPayment, normalizeSubscriptionStatus, paymentStatusLabel, subscriptionStatusLabel, subscriptionTypeLabel, todayIso, type ClientRow, type PaymentRow, type SubscriptionRow } from '@/lib/businessSubscriptions';
import { COMPANY_CATEGORIES, type CompanyListing } from '@/lib/companyListings';
import { computeReadiness, type ReadinessCategoryId, type ReadinessStatus } from '@/lib/investor/readiness';
import { MAJOR_CURRENCIES } from '@/lib/mobile/pageCurrencies';
import type { MobileScreen, PageBlock } from '@/lib/mobile/pageContract';
import { CURRENCY, day, invalid, money, notSaved, numberFrom, PageProblem, plain, say, unavailable, UUID, type PageContext, type PageLang, type PageOwner } from './context';

const CLIENT_COLUMNS = 'id,user_id,full_name,phone,whatsapp,email,address,notes,color_tag,avatar_url,profile_photo_url,created_at,updated_at';
const SUBSCRIPTION_COLUMNS = 'id,user_id,client_id,amount,currency,subscription_type,custom_interval_days,start_date,next_payment_date,automatic_renewal,status,created_at,updated_at';
const PAYMENT_COLUMNS = 'id,user_id,client_id,subscription_id,amount_due,amount_paid,currency,due_date,paid_at,status,notes,created_at,updated_at';
const TYPES = ['monthly', 'weekly', 'quarterly', 'semi_annual', 'yearly'];

/** Amounts in different currencies are listed side by side, never added. */
function byCurrency(rows: Array<{ amount: number; currency: string | null }>, lang: PageLang) {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.currency || 'KWD', (totals.get(row.currency || 'KWD') ?? 0) + row.amount);
  return [...totals].map(([currency, total]) => money(total, currency, lang)).join(' · ') || plain(0, lang);
}

async function loadClients({ client, userId }: PageOwner, lang: PageLang, only?: string) {
  let clients = client.from('clients').select(CLIENT_COLUMNS).eq('user_id', userId);
  let subscriptions = client.from('subscriptions').select(SUBSCRIPTION_COLUMNS).eq('user_id', userId);
  let payments = client.from('payments').select(PAYMENT_COLUMNS).eq('user_id', userId);
  if (only) { clients = clients.eq('id', only); subscriptions = subscriptions.eq('client_id', only); payments = payments.eq('client_id', only); }
  const [a, b, c] = await Promise.all([clients.order('created_at', { ascending: false }).limit(500), subscriptions.order('created_at', { ascending: false }).limit(1000), payments.order('due_date', { ascending: false }).limit(1000)]);
  if (a.error || b.error || c.error) throw unavailable(lang);
  const subs = b.data as unknown as SubscriptionRow[], pays = c.data as unknown as PaymentRow[];
  return (a.data as unknown as ClientRow[]).map(row => ({ client: row, subscription: subs.find(item => item.client_id === row.id) ?? null, payments: pays.filter(item => item.client_id === row.id) }));
}

async function addClient(context: PageContext, { client, userId }: PageOwner) {
  const { lang, values } = context;
  const name = values.full_name?.trim().slice(0, 160), phone = values.phone?.trim().slice(0, 40), amount = numberFrom(values.amount);
  if (!name || !phone) throw invalid(lang, 'اكتب اسم العميل ورقمه.', 'Enter the client’s name and phone.', 'Saisissez le nom et le téléphone du client.');
  if (!amount || amount <= 0) throw invalid(lang, 'اكتب مبلغ الاشتراك.', 'Enter the subscription amount.', 'Saisissez le montant de l’abonnement.');
  if (!isDateInput(values.next_payment_date ?? '')) throw invalid(lang, 'اختر موعد الدفعة الجاية.', 'Choose the next payment date.', 'Choisissez la prochaine échéance.');
  if (!CURRENCY.test(values.currency ?? '') || !TYPES.includes(values.subscription_type)) throw invalid(lang, 'اختر العملة ونوع الاشتراك.', 'Choose the currency and billing period.', 'Choisissez la devise et la fréquence.');
  const created = await client.from('clients').insert({ user_id: userId, full_name: name, phone, email: values.email?.trim().slice(0, 180) || null, notes: values.notes?.trim().slice(0, 1000) || null }).select('id').single();
  if (created.error || !created.data) throw notSaved(lang);
  // A client without its subscription is a half-saved record, so a failure removes it again.
  const undo = async () => { await client.from('clients').delete().eq('id', created.data.id).eq('user_id', userId); throw notSaved(lang); };
  const subscription = await client.from('subscriptions').insert({ user_id: userId, client_id: created.data.id, amount, currency: values.currency, subscription_type: values.subscription_type, start_date: todayIso(), next_payment_date: values.next_payment_date, automatic_renewal: true, status: 'active' }).select('id').single();
  if (subscription.error || !subscription.data) return undo();
  const payment = await client.from('payments').insert({ user_id: userId, client_id: created.data.id, subscription_id: subscription.data.id, amount_due: amount, amount_paid: 0, currency: values.currency, due_date: values.next_payment_date, status: 'pending' });
  if (payment.error) return undo();
}

export async function clientsPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context;
  const owner = await context.owner();
  let message: string | undefined;
  if (context.action === 'add-client') {
    await addClient(context, owner);
    message = say(lang, 'انضاف العميل واشتراكه.', 'Client and subscription added.', 'Client et abonnement ajoutés.');
  }
  const bundles = await loadClients(owner, lang), today = todayIso();
  const active = bundles.map(bundle => bundle.subscription).filter((row): row is SubscriptionRow => Boolean(row) && normalizeSubscriptionStatus(row!.status) === 'active');
  const open = bundles.flatMap(bundle => bundle.payments).filter(isPaymentOpen);
  const overdue = open.filter(payment => payment.due_date < today);
  const due = (rows: PaymentRow[]) => byCurrency(rows.map(row => ({ amount: Math.max(0, Number(row.amount_due) - Number(row.amount_paid)), currency: row.currency })), lang);
  return {
    title: say(lang, 'اشتراكات العملاء', 'Client subscriptions', 'Abonnements clients'), message,
    blocks: [
      { kind: 'figures', items: [
        { label: say(lang, 'الدخل الشهري المتوقع', 'Expected monthly income', 'Revenu mensuel attendu'), value: byCurrency(active.map(row => ({ amount: monthlyEquivalent(row), currency: row.currency })), lang) },
        { label: say(lang, 'متأخر عليهم', 'Overdue', 'En retard'), value: due(overdue), detail: say(lang, `${plain(overdue.length, lang, 0)} دفعة`, `${overdue.length} payments`, `${overdue.length} paiements`), tone: overdue.length ? 'fall' : undefined },
        { label: say(lang, 'العملاء', 'Clients', 'Clients'), value: plain(bundles.length, lang, 0) }, { label: say(lang, 'اشتراكات نشطة', 'Active', 'Actifs'), value: plain(active.length, lang, 0) },
      ] },
      { kind: 'rows', title: say(lang, 'العملاء', 'Clients', 'Clients'), empty: say(lang, 'ما فيه عملاء. أضف أول عميل من تحت.', 'No clients. Add the first below.', 'Aucun client. Ajoutez le premier ci-dessous.'), items: bundles.map(({ client, subscription, payments }) => {
        const next = nextOpenPayment(payments), late = Boolean(next && next.due_date < today);
        return { id: client.id, title: client.full_name, detail: next ? `${late ? say(lang, 'متأخر من', 'Overdue since', 'En retard depuis') : say(lang, 'الدفعة الجاية', 'Next payment', 'Prochaine échéance')} ${day(next.due_date, lang)}` : subscription ? subscriptionStatusLabel(subscription.status, lang) : undefined,
          value: subscription ? money(Number(subscription.amount), subscription.currency || 'KWD', lang) : undefined, valueDetail: subscription ? subscriptionTypeLabel(subscription.subscription_type, lang) : undefined, tone: late ? 'fall' as const : undefined, link: { page: 'client', params: { id: client.id } } };
      }) },
      { kind: 'form', method: 'POST', action: 'add-client', title: say(lang, 'عميل جديد', 'New client', 'Nouveau client'), submit: say(lang, 'احفظ العميل', 'Save client', 'Enregistrer'), fields: [
        { key: 'full_name', type: 'text', required: true, label: say(lang, 'الاسم', 'Name', 'Nom') }, { key: 'phone', type: 'text', required: true, label: say(lang, 'رقم الهاتف', 'Phone', 'Téléphone') },
        { key: 'amount', type: 'number', required: true, label: say(lang, 'مبلغ الاشتراك', 'Subscription amount', 'Montant') },
        { key: 'currency', type: 'choice', label: say(lang, 'العملة', 'Currency', 'Devise'), value: 'KWD', options: MAJOR_CURRENCIES.map(value => ({ value, label: value })) },
        { key: 'subscription_type', type: 'choice', label: say(lang, 'كل متى؟', 'How often?', 'Fréquence'), value: 'monthly', options: TYPES.map(value => ({ value, label: subscriptionTypeLabel(value, lang) })) },
        { key: 'next_payment_date', type: 'date', required: true, label: say(lang, 'موعد الدفعة الجاية', 'Next payment date', 'Prochaine échéance'), value: today },
        { key: 'email', type: 'text', label: say(lang, 'البريد (اختياري)', 'Email (optional)', 'E-mail (facultatif)') }, { key: 'notes', type: 'multiline', label: say(lang, 'ملاحظات', 'Notes', 'Notes') },
      ] },
    ],
  };
}

type Bundle = Awaited<ReturnType<typeof loadClients>>[number];

/** Same steps as the website: mark it paid, record it as income, then open the next payment. */
async function markPaid(context: PageContext, { client, userId }: PageOwner, bundle: Bundle) {
  const { lang } = context, payment = bundle.payments.find(row => row.id === context.id);
  if (!payment || !isPaymentOpen(payment)) throw invalid(lang, 'هذي الدفعة مسجلة من قبل.', 'That payment is already recorded.', 'Ce paiement est déjà enregistré.');
  const amount = Number(payment.amount_due), currency = payment.currency || 'KWD';
  // The old status is part of the condition, so a second tap cannot record the income twice.
  const paid = await client.from('payments').update({ status: 'paid', amount_paid: amount, paid_at: new Date().toISOString() }).eq('id', payment.id).eq('user_id', userId).eq('status', payment.status ?? 'pending').select('id');
  if (paid.error || !paid.data?.length) throw notSaved(lang);
  const [history, income] = await Promise.all([
    client.from('payment_history').insert({ user_id: userId, payment_id: payment.id, client_id: bundle.client.id, subscription_id: payment.subscription_id, action: 'paid', amount, currency, metadata: { previousStatus: payment.status, nextStatus: 'paid' } }),
    client.from('monthly_income_sources').insert({ user_id: userId, category: 'business_subscription', label: `Subscription payment - ${bundle.client.full_name}`, amount, currency, income_type: 'business_subscription', status: 'received', received_date: todayIso(), source_name: 'business_subscriptions', notes: `Client: ${bundle.client.full_name}; Payment: ${payment.id}`, is_recurring: false, calculation_mode: 'full_month', start_date: todayIso(), is_active: true }),
  ]);
  const subscription = bundle.subscription;
  let renewed = true;
  if (subscription && normalizeSubscriptionStatus(subscription.status) === 'active' && subscription.automatic_renewal !== false) {
    const next = calculateNextPaymentDate(payment.due_date, subscription.subscription_type, subscription.custom_interval_days);
    const moved = await client.from('subscriptions').update({ next_payment_date: next }).eq('id', subscription.id).eq('user_id', userId);
    const exists = bundle.payments.some(row => row.subscription_id === subscription.id && row.due_date === next);
    const created = exists ? { error: null } : await client.from('payments').insert({ user_id: userId, client_id: bundle.client.id, subscription_id: subscription.id, amount_due: subscription.amount, amount_paid: 0, currency: subscription.currency || 'KWD', due_date: next, status: 'pending' });
    renewed = !moved.error && !created.error;
  }
  if (income.error) return say(lang, 'انسجلت الدفعة، لكن ما انضافت للدخل. أضفها يدوياً.', 'Payment recorded, but not added to income. Add it by hand.', 'Paiement enregistré, mais non ajouté aux revenus. Ajoutez-le manuellement.');
  if (history.error || !renewed) return say(lang, 'انسجلت الدفعة في الدخل، لكن راجع موعد الدفعة الجاية.', 'Payment recorded as income, but check the next payment date.', 'Paiement enregistré en revenu ; vérifiez la prochaine échéance.');
  return say(lang, 'انسجلت الدفعة وانضافت لدخلك.', 'Payment recorded and added to your income.', 'Paiement enregistré et ajouté à vos revenus.');
}

export async function clientPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, id = params.get('id') ?? '';
  const owner = await context.owner();
  if (!UUID.test(id)) throw invalid(lang, 'العميل غير موجود.', 'That client does not exist.', 'Ce client n’existe pas.');
  const read = async () => { const [bundle] = await loadClients(owner, lang, id); if (!bundle) throw invalid(lang, 'العميل غير موجود.', 'That client does not exist.', 'Ce client n’existe pas.'); return bundle; };
  let bundle = await read(), message: string | undefined;
  if (context.action === 'mark-paid') message = await markPaid(context, owner, bundle);
  else if (context.action === 'set-status' && bundle.subscription) {
    if (!['active', 'paused', 'cancelled'].includes(context.values.status)) throw invalid(lang, 'اختر الحالة.', 'Choose a status.', 'Choisissez un statut.');
    const updated = await owner.client.from('subscriptions').update({ status: context.values.status }).eq('id', bundle.subscription.id).eq('user_id', owner.userId);
    if (updated.error) throw notSaved(lang);
    message = say(lang, 'تحدثت حالة الاشتراك.', 'Subscription updated.', 'Abonnement mis à jour.');
  }
  if (context.action) bundle = await read();
  const { client, subscription, payments } = bundle;
  return {
    title: client.full_name, message,
    blocks: [
      ...(subscription ? [{ kind: 'headline' as const, label: subscriptionTypeLabel(subscription.subscription_type, lang), value: money(Number(subscription.amount), subscription.currency || 'KWD', lang), detail: subscriptionStatusLabel(subscription.status, lang) }] : []),
      { kind: 'rows', items: [{ id: 'phone', title: say(lang, 'الهاتف', 'Phone', 'Téléphone'), value: client.phone }, ...(client.email ? [{ id: 'email', title: say(lang, 'البريد', 'Email', 'E-mail'), value: client.email }] : []), ...(client.notes ? [{ id: 'notes', title: say(lang, 'ملاحظات', 'Notes', 'Notes'), detail: client.notes }] : [])] },
      { kind: 'rows', title: say(lang, 'الدفعات', 'Payments', 'Paiements'), empty: say(lang, 'ما فيه دفعات.', 'No payments.', 'Aucun paiement.'), items: payments.slice(0, 60).map(payment => {
        const status = effectivePaymentStatus(payment);
        return { id: payment.id, title: day(payment.due_date, lang), detail: paymentStatusLabel(status, lang), value: money(Number(payment.amount_due), payment.currency || 'KWD', lang), tone: status === 'paid' ? 'rise' as const : status === 'overdue' ? 'fall' as const : undefined,
          actions: isPaymentOpen(payment) ? [{ action: 'mark-paid', id: payment.id, label: say(lang, 'استلمتها', 'Mark as received', 'Marquer comme reçu'), confirm: say(lang, 'تسجل الدفعة كمستلمة وتضيفها لدخلك؟', 'Record this payment as received and add it to your income?', 'Enregistrer ce paiement comme reçu et l’ajouter à vos revenus ?') }] : undefined };
      }) },
      ...(subscription ? [{ kind: 'form' as const, method: 'POST' as const, action: 'set-status', title: say(lang, 'حالة الاشتراك', 'Subscription status', 'Statut de l’abonnement'), submit: say(lang, 'حدّث الحالة', 'Update status', 'Mettre à jour'), fields: [{ key: 'status', type: 'choice' as const, label: say(lang, 'الحالة', 'Status', 'Statut'), value: normalizeSubscriptionStatus(subscription.status), options: ['active', 'paused', 'cancelled'].map(value => ({ value, label: subscriptionStatusLabel(value, lang) })) }] }] : []),
    ],
  };
}

type Row = Record<string, unknown>;
const OFFER_TABLES = ['project_feasibility_studies', 'project_financial_models', 'project_funding_readiness', 'project_pitch_decks', 'project_strategic_documents', 'project_documents', 'project_risks', 'project_investor_links'] as const;
const CATEGORY_TEXT: Record<ReadinessCategoryId, keyof typeof INVESTOR_TEXT.ar> = { profile: 'categoryProfile', business_model: 'categoryBusinessModel', market: 'categoryMarket', financials: 'categoryFinancials', pitch_deck: 'categoryPitchDeck', documents: 'categoryDocuments', risks: 'categoryRisks', funding_request: 'categoryFundingRequest', investor_contact: 'categoryInvestorContact' };
const STATUS_TEXT: Record<ReadinessStatus, keyof typeof INVESTOR_TEXT.ar> = { complete: 'statusComplete', partial: 'statusPartial', missing: 'statusMissing', blocked: 'statusBlocked', needs_review: 'statusNeedsReview' };

export async function offersPage(context: PageContext): Promise<MobileScreen> {
  const { lang } = context, owner = await context.owner(), text = INVESTOR_TEXT[lang];
  const projects = await owner.client.from('projects').select('id,name').eq('user_id', owner.userId).order('created_at', { ascending: false }).limit(200);
  if (projects.error) throw unavailable(lang);
  return {
    title: say(lang, 'عروض الاستثمار', 'Investment offers', 'Offres d’investissement'),
    blocks: [
      { kind: 'text', body: say(lang, 'اختر مشروعاً عشان تشوف جاهزيته للمستثمرين وش الناقص فيه.', 'Choose a project to see how ready it is for investors and what is missing.', 'Choisissez un projet pour voir sa préparation et ce qui manque.') },
      { kind: 'rows', empty: say(lang, 'ما فيه مشاريع. أضف مشروعاً أولاً.', 'No projects. Add one first.', 'Aucun projet. Ajoutez-en un.'), items: projects.data.map(row => ({ id: String(row.id), title: String(row.name ?? text.notRecorded), link: { page: 'offer', params: { id: String(row.id) } } })) },
    ],
  };
}

export async function offerPage(context: PageContext): Promise<MobileScreen> {
  const { lang, params } = context, owner = await context.owner(), text = INVESTOR_TEXT[lang] as unknown as Record<string, string>, id = params.get('id') ?? '';
  const missing = () => invalid(lang, 'المشروع غير موجود.', 'That project does not exist.', 'Ce projet n’existe pas.');
  if (!UUID.test(id)) throw missing();
  const [project, ...tables] = await Promise.all([
    owner.client.from('projects').select('*').eq('id', id).eq('user_id', owner.userId).maybeSingle(),
    ...OFFER_TABLES.map(table => owner.client.from(table).select('*').eq('user_id', owner.userId).eq('project_id', id).order('created_at', { ascending: false }).limit(500)),
  ]);
  if (project.error || tables.some(result => result.error)) throw unavailable(lang);
  if (!project.data) throw missing();
  const [feasibility, model, funding, deck, strategic, documents, risks, links] = tables.map(result => (result.data ?? []) as Row[]);
  const profile = await owner.client.from('profiles').select('email').eq('id', owner.userId).maybeSingle();
  const report = computeReadiness({ project: project.data, feasibility: feasibility[0] ?? null, financialModel: model[0] ?? null, funding: funding[0] ?? null, pitchDeck: deck[0] ?? null, documents: [...strategic, ...documents], risks, links, contactEmail: profile.data?.email ?? null });
  const active = links.filter(link => !link.revoked_at);
  const gaps = report.categories.flatMap(category => category.missingCheckIds.map(check => ({ id: check, title: text[`check_${check}`] ?? check, detail: text[CATEGORY_TEXT[category.id]] })));
  const blocks: PageBlock[] = [
    { kind: 'headline', label: say(lang, 'جاهزية العرض', 'Offer readiness', 'Préparation de l’offre'), value: `${plain(report.score, lang, 0)}%`, share: report.score / 100, detail: text[STATUS_TEXT[report.status]] },
    { kind: 'bars', title: say(lang, 'الأقسام', 'Sections', 'Sections'), items: report.categories.map(category => ({ label: text[CATEGORY_TEXT[category.id]], value: `${plain(category.percent, lang, 0)}%`, share: category.percent / 100 })) },
    { kind: 'rows', title: say(lang, 'الناقص', 'What is missing', 'Ce qui manque'), empty: say(lang, 'العرض مكتمل.', 'The offer is complete.', 'L’offre est complète.'), items: gaps },
    { kind: 'figures', items: [{ label: say(lang, 'المستندات', 'Documents', 'Documents'), value: plain(strategic.length + documents.length, lang, 0) }, { label: say(lang, 'المخاطر المسجلة', 'Recorded risks', 'Risques enregistrés'), value: plain(risks.length, lang, 0) }, { label: say(lang, 'روابط مشاركة نشطة', 'Active share links', 'Liens de partage actifs'), value: plain(active.length, lang, 0) }] },
  ];
  return { title: String(project.data.name ?? text.notRecorded), blocks };
}

function listingRequest(context: PageContext, body?: unknown) {
  const headers = new Headers({ authorization: context.request.headers.get('authorization') ?? '' });
  if (body) headers.set('content-type', 'application/json');
  return new NextRequest(new URL('/api/company-listings', context.request.url), { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
}
const categoryName = (category: string, lang: PageLang) => ({ investment: say(lang, 'استثمار', 'Investment', 'Investissement'), trading: say(lang, 'تداول', 'Trading', 'Trading'), accounting: say(lang, 'محاسبة', 'Accounting', 'Comptabilité'), feasibility: say(lang, 'دراسة جدوى', 'Feasibility', 'Faisabilité'), financial_consulting: say(lang, 'استشارات مالية', 'Financial consulting', 'Conseil financier') } as Record<string, string>)[category] ?? category;
const listingStatus = (status: string, lang: PageLang) => ({ pending_review: say(lang, 'قيد المراجعة', 'In review', 'En cours d’examen'), approved: say(lang, 'منشورة', 'Published', 'Publiée'), rejected: say(lang, 'مرفوضة', 'Rejected', 'Refusée'), needs_changes: say(lang, 'تحتاج تعديل', 'Needs changes', 'À modifier'), inactive: say(lang, 'موقوفة', 'Inactive', 'Inactive') } as Record<string, string>)[status] ?? status;

export async function companiesPage(context: PageContext): Promise<MobileScreen> {
  const { lang, values } = context;
  await context.owner();
  let message: string | undefined;
  if (context.action === 'submit-company') {
    const name = values.companyName?.trim();
    if (!name || !(COMPANY_CATEGORIES as readonly string[]).includes(values.category)) throw invalid(lang, 'اكتب اسم الشركة واختر نوعها.', 'Enter the company name and choose its type.', 'Saisissez le nom et le type de l’entreprise.');
    const keys = ['companyName', 'category', 'country', 'city', 'shortDescription', 'websiteUrl', 'email', 'phone'];
    const response = await submitListing(listingRequest(context, Object.fromEntries(keys.map(key => [key, values[key]?.trim() ?? '']))));
    if (response.status === 402) throw new PageProblem('PLAN_REQUIRED', 402, say(lang, 'إضافة شركة للدليل تحتاج باقة الشركات في حسابك.', 'Listing a company needs the company plan on your account.', 'L’ajout d’une entreprise nécessite l’offre entreprise sur votre compte.'));
    if (response.status === 400) throw invalid(lang, 'راجع البيانات: الموقع يبدأ بـ https، والهاتف بمفتاح الدولة مثل ‎+965.', 'Check the details: the website starts with https and the phone with a country code such as +965.', 'Vérifiez les données : site en https et téléphone avec indicatif, par exemple +965.');
    if (!response.ok) throw notSaved(lang);
    message = say(lang, 'وصل طلبك وهو قيد المراجعة.', 'Your request arrived and is in review.', 'Votre demande est en cours d’examen.');
  }
  const response = await loadListings(listingRequest(context));
  if (!response.ok) throw unavailable(lang);
  const { items } = await response.json() as { items: CompanyListing[] };
  return {
    title: say(lang, 'شركاتي', 'My companies', 'Mes entreprises'), message,
    blocks: [
      { kind: 'rows', empty: say(lang, 'ما أضفت شركة للدليل.', 'You have not listed a company.', 'Aucune entreprise ajoutée.'), items: items.map(item => ({ id: item.id, title: item.company_name, detail: [categoryName(item.category, lang), item.city, item.country].filter(Boolean).join(' · '), value: listingStatus(item.status, lang), tone: item.status === 'approved' ? 'rise' as const : item.status === 'rejected' ? 'fall' as const : undefined })) },
      { kind: 'form', method: 'POST', action: 'submit-company', title: say(lang, 'أضف شركة للدليل', 'List a company', 'Ajouter une entreprise'), submit: say(lang, 'أرسل للمراجعة', 'Send for review', 'Envoyer pour examen'), note: say(lang, 'تحتاج باقة الشركات. نراجع الطلب قبل النشر.', 'Needs the company plan. Requests are reviewed before publishing.', 'Nécessite l’offre entreprise. Chaque demande est examinée.'), fields: [
        { key: 'companyName', type: 'text', required: true, label: say(lang, 'اسم الشركة', 'Company name', 'Nom de l’entreprise') }, { key: 'category', type: 'choice', required: true, label: say(lang, 'النوع', 'Type', 'Type'), value: 'investment', options: COMPANY_CATEGORIES.map(value => ({ value, label: categoryName(value, lang) })) },
        { key: 'country', type: 'text', label: say(lang, 'الدولة', 'Country', 'Pays') }, { key: 'city', type: 'text', label: say(lang, 'المدينة', 'City', 'Ville') }, { key: 'shortDescription', type: 'multiline', label: say(lang, 'نبذة قصيرة', 'Short description', 'Brève description') },
        { key: 'websiteUrl', type: 'text', label: say(lang, 'الموقع', 'Website', 'Site web'), placeholder: 'https://' }, { key: 'email', type: 'text', label: say(lang, 'البريد', 'Email', 'E-mail') }, { key: 'phone', type: 'text', label: say(lang, 'الهاتف', 'Phone', 'Téléphone'), placeholder: '+965' },
      ] },
    ],
  };
}

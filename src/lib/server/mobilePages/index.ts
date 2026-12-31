import { z } from 'zod';
import { MOBILE_PAGE_VERSION } from '@/lib/mobile/pageContract';
import { mobileAccess, mobileResponse } from '@/lib/server/mobileAccess';
import { rateLimitRequest } from '@/lib/server/rateLimiter';
import { analysisPage, analystPage, shariahPage } from './analysis';
import { assetPage } from './asset';
import { clientPage, clientsPage, companiesPage, offerPage, offersPage } from './business';
import { businessTodayPage, collectPage, invoiceNewPage, invoicePage, profitPage } from './trade';
import { sfmerPage } from './community';
import { PageProblem, say, type PageBuilder, type PageLang, type PageOwner } from './context';
import { calendarPage, integrationsPage, marketsPage } from './directory';
import { charityPage, charityProjectPage, charityProjectsPage, khumsPage, khumsYearPage } from './giving';
import { ebooksPage, theoriesPage, theoryPage } from './library';
import { listenPage, monthlyBuyPage, stressPage } from './investingMore';
import { goalPage, yearPage } from './moneyMore';
import { cashPage, customerFilesPage, customerPage, quoteNewPage, quotePage, quotesPage } from './tradeMore';
import { beforeBuyPage, comparePage, investorTodayPage } from './investing';
import { aheadPage, budgetPage, expenseAddPage, financeTodayPage, spendingPage } from './money';
import { goldPage, oilPage, realEstatePage, simulatorPage } from './markets';
import { advisorPage, advisorsPage, monthClosePage } from './planning';
import { holdingEditPage, holdingPage, portfolioPage } from './portfolio';
import { commandPage, performancePage, recommendationsPage, scannerPage, scanResultPage, signalsBriefPage, tradeAddPage } from './trader';
import { followPage, positionSizePage, tradeAlertsPage, tradePage } from './traderTools';

export const MOBILE_PAGES: Record<string, PageBuilder> = {
  'month-close': monthClosePage, khums: khumsPage, 'khums-year': khumsYearPage, charity: charityPage, 'charity-projects': charityProjectsPage, 'charity-project': charityProjectPage,
  advisors: advisorsPage, advisor: advisorPage, theories: theoriesPage, theory: theoryPage, ebooks: ebooksPage,
  command: commandPage, recommendations: recommendationsPage, scanner: scannerPage, 'scan-result': scanResultPage, performance: performancePage, 'trade-add': tradeAddPage, 'signals-brief': signalsBriefPage,
  follow: followPage, trade: tradePage, 'position-size': positionSizePage, 'trade-alerts': tradeAlertsPage,
  gold: goldPage, oil: oilPage, 'real-estate': realEstatePage, simulator: simulatorPage, sfmer: sfmerPage,
  markets: marketsPage, calendar: calendarPage, integrations: integrationsPage,
  portfolio: context => portfolioPage(context), holding: holdingPage, 'holding-edit': holdingEditPage,
  asset: assetPage, analyst: analystPage, analysis: analysisPage, shariah: shariahPage,
  'finance-today': financeTodayPage, 'expense-add': expenseAddPage, budget: budgetPage, spending: spendingPage, ahead: aheadPage,
  'investor-today': investorTodayPage, 'before-buy': beforeBuyPage, compare: comparePage,
  'business-today': businessTodayPage, 'invoice-new': invoiceNewPage, invoice: invoicePage, collect: collectPage, profit: profitPage,
  year: yearPage, goal: goalPage, stress: stressPage, 'monthly-buy': monthlyBuyPage, listen: listenPage,
  customer: customerPage, 'customer-files': customerFilesPage, cash: cashPage, quote: quotePage, quotes: quotesPage, 'quote-new': quoteNewPage,
  offers: offersPage, offer: offerPage, clients: clientsPage, client: clientPage, companies: companiesPage,
};

const bodySchema = z.object({
  action: z.string().regex(/^[a-z][a-z-]{1,40}$/),
  id: z.string().max(80).nullish(),
  reason: z.string().max(1000).nullish(),
  values: z.record(z.string().regex(/^[A-Za-z_]{1,40}$/), z.string().max(4000)).optional(),
}).strict();

/** Mobile sign-in problems arrive as ready responses; carrying one keeps its status. */
class AccessProblem extends Error {
  constructor(public response: Response) { super('ACCESS'); }
}

export async function handleMobilePage(request: Request, page: string): Promise<Response> {
  const params = new URL(request.url).searchParams, requested = params.get('lang');
  const lang: PageLang = requested === 'en' || requested === 'fr' ? requested : 'ar';
  const problem = (code: string, status: number, message: string) => mobileResponse({ ok: false, code, message }, status);
  const build = Object.hasOwn(MOBILE_PAGES, page) ? MOBILE_PAGES[page] : undefined;
  if (!build) return problem('NOT_FOUND', 404, say(lang, 'القسم غير موجود. حدّث التطبيق.', 'That section does not exist. Update the app.', 'Section introuvable. Mettez l’application à jour.'));
  const limited = rateLimitRequest(request, { max: 120, prefix: 'mobile-pages' });
  if (limited) return limited;
  let body: z.infer<typeof bodySchema> | null = null;
  if (request.method === 'POST') {
    const raw = await request.text();
    let input: unknown = null;
    try { input = raw.length <= 32768 ? JSON.parse(raw) : null; } catch { input = null; }
    const parsed = bodySchema.safeParse(input);
    if (!parsed.success) return problem('INVALID_REQUEST', 400, say(lang, 'البيانات المرسلة غير صحيحة.', 'The submitted data is not valid.', 'Les données envoyées ne sont pas valides.'));
    body = parsed.data;
  }
  let owner: Promise<PageOwner> | null = null;
  const signIn = async (): Promise<PageOwner> => {
    const access = await mobileAccess(request);
    if (access.response) throw new AccessProblem(access.response);
    return { userId: access.userId, email: access.email, client: access.client };
  };
  try {
    const screen = await build({
      request, lang, params, action: body?.action ?? null, id: body?.id ?? null, reason: body?.reason ?? null, values: body?.values ?? {},
      owner: () => (owner ??= signIn()),
    });
    return mobileResponse({ ok: true, version: MOBILE_PAGE_VERSION, screen });
  } catch (error) {
    if (error instanceof AccessProblem) return error.response;
    if (error instanceof PageProblem) return problem(error.code, error.status, error.text);
    console.error('[mobile/pages] failed', { page, name: error instanceof Error ? error.name : 'unknown' });
    return problem('LOAD_UNAVAILABLE', 503, say(lang, 'تعذر تحميل البيانات. أعد المحاولة بعد قليل.', 'The data could not be loaded. Try again shortly.', 'Impossible de charger les données. Réessayez bientôt.'));
  }
}

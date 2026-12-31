import 'server-only';
import { change, money, plain, say, type PageLang } from './mobilePages/context';
import { DROP_PERCENT } from './portfolioAlert';
import type { PortfolioInsight, PortfolioNote } from './portfolioInsight';

/** The words of the portfolio page, shared by the website and the phone apps. */
export function concentrationWords(insight: PortfolioInsight, currency: string, lang: PageLang): { title: string; body: string } | null {
  if (!insight.concentrated) return null;
  const { name, property, share } = insight.concentrated, part = `${plain(share * 100, lang, 0)}%`, quick = money(insight.sellable, currency, lang);
  return {
    title: say(lang, `${part} من محفظتك في «${name}».`, `${part} of your portfolio is in “${name}”.`, `${part} de votre portefeuille est dans « ${name} ».`),
    body: property ? say(lang, `لو احتجت فلوس بسرعة، اللي تقدر تبيعه خلال أيام ${quick} بس.`, `If you need money quickly, only ${quick} can be sold within days.`, `En cas de besoin rapide, seuls ${quick} peuvent être vendus en quelques jours.`)
      : say(lang, 'أي نزول فيه يأثر على المحفظة كلها.', 'Any fall in it moves the whole portfolio.', 'Sa baisse affecterait tout le portefeuille.'),
  };
}

const months = (count: number, lang: PageLang) => lang === 'ar' ? count > 10 ? `${count} شهر` : `${count} شهور` : lang === 'fr' ? `${count} mois` : `${count} months`;

export function noteWords(note: PortfolioNote, lang: PageLang): { title: string; detail: string; action: string } {
  if (note.kind === 'old-value') return {
    title: note.months === null ? say(lang, `تقييم «${note.name}» بدون تاريخ`, `The value of “${note.name}” has no date`, `La valeur de « ${note.name} » n’est pas datée`) : say(lang, `تقييم «${note.name}» من ${months(note.months, lang)}`, `“${note.name}” was valued ${months(note.months, lang)} ago`, `« ${note.name} » évalué il y a ${months(note.months, lang)}`),
    detail: note.atCost ? say(lang, 'باقي على سعر الشراء، فربحك الحقيقي مو معروف.', 'Still at its purchase price, so the real gain is unknown.', 'Toujours au prix d’achat : le gain réel est inconnu.') : say(lang, 'قيمته الحالية ممكن تكون مختلفة.', 'Its value may have changed.', 'Sa valeur a pu changer.'),
    action: say(lang, 'حدّث التقييم', 'Update', 'Actualiser'),
  };
  if (note.kind === 'split') return {
    title: say(lang, `${note.symbol} موزع على أكثر من منصة`, `${note.symbol} is on more than one platform`, `${note.symbol} est sur plusieurs plateformes`),
    detail: note.places.map(place => place.profitPercent === null ? place.platform : `${place.platform} ${change(place.profitPercent, lang)}`).join(say(lang, '، ', ', ', ', ')),
    action: say(lang, 'قارن', 'Compare', 'Comparer'),
  };
  return {
    title: say(lang, `سعر ${note.name} يحتاج تأكيد`, `Check the price of ${note.name}`, `Vérifiez le cours de ${note.name}`),
    detail: say(lang, 'أكثر من عملة بنفس الرمز، فما نحسب نسبة ربحه.', 'Several coins share this code, so its gain is not counted.', 'Plusieurs cryptos partagent ce code : son gain n’est pas calculé.'),
    action: say(lang, 'راجعه', 'Review', 'Vérifier'),
  };
}

export const alertWords = (lang: PageLang) => ({
  title: say(lang, `نبهني إذا نزلت أسهمي ${DROP_PERCENT}%`, `Tell me if my holdings fall ${DROP_PERCENT}%`, `M’avertir si mes titres baissent de ${DROP_PERCENT} %`),
  detail: say(lang, 'على مجموع أسهمك وعملاتك من يوم تفعله، ونفحصه كل ساعة.', 'On all your stocks and coins together from the day you turn it on, checked hourly.', 'Sur l’ensemble de vos actions et cryptos dès l’activation, vérifié chaque heure.'),
});
export const comparisonWords = (count: number, lang: PageLang) => ({
  title: say(lang, 'أسهمك مقابل السوق', 'Your holdings against the market', 'Vos titres face au marché'),
  mine: say(lang, 'أسهمك والرقمية', 'Your stocks and coins', 'Vos actions et cryptos'), market: 'S&P 500',
  note: say(lang, `لو حطيت نفس المبالغ في مؤشر S&P 500 بنفس أيام الشراء. المقارنة على ${count} من سجلاتك اللي اشتريتها خلال سنة، بسعر الصرف الحالي.`, `The same money put into the S&P 500 on the same days. Covers ${count} of your records bought within a year, at today’s exchange rate.`, `Les mêmes montants placés dans le S&P 500 aux mêmes dates. Porte sur ${count} de vos lignes achetées depuis un an, au taux de change actuel.`),
});

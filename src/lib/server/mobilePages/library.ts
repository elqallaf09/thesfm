import { FINANCIAL_THEORIES, FINANCIAL_THEORY_CATEGORIES } from '@/lib/financial-theories';
import { EBOOK_CATEGORY_LABELS, EBOOK_LANGUAGE_LABELS, ebooks } from '@/lib/mobile/ebooks';
import type { MobileScreen } from '@/lib/mobile/pageContract';
import { invalid, plain, say, type PageContext } from './context';

export async function theoriesPage({ lang, params }: PageContext): Promise<MobileScreen> {
  const category = FINANCIAL_THEORY_CATEGORIES.find(item => item.id === params.get('category'))?.id ?? 'all';
  const items = FINANCIAL_THEORIES.filter(theory => category === 'all' || theory.category === category);
  return {
    title: say(lang, 'النظريات المالية', 'Financial theories', 'Théories financières'),
    blocks: [
      { kind: 'form', method: 'GET', submit: say(lang, 'عرض', 'Show', 'Afficher'), fields: [{ key: 'category', type: 'choice', label: say(lang, 'الموضوع', 'Topic', 'Thème'), value: category, options: FINANCIAL_THEORY_CATEGORIES.map(item => ({ value: item.id, label: item.label[lang] })) }] },
      { kind: 'rows', items: items.map(theory => ({ id: theory.id, title: theory.title[lang], detail: theory.short[lang], link: { page: 'theory', params: { id: theory.id } } })) },
    ],
  };
}

export async function theoryPage({ lang, params }: PageContext): Promise<MobileScreen> {
  const theory = FINANCIAL_THEORIES.find(item => item.id === params.get('id'));
  if (!theory) throw invalid(lang, 'النظرية غير موجودة.', 'That theory does not exist.', 'Cette théorie n’existe pas.');
  const table = theory.tableRows?.[lang] ?? [], examples = theory.examples?.[lang] ?? [];
  return {
    title: theory.title[lang],
    blocks: [
      { kind: 'text', body: [theory.short[lang], ...theory.details[lang]].join('\n\n') },
      ...(table.length ? [{ kind: 'rows' as const, items: table.map((row, index) => ({ id: String(index), title: row.label, detail: row.value })) }] : []),
      ...(examples.length ? [{ kind: 'rows' as const, title: say(lang, 'أمثلة', 'Examples', 'Exemples'), items: examples.map((text, index) => ({ id: String(index), title: text })) }] : []),
      { kind: 'text', title: say(lang, 'الخلاصة', 'Takeaway', 'À retenir'), body: theory.keyTakeaway[lang] },
    ],
  };
}

export async function ebooksPage({ lang, request }: PageContext): Promise<MobileScreen> {
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim() || new URL(request.url).origin;
  return {
    title: say(lang, 'الكتب الإلكترونية', 'E-books', 'Livres numériques'),
    blocks: [{ kind: 'rows', items: ebooks.map(book => ({
      id: book.id, title: book.title[lang], detail: [EBOOK_CATEGORY_LABELS[book.category][lang], EBOOK_LANGUAGE_LABELS[book.language][lang], book.pages ? say(lang, `${plain(book.pages, lang, 0)} صفحة`, `${book.pages} pages`, `${book.pages} pages`) : ''].filter(Boolean).join(' · '),
      url: new URL(book.fileUrl, site).toString(),
    })) }],
  };
}

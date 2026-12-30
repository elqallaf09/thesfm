import type { ReactNode } from 'react';
import { pageMetadata } from '@/lib/seo';

export function generateMetadata() {
  return pageMetadata({
    title: 'الأسئلة الشائعة | THE SFM',
    description: 'إجابات قصيرة عن THE SFM: البيانات، حاسبة الزكاة، اللغات، الخصوصية، حسابات الشركات والتواصل مع الدعم.',
    path: '/faq',
  });
}

export default function FaqLayout({ children }: { children: ReactNode }) {
  return children;
}

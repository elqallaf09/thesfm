import { PublicFaqPage } from '@/components/public/PublicFaqPage';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';

export default function FaqPage() {
  return <PublicFaqPage languageControl={<LanguageSwitcher variant="gold" compact />} />;
}

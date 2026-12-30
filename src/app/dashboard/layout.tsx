import type { ReactNode } from 'react';
import { DashboardDataProvider } from '@/components/finance/DashboardDataProvider';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <DashboardDataProvider>{children}</DashboardDataProvider>;
}

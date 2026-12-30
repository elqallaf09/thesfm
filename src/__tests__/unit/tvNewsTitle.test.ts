import { expect, it } from 'vitest';
import { tvNewsTitle } from '@/lib/markets-tv/newsPhoto';

it('drops the dash left by notices that name no company', () => {
  expect(tvNewsTitle('- عطلة رأس السنة الميلادية لعام 2027')).toBe('عطلة رأس السنة الميلادية لعام 2027');
  expect(tvNewsTitle('بيتك - موافقة بنك الكويت المركزي')).toBe('بيتك - موافقة بنك الكويت المركزي');
  expect(tvNewsTitle('-0.5% for US stocks')).toBe('-0.5% for US stocks');
  expect(tvNewsTitle('-')).toBe('-');
});

import { expect, it } from 'vitest';
import { TV_NEWS_GROUPS, TV_NEWS_TOPICS } from '@/lib/markets-tv/newsReceiver';

it('puts every news channel in exactly one menu group', () => {
  const grouped = TV_NEWS_GROUPS.flatMap(group => [...group.channels]);
  expect([...grouped, 'news'].sort()).toEqual([...TV_NEWS_TOPICS].sort());
});

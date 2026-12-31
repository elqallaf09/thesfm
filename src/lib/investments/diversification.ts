/** Several categories spread the risk only when no single holding is most of the money. */
export function diversificationText(t: (key: string) => string, values: Array<number | null>, categories: number): string {
  const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0), largest = Math.max(0, ...values.map(value => value ?? 0));
  const key = total > 0 && largest / total >= 0.5 ? 'invest_insights_oneHoldingLeads' : categories >= 4 ? 'invest_insights_wellDiversified' : 'invest_insights_diversifyMore';
  return t(key).replace('{count}', String(categories)).replace('{pct}', total > 0 ? (largest / total * 100).toFixed(0) : '0');
}

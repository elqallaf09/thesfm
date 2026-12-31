import type { StockAnalysisResult } from './types';

/** Raised whenever the publishing rules change, so a record never mixes two sets of rules. */
export const SIGNAL_RULES = 2;

/** Figures behind one reading, stored beside its score so lists can be sorted and counted by them. */
export type ScanMeasures = {
  rules: number;
  gate: NonNullable<StockAnalysisResult['gate']>;
  trend: StockAnalysisResult['technicals']['trend'];
  hitRate: number | null;
  cases: number;
  rsi: number | null;
  volumeRatio: number | null;
  dayChange: number | null;
  dailyValue: number | null;
};

const tidy = (value: number | null | undefined, digits = 2) => typeof value === 'number' && Number.isFinite(value) ? Number(value.toFixed(digits)) : null;

export function scanMeasures(result: StockAnalysisResult): ScanMeasures {
  const { technicals, backtest } = result;
  return {
    rules: SIGNAL_RULES, gate: result.gate ?? 'no-direction', trend: technicals.trend,
    hitRate: tidy(backtest?.winRate, 1), cases: backtest?.samples ?? 0, rsi: tidy(technicals.rsi14, 1), volumeRatio: tidy(technicals.volumeRatio),
    dayChange: tidy(result.changePercent), dailyValue: tidy(technicals.averageVolume20 === null ? null : technicals.averageVolume20 * result.currentPrice, 0),
  };
}

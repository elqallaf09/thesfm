'use client';

import { useState, type PointerEvent } from 'react';
import type { FinancialTwinForecast } from '@/domain/economic-intelligence';
import type { useLanguage } from '@/hooks/useLanguage';
import { amountText, currencyUnit } from './money';
import styles from './dashboard.module.css';

const SCENARIOS = ['optimistic', 'base', 'stress'] as const;
const WIDTH = 640;
const HEIGHT = 200;
const PAD = 12;

type ProjectionPanelProps = {
  forecast: FinancialTwinForecast;
  startLiquidity: number;
  startNetWorth: number;
  lang: 'ar' | 'en' | 'fr';
  t: ReturnType<typeof useLanguage>['t'];
};

export function ProjectionPanel({ forecast, startLiquidity, startNetWorth, lang, t }: ProjectionPanelProps) {
  const [month, setMonth] = useState<number | null>(null);
  const { currency, horizonMonths } = forecast;
  const series = SCENARIOS.map(id => ({
    id,
    values: [startLiquidity, ...forecast.scenarios[id].points.map(point => point.liquidBalance)],
    end: forecast.scenarios[id].points.at(-1)!,
  }));
  const all = series.flatMap(item => item.values);
  const top = Math.max(...all, 0);
  const bottom = Math.min(...all, 0);
  const range = top - bottom || 1;
  const y = (value: number) => PAD + ((top - value) / range) * (HEIGHT - PAD * 2);
  const x = (index: number) => (index / horizonMonths) * WIDTH;
  const label = (id: typeof SCENARIOS[number]) => t(`dashboard_ov_${id}`);
  const chartLabel = `${t('dashboard_ov_projection')}: ${series.map(item => `${label(item.id)} ${amountText(item.end.liquidBalance, currency, lang)}`).join('، ')}`;
  const shown = month ?? horizonMonths;

  function track(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    setMonth(Math.round(ratio * horizonMonths));
  }

  return (
    <div>
      <div className={styles.projectionChart} dir="ltr" onPointerMove={track} onPointerDown={track} onPointerLeave={() => setMonth(null)}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={chartLabel} preserveAspectRatio="none">
          <line x1="0" x2={WIDTH} y1={y(0)} y2={y(0)} className={styles.zeroLine} vectorEffect="non-scaling-stroke" />
          {series.map(item => (
            <polyline key={item.id} data-scenario={item.id} className={styles.scenarioLine} vectorEffect="non-scaling-stroke" points={item.values.map((value, index) => `${x(index)},${y(value)}`).join(' ')} />
          ))}
          {month !== null ? <line x1={x(month)} x2={x(month)} y1="0" y2={HEIGHT} className={styles.trackLine} vectorEffect="non-scaling-stroke" /> : null}
        </svg>
        <span className={styles.zeroLabel} style={{ insetBlockStart: `${(y(0) / HEIGHT) * 100}%` }} aria-hidden="true">0</span>
        {month !== null ? series.map(item => <i key={item.id} data-scenario={item.id} className={styles.trackDot} style={{ left: `${(month / horizonMonths) * 100}%`, top: `${(y(item.values[month]) / HEIGHT) * 100}%` }} aria-hidden="true" />) : null}
      </div>
      <div className={styles.projectionAxis} dir="ltr" aria-hidden="true">
        <span dir="auto">{t('dashboard_ov_now')}</span>
        <span dir="auto">{month === null || month === 0 || month === horizonMonths ? '' : t('dashboard_ov_after_month').replace('{value}', String(month))}</span>
        <span dir="auto">{t('dashboard_ov_in_a_year')}</span>
      </div>
      <table className={styles.scenarioTable}>
        <thead><tr>
          <th scope="col">{t('dashboard_ov_scenario')}</th>
          <th scope="col">{t('dashboard_ov_liquidity')} ({currencyUnit(currency, lang)})</th>
          <th scope="col">{t('dashboard_ov_net_worth')} ({currencyUnit(currency, lang)})</th>
        </tr></thead>
        <tbody>{series.map(item => {
          const netWorth = shown === 0 ? startNetWorth : forecast.scenarios[item.id].points[shown - 1].netWorth;
          return (
            <tr key={item.id} data-scenario={item.id}>
              <th scope="row"><i data-scenario={item.id} className={styles.scenarioKey} aria-hidden="true" />{label(item.id)}</th>
              <td><bdi dir="ltr" data-financial-value="true">{amountText(item.values[shown], currency, lang)}</bdi></td>
              <td><bdi dir="ltr" data-financial-value="true">{amountText(netWorth, currency, lang)}</bdi></td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { m } from 'motion/react';
import { ITEM_TYPES, type ItemType, type MonthActivity } from '@/utils/changelog';
import { SPRING_SOFT } from '@/lib/motion';
import { ITEM_TYPE_META } from './itemTypes';
import styles from './Changelog.module.css';

interface ActivityChartProps {
  activity: MonthActivity[];
  type: ItemType | 'all';
  selectedMonth: string | null;
  onSelectMonth: (month: string | null) => void;
}

/** 最高的長條佔繪圖區幾 %，上面留給數字 */
const MAX_BAR_PERCENT = 86;

function formatMonth(month: string): string {
  const [year, value] = month.split('-').map(Number);
  return `${year}年${value}月`;
}

/**
 * 每月更新量的堆疊長條圖
 *
 * 長條本身就是按鈕，點了只看那個月的版本。
 * 明細固定顯示在圖下方而不是跟著滑鼠跑，手機沒有 hover 也看得到。
 */
export default function ActivityChart({ activity, type, selectedMonth, onSelectMonth }: ActivityChartProps) {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  // ========== 計算高度與明細 ==========
  const types = type === 'all' ? ITEM_TYPES : [type];
  const totalOf = (entry: MonthActivity): number => types.reduce((sum, key) => sum + entry.counts[key], 0);
  const max = Math.max(1, ...activity.map(totalOf));
  const focusedMonth = hoveredMonth ?? selectedMonth;
  const detail = activity.find(({ month }) => month === focusedMonth) ?? activity[activity.length - 1];

  if (!detail) return null;

  return (
    <section className={styles.chartCard} aria-label="每月更新量">
      <div className={styles.chartHeader}>
        <h2 className={styles.chartTitle}>每月更新量</h2>
        <span className={styles.chartHint}>點長條只看該月</span>
      </div>

      {/* ========== 長條 ========== */}
      <div className={styles.columns} onPointerLeave={() => setHoveredMonth(null)}>
        {activity.map((entry) => {
          const total = totalOf(entry);
          const isSelected = entry.month === selectedMonth;
          const isDimmed = selectedMonth !== null && !isSelected;
          return (
            <button
              key={entry.month}
              type="button"
              className={`${styles.column} ${isDimmed ? styles.columnDimmed : ''}`}
              disabled={total === 0}
              aria-pressed={isSelected}
              aria-label={`${formatMonth(entry.month)}，共 ${total} 項更新`}
              onPointerEnter={() => setHoveredMonth(entry.month)}
              onFocus={() => setHoveredMonth(entry.month)}
              onBlur={() => setHoveredMonth(null)}
              onClick={() => onSelectMonth(isSelected ? null : entry.month)}
            >
              <span className={styles.plot}>
                {total > 0 && <span className={styles.columnTotal}>{total}</span>}
                <m.span
                  className={styles.stack}
                  initial={{ height: '0%' }}
                  animate={{ height: `${(total / max) * MAX_BAR_PERCENT}%` }}
                  transition={SPRING_SOFT}
                >
                  {types.filter((key) => entry.counts[key] > 0).map((key) => (
                    <span key={key} data-type={key} className={styles.segment} style={{ flexGrow: entry.counts[key] }} />
                  ))}
                </m.span>
              </span>
              <span className={styles.columnLabel}>{Number(entry.month.slice(5))}月</span>
            </button>
          );
        })}
      </div>

      {/* ========== 圖例兼明細 ========== */}
      <dl className={styles.detail}>
        <dt className={styles.detailMonth}>{formatMonth(detail.month)}</dt>
        {types.map((key) => (
          <dd key={key} className={styles.detailItem}>
            <span data-type={key} className={styles.swatch} aria-hidden="true" />
            {ITEM_TYPE_META[key].shortLabel}
            <strong>{detail.counts[key]}</strong>
          </dd>
        ))}
      </dl>
    </section>
  );
}

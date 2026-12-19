'use client';

import { useState, type PointerEvent } from 'react';
import { m } from 'motion/react';
import type { BalancePoint } from '@/utils/expenses';
import { formatMoney, monthDayLabel } from '@/utils/expenses';
import styles from './ExpenseSparkline.module.css';

interface ExpenseSparklineProps {
  points: BalancePoint[];
  /** 給螢幕報讀器的名稱，例如「台新 Richart 近 30 天餘額」 */
  label: string;
}

const VIEW_WIDTH = 100;
const VIEW_HEIGHT = 36;

/**
 * 餘額走勢小圖
 *
 * 卡片空間有限，只畫一條線＋底下淡淡的面積，不放座標軸；
 * 手指或滑鼠移上去才顯示那天的日期與餘額，平常畫面保持乾淨。
 * viewBox 用固定比例再拉滿寬度，線條加 non-scaling-stroke，拉寬後粗細才不會變形。
 */
export default function ExpenseSparkline({ points, label }: ExpenseSparklineProps) {
  // ========== 座標換算 ==========
  const [hover, setHover] = useState<number | null>(null);
  const values = points.map((point) => point.balance);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // 餘額完全沒變時畫在中間，不要貼著底部
  const range = max - min || 1;
  const x = (index: number): number => (points.length <= 1 ? 0 : (index / (points.length - 1)) * VIEW_WIDTH);
  const y = (value: number): number => (max === min ? VIEW_HEIGHT / 2 : VIEW_HEIGHT - 3 - ((value - min) / range) * (VIEW_HEIGHT - 6));

  const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(2)},${y(point.balance).toFixed(2)}`).join(' ');
  const area = `${line} L${VIEW_WIDTH},${VIEW_HEIGHT} L0,${VIEW_HEIGHT} Z`;
  const first = points[0]?.balance ?? 0;
  const last = points[points.length - 1]?.balance ?? 0;
  const trendClass = last >= first ? styles.up : styles.down;

  // ========== 滑過顯示數值 ==========
  // 命中範圍是整張圖的寬度，不用剛好指到線上
  const handleMove = (event: PointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    setHover(Math.round(ratio * (points.length - 1)));
  };
  const active = hover === null ? null : points[hover];

  if (points.length < 2) return null;

  // ========== 畫面 ==========
  return (
    <div
      className={`${styles.spark} ${trendClass}`}
      role="img"
      aria-label={`${label}，從 ${formatMoney(first)} 到 ${formatMoney(last)}`}
      onPointerMove={handleMove}
      onPointerDown={handleMove}
      onPointerLeave={() => setHover(null)}
    >
      <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <m.path
          d={area}
          className={styles.area}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.35 }}
        />
        <m.path
          d={line}
          className={styles.line}
          vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>

      {active && hover !== null && (
        <>
          <span
            className={styles.cursor}
            style={{ left: `${(x(hover) / VIEW_WIDTH) * 100}%` }}
            aria-hidden="true"
          />
          <span
            className={styles.dot}
            style={{
              left: `${(x(hover) / VIEW_WIDTH) * 100}%`,
              top: `${(y(active.balance) / VIEW_HEIGHT) * 100}%`,
            }}
            aria-hidden="true"
          />
          <span
            className={`${styles.tip} ${hover > points.length / 2 ? styles.tipLeft : ''}`}
            style={{ left: `${(x(hover) / VIEW_WIDTH) * 100}%` }}
          >
            {monthDayLabel(active.date)}　{formatMoney(active.balance)}
          </span>
        </>
      )}
    </div>
  );
}

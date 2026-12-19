'use client';

import { useState } from 'react';
import { m } from 'motion/react';
import { useCountUp } from '@/hooks/useCountUp';
import { formatMoney } from '@/utils/expenses';
import { SPRING_SOFT } from '@/lib/motion';
import styles from './Expense.module.css';

// ========== 資產總覽 ==========

/**
 * 資產分布的配色：依實體固定，不依排名
 *
 * 現金、股票各有固定色，帳戶依建立順序輪用剩下四色；第五個以後的帳戶併成「其他帳戶」。
 * 這組色票跑過 dataviz 的 validate_palette（色盲分離、明度帶都通過），
 * 對比偏低的兩色靠旁邊的圖例文字與金額補足，不只靠顏色辨識。
 */
export const ASSET_COLORS = {
  cash: '#c99a00',
  stocks: '#d9622b',
  accounts: ['#2f6fb0', '#1f9a7f', '#c2558f', '#4f8a2a'],
  other: '#78716c',
} as const;

export interface AssetSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

interface AssetSummaryProps {
  /** 現金、各帳戶、股票，只放正數，負餘額不畫進比例條 */
  segments: AssetSegment[];
  /** 帳戶與現金餘額合計（可能含負數） */
  cash: number;
  /** 股票市值合計 */
  stocks: number;
  /** 信用卡還沒繳的金額（上期未繳＋本期累積） */
  creditDebt: number;
}

/**
 * 資產頁最上面的總覽：淨資產當主角，下面一條比例條看「錢放在哪裡」
 *
 * 淨資產 = 帳戶餘額 + 股票市值 − 信用卡待繳，信用卡已經刷掉但還沒扣款的錢要先扣掉，
 * 才不會看到銀行餘額就以為自己很有錢。
 */
export function AssetSummary({ segments, cash, stocks, creditDebt }: AssetSummaryProps) {
  const netWorth = cash + stocks - creditDebt;
  const animatedNet = useCountUp(netWorth);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const visible = segments.filter((segment) => segment.value > 0);
  const total = visible.reduce((sum, segment) => sum + segment.value, 0);
  const percent = (value: number): number => (total > 0 ? Math.round((value / total) * 100) : 0);

  return (
    <section className={`${styles.panel} ${styles.assetSummary} page-section-enter`} aria-label="資產總覽">
      <div className={styles.assetHero}>
        <span className={styles.summaryLabel}>淨資產</span>
        <strong className={`${styles.assetHeroValue} ${netWorth < 0 ? styles.negativeText : ''}`}>
          {formatMoney(animatedNet)}
        </strong>
        <span className={styles.summaryMeta}>
          帳戶餘額 {formatMoney(cash)}＋股票 {formatMoney(stocks)}－卡費待繳 {formatMoney(creditDebt)}
        </span>
      </div>

      {total > 0 && (
        <>
          {/*
            比例條：每段用 flexGrow 分配寬度，layout 讓金額變動時各段順滑伸縮；
            指到某一段時其他段淡掉，圖例同步標出來。
          */}
          <m.div
            className={styles.allocation}
            role="img"
            aria-label={`資產分布：${visible.map((segment) => `${segment.label} ${percent(segment.value)}%`).join('、')}`}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >
            {visible.map((segment) => (
              <m.span
                key={segment.key}
                layout
                className={styles.allocationSegment}
                style={{ flexGrow: segment.value, backgroundColor: segment.color }}
                animate={{ opacity: focusKey && focusKey !== segment.key ? 0.3 : 1 }}
                transition={SPRING_SOFT}
                onPointerEnter={() => setFocusKey(segment.key)}
                onPointerLeave={() => setFocusKey(null)}
              />
            ))}
          </m.div>

          <ul className={styles.allocationLegend}>
            {visible.map((segment) => (
              <li
                key={segment.key}
                className={focusKey === segment.key ? styles.legendActive : undefined}
                onPointerEnter={() => setFocusKey(segment.key)}
                onPointerLeave={() => setFocusKey(null)}
              >
                <span className={styles.legendDot} style={{ backgroundColor: segment.color }} aria-hidden="true" />
                <span className={styles.legendName}>{segment.label}</span>
                <span className={styles.legendValue}>{formatMoney(segment.value)}</span>
                <span className={styles.legendPercent}>{percent(segment.value)}%</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {creditDebt > 0 && (
        <p className={styles.assetDebt}>
          信用卡待繳 <strong>-{formatMoney(creditDebt)}</strong>，已經從淨資產扣掉
        </p>
      )}
    </section>
  );
}

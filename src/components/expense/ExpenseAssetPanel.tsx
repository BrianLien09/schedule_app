'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { StockHolding } from '@/data/expenses';
import { useCountUp } from '@/hooks/useCountUp';
import { EmptyState } from '@/components/shared/Loading';
import { PencilIcon, PlusIcon, TrendingUpIcon } from '@/components/shared/Icons';
import {
  formatMoney,
  formatSignedPercent,
  isPriceStale,
  monthDayLabel,
  summarizePortfolio,
  valuateHolding,
} from '@/utils/expenses';
import { listItem, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import styles from './Expense.module.css';

/** 台股習慣紅漲綠跌，跟券商 App 一致，使用者不用反過來想 */
function profitClass(amount: number): string {
  if (amount > 0) return styles.gainText;
  if (amount < 0) return styles.lossText;
  return '';
}

/** 損益金額加上正負號：+$1,200／-$800 */
function signedMoney(amount: number): string {
  return amount > 0 ? `+${formatMoney(amount)}` : formatMoney(amount);
}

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

// ========== 股票庫存 ==========

interface StockPanelProps {
  holdings: StockHolding[];
  canEdit: boolean;
  onAdd: () => void;
  onEdit: (holding: StockHolding) => void;
}

export function StockPanel({ holdings, canEdit, onAdd, onEdit }: StockPanelProps) {
  // ========== 估值 ==========
  const valuations = useMemo(() => holdings.map(valuateHolding), [holdings]);
  const portfolio = useMemo(() => summarizePortfolio(valuations), [valuations]);
  const today = new Date();

  // ========== 畫面 ==========
  return (
    <section className={`${styles.panel} page-section-enter page-section-enter-delay-2`} aria-label="股票庫存">
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>股票庫存</h2>
        {canEdit && (
          <m.button
            type="button"
            className={styles.smallButton}
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={onAdd}
          >
            <PlusIcon size={16} />新增持股
          </m.button>
        )}
      </div>

      {holdings.length === 0 ? (
        <EmptyState
          compact
          icon={<TrendingUpIcon size={36} />}
          title="還沒有持股"
          message="輸入代號、股數和成本均價，就會算出市值與未實現損益"
          actionText={canEdit ? '新增第一檔股票' : undefined}
          onAction={canEdit ? onAdd : undefined}
        />
      ) : (
        <>
          <div className={styles.portfolioStrip}>
            <div>
              <span className={styles.billLabel}>總市值</span>
              <strong className={styles.billAmount}>{formatMoney(portfolio.value)}</strong>
            </div>
            <div>
              <span className={styles.billLabel}>總成本</span>
              <strong className={styles.billAmount}>{formatMoney(portfolio.cost)}</strong>
            </div>
            <div>
              <span className={styles.billLabel}>未實現損益</span>
              <strong className={`${styles.billAmount} ${profitClass(portfolio.profit)}`}>
                {signedMoney(portfolio.profit)}
                <small>{formatSignedPercent(portfolio.profitRatio)}</small>
              </strong>
            </div>
          </div>

          <ul className={styles.stockList}>
            <AnimatePresence initial={false}>
            {valuations.map(({ holding, value, profit, profitRatio }) => {
              const stale = isPriceStale(holding.priceUpdatedAt, today);
              const weight = portfolio.value > 0 ? value / portfolio.value : 0;
              return (
                <m.li
                  key={holding.id}
                  layout
                  variants={listItem}
                  initial="hidden"
                  animate="show"
                  exit="exit"
                  transition={SPRING_SOFT}
                >
                  <m.button
                    type="button"
                    className={styles.stockRow}
                    disabled={!canEdit}
                    aria-label={`編輯 ${holding.symbol} ${holding.name}`}
                    whileTap={{ scale: 0.985 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => onEdit(holding)}
                  >
                    <span className={styles.stockName}>
                      <strong>{holding.name}</strong>
                      <span>{holding.symbol}・{holding.shares.toLocaleString('zh-TW')} 股・均價 {holding.avgCost}</span>
                    </span>
                    <span className={styles.stockPrice}>
                      <strong>{holding.price}</strong>
                      <span className={stale ? styles.staleText : undefined}>
                        {stale ? '股價待更新' : `${monthDayLabel(holding.priceUpdatedAt)} 價`}
                      </span>
                    </span>
                    <span className={styles.stockValue}>
                      <strong>{formatMoney(value)}</strong>
                      <span className={profitClass(profit)}>
                        {signedMoney(profit)}（{formatSignedPercent(profitRatio)}）
                      </span>
                    </span>
                    {canEdit && <span className={styles.stockEdit} aria-hidden="true"><PencilIcon size={14} /></span>}
                    {/* 佔整體庫存的比重，一眼看出是不是押太重在同一檔 */}
                    <span className={styles.stockWeight} aria-label={`佔庫存 ${Math.round(weight * 100)}%`}>
                      <m.span
                        className={styles.stockWeightBar}
                        style={{ width: `calc((100% - 3.5rem) * ${weight.toFixed(4)})` }}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                      />
                      <span className={styles.stockWeightLabel}>佔 {Math.round(weight * 100)}%</span>
                    </span>
                  </m.button>
                </m.li>
              );
            })}
            </AnimatePresence>
          </ul>
        </>
      )}

      <p className={styles.panelHint}>
        股價需要手動更新（點一檔股票就能改），超過 7 天沒更新會標示「股價待更新」。損益不含賣出時的手續費與證交稅。
      </p>
    </section>
  );
}

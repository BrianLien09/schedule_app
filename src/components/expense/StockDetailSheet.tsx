'use client';

import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { StockHolding } from '@/data/expenses';
import { useStockChart } from '@/hooks/useStockCharts';
import Modal, { ModalContent } from '@/components/shared/Modal';
import Skeleton from '@/components/shared/Skeleton';
import { PencilIcon, PlusIcon } from '@/components/shared/Icons';
import { PriceChart } from '@/components/expense/StockCharts';
import { signedMoney, trendClass } from '@/components/expense/StockPortfolio';
import { formatMoney, formatSignedPercent, valuateHolding } from '@/utils/expenses';
import {
  applyQuote,
  dayRangePosition,
  formatPrice,
  formatVolume,
  INTRADAY_SLOTS,
  quoteTimeLabel,
  sharesLabel,
  signedChange,
  targetGap,
  type ChartRange,
  type StockQuote,
  type WatchItem,
} from '@/utils/stocks';
import { SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import formStyles from '@/components/shared/EditorForm.module.css';
import portfolioStyles from './StockPortfolio.module.css';
import styles from './StockDetail.module.css';

// ========== 區間選項 ==========

const RANGES: { value: ChartRange; label: string }[] = [
  { value: '1d', label: '1 日' },
  { value: '5d', label: '5 日' },
  { value: '1mo', label: '1 月' },
  { value: '6mo', label: '6 月' },
  { value: '1y', label: '1 年' },
];

/** 數字可能沒有（ETF 沒本益比、剛開盤還沒成交），統一顯示破折號 */
function maybe(value: number | null | undefined, format: (value: number) => string = formatPrice): string {
  return value === null || value === undefined ? '—' : format(value);
}

interface StatItem {
  label: string;
  value: string;
  tone?: string;
}

interface StockDetailSheetProps {
  item: WatchItem;
  quote: StockQuote | undefined;
  marketOpen: boolean;
  /** 這檔的持股（同代號可能分幾筆買），沒有持股時是空陣列 */
  holdings: StockHolding[];
  canEdit: boolean;
  /** 還沒關注也沒持有的股票，一鍵加入關注 */
  onFollow: () => Promise<void>;
  /** 編輯目標價、群組與備註 */
  onEdit: () => void;
  onEditHolding: (holding: StockHolding) => void;
  onClose: () => void;
}

/**
 * 個股詳情：可切區間的走勢圖、當日與 52 週高低、估值、持股損益、目標價
 *
 * 卡片放不下的資訊都收在這裡；要改目標價或群組時按下面的「編輯關注」切到原本的編輯表單。
 */
export default function StockDetailSheet({ item, quote, marketOpen, holdings, canEdit, onFollow, onEdit, onEditHolding, onClose }: StockDetailSheetProps) {
  const [following, setFollowing] = useState(false);
  const tracked = item.watch !== null || item.owned;

  const follow = (): void => {
    setFollowing(true);
    void onFollow().finally(() => setFollowing(false));
  };

  // ========== 走勢圖資料 ==========
  const [range, setRange] = useState<ChartRange>('1d');
  const { chart, status } = useStockChart(item.symbol, quote?.market ?? null, range, marketOpen);
  // 切區間時舊圖先留著，等新資料回來；只有區間對得上才畫，避免 1 日的基準線套到 1 年圖上
  const shown = chart && chart.range === range ? chart : null;
  const isIntraday = range === '1d';
  const base = isIntraday
    ? quote?.prevClose ?? shown?.prevClose ?? 0
    : shown?.points[0]?.[1] ?? 0;
  const lastPrice = quote?.price ?? shown?.points[shown.points.length - 1]?.[1] ?? 0;
  const rangeChange = lastPrice - base;

  // ========== 數字整理 ==========
  const targetPrice = item.watch?.targetPrice ?? 0;
  const gap = quote ? targetGap(quote.price, targetPrice) : null;
  const valuation = shown?.valuation ?? chart?.valuation ?? null;
  const high52 = shown?.high52 ?? chart?.high52 ?? null;
  const low52 = shown?.low52 ?? chart?.low52 ?? null;
  // 52 週高低是 Yahoo 前一天的資料，今天如果創新高／新低，用今天的價格補上
  const yearHigh = high52 !== null && quote?.high ? Math.max(high52, quote.high) : high52;
  const yearLow = low52 !== null && quote?.low ? Math.min(low52, quote.low) : low52;
  const yearPosition = yearHigh !== null && yearLow !== null && yearHigh > yearLow && quote
    ? Math.min(Math.max((quote.price - yearLow) / (yearHigh - yearLow), 0), 1)
    : null;
  // 同一檔分幾筆記錄時合起來算：總股數、總成本、總市值，均價 = 總成本 ÷ 總股數
  const position = holdings.length > 0
    ? holdings
      .map((holding) => valuateHolding(applyQuote(holding, quote)))
      .reduce(
        (sum, result) => ({
          shares: sum.shares + result.holding.shares,
          cost: sum.cost + result.cost,
          value: sum.value + result.value,
        }),
        { shares: 0, cost: 0, value: 0 },
      )
    : null;
  const positionProfit = position ? position.value - position.cost : 0;

  const averageCost = position && position.shares > 0
    ? Math.round((position.cost / position.shares) * 100) / 100
    : 0;

  // 開高低都跟昨收比才決定紅綠：最高價低於昨收時，那天其實整天都在跌
  const dayTone = (price: number | null | undefined): string => (
    quote && price ? trendClass(price - quote.prevClose) : ''
  );
  const dayPosition = quote ? dayRangePosition(quote) : null;
  const dayPrices: StatItem[] = [
    { label: '最低', value: maybe(quote?.low), tone: dayTone(quote?.low) },
    { label: '開盤', value: maybe(quote?.open), tone: dayTone(quote?.open) },
    { label: '昨收', value: maybe(quote?.prevClose) },
    { label: '最高', value: maybe(quote?.high), tone: dayTone(quote?.high) },
  ];
  const dayExtras: StatItem[] = [
    { label: '成交量', value: maybe(quote?.volume, formatVolume) },
    { label: '振幅', value: quote && quote.high !== null && quote.low !== null && quote.prevClose > 0
      ? `${(((quote.high - quote.low) / quote.prevClose) * 100).toFixed(2)}%`
      : '—' },
    { label: '漲停', value: maybe(quote?.limitUp) },
    { label: '跌停', value: maybe(quote?.limitDown) },
  ];

  const rangeCloses = shown?.points.map(([, close]) => close) ?? [];
  const rangeHigh = Math.max(...rangeCloses);
  const rangeLow = Math.min(...rangeCloses);
  // ETF 三個估值都沒有，整排藏起來比放三個破折號好
  const hasValuation = valuation !== null
    && [valuation.pe, valuation.dividendYield, valuation.pb].some((value) => value !== null);
  const valueStats: StatItem[] = [
    { label: '本益比', value: maybe(valuation?.pe, (value) => value.toFixed(2)) },
    { label: '殖利率', value: maybe(valuation?.dividendYield, (value) => `${value.toFixed(2)}%`) },
    { label: '淨值比', value: maybe(valuation?.pb, (value) => value.toFixed(2)) },
  ];

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={onClose} title={`${item.name} ${item.symbol}`} maxWidth="640px">
      <ModalContent render={(requestClose) => (
        <div className={styles.sheet}>
          {/* ========== 現價 ========== */}
          <div className={styles.priceHead}>
            <div className={styles.priceMain}>
              <m.strong
                key={lastPrice}
                className={styles.bigPrice}
                initial={{ opacity: 0.3, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SPRING_SOFT}
              >
                {lastPrice > 0 ? formatPrice(lastPrice) : '—'}
              </m.strong>
              {quote && (
                <span className={trendClass(quote.change)}>
                  {signedChange(quote.change)}（{formatSignedPercent(quote.changeRatio)}）
                </span>
              )}
            </div>
            <span className={styles.meta}>
              {quote ? `${quote.market === 'otc' ? '上櫃' : '上市'}・${quoteTimeLabel(quote, marketOpen)}` : '等待報價'}
              {item.owned && <span className={portfolioStyles.badge}>已持有</span>}
            </span>
          </div>

          {/* ========== 我的持股：打開就先看到自己賺還是賠 ========== */}
          {position && position.shares > 0 && (
            <dl className={styles.position} aria-label="我的持股">
              <div>
                <dt>持有</dt>
                <dd>{sharesLabel(position.shares)}</dd>
              </div>
              <div>
                <dt>成交均價</dt>
                <dd>{formatPrice(averageCost)}</dd>
              </div>
              <div>
                <dt>市值</dt>
                <dd>{formatMoney(position.value)}</dd>
              </div>
              <div>
                <dt>未實現損益</dt>
                <dd className={trendClass(positionProfit)}>
                  {signedMoney(positionProfit)}
                  <small>{formatSignedPercent(position.cost > 0 ? positionProfit / position.cost : 0)}</small>
                </dd>
              </div>
            </dl>
          )}

          {/* ========== 區間切換 ========== */}
          <div className={styles.rangeTabs} role="tablist" aria-label="走勢圖區間">
            {RANGES.map((option) => {
              const active = option.value === range;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`${styles.rangeTab} ${active ? styles.rangeTabActive : ''}`}
                  onClick={() => setRange(option.value)}
                >
                  {active && <m.span layoutId="stock-range-tab" className={styles.rangeTabFill} transition={SPRING_SNAPPY} />}
                  <span className={styles.rangeTabText}>{option.label}</span>
                </button>
              );
            })}
          </div>

          {/* ========== 走勢圖 ========== */}
          <div className={styles.chartArea}>
            {/* 1 日的漲跌最上面已經寫了，只有更長的區間才需要另外列 */}
            {!isIntraday && shown && shown.points.length > 0 && (
              <p className={styles.rangeSummary}>
                <span>
                  近 {RANGES.find((option) => option.value === range)?.label}{' '}
                  <strong className={trendClass(rangeChange)}>
                    {signedChange(rangeChange)}（{formatSignedPercent(base > 0 ? rangeChange / base : 0)}）
                  </strong>
                </span>
                <span>高 {formatPrice(rangeHigh)}・低 {formatPrice(rangeLow)}</span>
              </p>
            )}
            <AnimatePresence mode="wait" initial={false}>
              {shown && shown.points.length > 0 ? (
                <m.div
                  key={`chart-${range}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: status === 'loading' ? 0.6 : 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                >
                  <PriceChart
                    points={shown.points}
                    range={range}
                    base={base}
                    showBase={isIntraday}
                    target={targetPrice}
                    cost={averageCost}
                    slots={isIntraday && marketOpen ? INTRADAY_SLOTS : undefined}
                  />
                </m.div>
              ) : status === 'error' ? (
                <m.p key="error" className={styles.chartEmpty} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  走勢圖暫時抓不到，等一下再切換區間試試
                </m.p>
              ) : status === 'ready' ? (
                <m.p key="empty" className={styles.chartEmpty} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  這個區間還沒有成交資料
                </m.p>
              ) : (
                <m.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Skeleton height="240px" />
                </m.div>
              )}
            </AnimatePresence>
          </div>

          {/* ========== 今日數字 ========== */}
          <div className={styles.block}>
            <h3 className={styles.blockTitle}>今日行情</h3>
            <div className={styles.yearRange}>
              {quote && dayPosition !== null && (
                <span className={portfolioStyles.rangeTrack} aria-hidden="true">
                  <span className={portfolioStyles.rangeLine} />
                  <m.span
                    className={`${portfolioStyles.trackDot} ${quote.change < 0 ? portfolioStyles.trackDotDown : portfolioStyles.trackDotUp}`}
                    initial={{ left: '0%' }}
                    animate={{ left: `${dayPosition * 100}%` }}
                    transition={SPRING_SOFT}
                  />
                </span>
              )}
              <dl className={styles.dayPrices}>
                {dayPrices.map((stat) => (
                  <div key={stat.label}>
                    <dt>{stat.label}</dt>
                    <dd className={stat.tone}>{stat.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <dl className={styles.dayExtras}>
              {dayExtras.map((stat) => (
                <div key={stat.label}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* ========== 52 週區間與估值 ========== */}
          <div className={styles.block}>
            <h3 className={styles.blockTitle}>{hasValuation ? '52 週區間與估值' : '52 週區間'}</h3>
            {yearPosition !== null && yearLow !== null && yearHigh !== null ? (
              <div className={styles.yearRange}>
                <span className={portfolioStyles.rangeTrack} aria-hidden="true">
                  <span className={portfolioStyles.rangeLine} />
                  <m.span
                    className={`${portfolioStyles.trackDot} ${quote && quote.change < 0 ? portfolioStyles.trackDotDown : portfolioStyles.trackDotUp}`}
                    initial={{ left: '0%' }}
                    animate={{ left: `${yearPosition * 100}%` }}
                    transition={SPRING_SOFT}
                  />
                </span>
                <span className={portfolioStyles.rangeLabels}>
                  <span>52 週低 {formatPrice(yearLow)}</span>
                  <span>離高點 {formatSignedPercent(quote && yearHigh > 0 ? quote.price / yearHigh - 1 : 0)}</span>
                  <span>52 週高 {formatPrice(yearHigh)}</span>
                </span>
              </div>
            ) : (
              <p className={styles.chartEmpty}>{status === 'loading' ? '讀取中…' : '沒有 52 週資料'}</p>
            )}
            {hasValuation && (
              <dl className={styles.statGrid}>
                {valueStats.map((stat) => (
                  <div key={stat.label} className={styles.stat}>
                    <dt>{stat.label}</dt>
                    <dd>{stat.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {/* ========== 修改持股：同一檔分幾次買會有好幾筆，寫股數與均價才知道改的是哪一筆 ========== */}
          {canEdit && holdings.length > 0 && (
            <div className={styles.block}>
              <h3 className={styles.blockTitle}>持股紀錄</h3>
              <div className={styles.lots}>
                {holdings.map((holding) => (
                  <button key={holding.id} type="button" className={styles.lot} onClick={() => onEditHolding(holding)}>
                    <PencilIcon size={14} />
                    {holdings.length > 1
                      ? `${sharesLabel(holding.shares)}・均價 ${formatPrice(holding.avgCost)}`
                      : '修改持股'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ========== 目標價與備註 ========== */}
          {(targetPrice > 0 || item.watch?.note) && (
            <div className={styles.block}>
              <h3 className={styles.blockTitle}>關注設定</h3>
              {targetPrice > 0 && (
                <p className={styles.targetLine}>
                  買進目標價 <strong>{formatPrice(targetPrice)}</strong>
                  {gap !== null && (
                    gap <= 0
                      ? <span className={portfolioStyles.up}>已低於目標 {formatSignedPercent(gap)}</span>
                      : <span>還要再跌 {formatSignedPercent(-gap).replace('-', '')}</span>
                  )}
                </p>
              )}
              {item.watch?.note && <p className={styles.footnote}>{item.watch.note}</p>}
            </div>
          )}

          {/* ========== 按鈕 ========== */}
          <div className={formStyles.actions}>
            <button type="button" className={`${formStyles.btn} ${formStyles.btnCancel}`} onClick={requestClose}>
              關閉
            </button>
            {canEdit && (tracked ? (
              <button type="button" className={`${formStyles.btn} ${formStyles.btnSave} ${styles.editButton}`} onClick={onEdit}>
                <PencilIcon size={16} />{targetPrice > 0 ? '編輯關注' : '設定目標價'}
              </button>
            ) : (
              <button
                type="button"
                className={`${formStyles.btn} ${formStyles.btnSave} ${styles.editButton}`}
                disabled={following}
                onClick={follow}
              >
                <PlusIcon size={16} />{following ? '加入中…' : '加入關注'}
              </button>
            ))}
          </div>
        </div>
      )} />
    </Modal>
  );
}

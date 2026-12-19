'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { StockHolding } from '@/data/expenses';
import type { UseStockQuotesResult } from '@/hooks/useStockQuotes';
import { useCountUp } from '@/hooks/useCountUp';
import { EmptyState } from '@/components/shared/Loading';
import { PencilIcon, PlusIcon, RefreshIcon, TrendingUpIcon } from '@/components/shared/Icons';
import {
  formatMoney,
  formatSignedPercent,
  isPriceStale,
  monthDayLabel,
  summarizePortfolio,
  valuateHolding,
  type HoldingValuation,
} from '@/utils/expenses';
import {
  applyQuote,
  dayProfit,
  formatPrice,
  priceTrack,
  quoteTimeLabel,
  sharesLabel,
  signedChange,
  type StockQuote,
} from '@/utils/stocks';
import { listItem, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import panelStyles from './Expense.module.css';
import styles from './StockPortfolio.module.css';

// ========== 共用：漲跌配色與文字 ==========

/** 台股紅漲綠跌，文字沿用全站的漲跌色 */
export function trendClass(amount: number): string {
  if (amount > 0) return styles.up;
  if (amount < 0) return styles.down;
  return '';
}

/** 損益金額加正負號：+$1,200／-$800 */
export function signedMoney(amount: number): string {
  return amount > 0 ? `+${formatMoney(amount)}` : formatMoney(amount);
}

// ========== 共用：報價狀態列 ==========

/** 盤中顯示抓取時間，收盤後顯示收盤價，連不上時說明正在用備用股價 */
function quoteStateText(live: UseStockQuotesResult): string {
  if (live.status === 'loading') return '正在抓最新股價…';
  if (live.status === 'error') return '股價連不上，暫時用上次記錄的股價';
  const time = live.fetchedAt?.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
  return live.marketOpen ? `盤中・${time} 更新・每 30 秒自動刷新` : '已收盤・顯示最近收盤價';
}

/** 股票、關注兩個分頁共用的狀態列：呼吸紅點代表盤中，旁邊一顆手動更新 */
export function QuoteBar({ live }: { live: UseStockQuotesResult }) {
  if (live.status === 'idle') return null;
  const dotClass = live.status === 'error'
    ? styles.dotError
    : live.marketOpen ? styles.dotLive : '';
  return (
    <div className={styles.quoteBar} aria-live="polite">
      <span className={styles.quoteState}>
        <m.span
          className={`${styles.dot} ${dotClass}`}
          animate={live.marketOpen && live.status === 'ready' ? { opacity: [1, 0.3, 1] } : { opacity: 1 }}
          transition={live.marketOpen ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } : undefined}
          aria-hidden="true"
        />
        {quoteStateText(live)}
      </span>
      <button
        type="button"
        className={styles.refresh}
        disabled={live.refreshing}
        aria-label="重新抓取股價"
        onClick={live.refresh}
      >
        <m.span
          className={styles.refreshIcon}
          animate={{ rotate: live.refreshing ? 360 : 0 }}
          transition={live.refreshing ? { duration: 0.9, repeat: Infinity, ease: 'linear' } : { duration: 0 }}
        >
          <RefreshIcon size={16} />
        </m.span>
        更新
      </button>
    </div>
  );
}

// ========== 總覽：市值、成本、損益 ==========

interface PortfolioHeroProps {
  value: number;
  cost: number;
  profit: number;
  profitRatio: number;
  /** null 代表沒有報價，不顯示今日損益 */
  todayProfit: number | null;
}

/**
 * 最上面的總覽：總市值當主角，下面兩條長條直接比「買進花了多少」跟「現在值多少」
 *
 * 兩條用同一個比例尺，市值那條比成本長就是賺、短就是賠，不用讀數字也看得出來。
 */
function PortfolioHero({ value, cost, profit, profitRatio, todayProfit }: PortfolioHeroProps) {
  const animatedValue = useCountUp(value);
  const animatedProfit = useCountUp(profit);
  const max = Math.max(value, cost, 1);
  const bars = [
    { key: 'cost', label: '買入總成本', amount: cost, className: styles.barCost },
    { key: 'value', label: '目前總市值', amount: value, className: profit >= 0 ? styles.barUp : styles.barDown },
  ];

  return (
    <div className={styles.hero}>
      <div className={styles.heroMain}>
        <span className={styles.label}>目前總市值</span>
        <strong className={styles.heroValue}>{formatMoney(animatedValue)}</strong>
      </div>

      <div className={styles.heroProfit}>
        <span className={styles.label}>未實現損益</span>
        <strong className={`${styles.heroProfitValue} ${trendClass(profit)}`}>
          {signedMoney(animatedProfit)}
        </strong>
        <span className={`${styles.pill} ${profit > 0 ? styles.pillUp : profit < 0 ? styles.pillDown : ''}`}>
          {formatSignedPercent(profitRatio)}
        </span>
      </div>

      <div className={styles.compare} role="img" aria-label={`買入總成本 ${formatMoney(cost)}，目前總市值 ${formatMoney(value)}`}>
        {bars.map((bar, index) => (
          <div key={bar.key} className={styles.compareRow}>
            <span className={styles.compareLabel}>{bar.label}</span>
            <span className={styles.compareTrack}>
              <m.span
                className={`${styles.compareFill} ${bar.className}`}
                initial={{ width: 0 }}
                animate={{ width: `${(bar.amount / max) * 100}%` }}
                transition={{ duration: 0.7, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] }}
              />
            </span>
            <span className={styles.compareValue}>{formatMoney(bar.amount)}</span>
          </div>
        ))}
      </div>

      {todayProfit !== null && (
        <p className={styles.today}>
          今日損益
          <strong className={trendClass(todayProfit)}>{signedMoney(todayProfit)}</strong>
        </p>
      )}
    </div>
  );
}

// ========== 各檔損益：左右發散的長條圖 ==========

/**
 * 每檔賺賠多少：0 在正中間，賺的往右（紅）、賠的往左（綠）
 *
 * 方向本身就是第二種編碼，色盲或黑白列印也分得出賺賠；
 * 長條用跑過 dataviz 色盲檢查的那組紅綠（#c2452d／#1f8a70），文字仍用全站的漲跌色。
 * 指到某一列時其他列淡掉，旁邊浮出成本與市值。
 */
function ProfitChart({ valuations }: { valuations: HoldingValuation[] }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const sorted = useMemo(() => [...valuations].sort((a, b) => b.profit - a.profit), [valuations]);
  const maxAbs = Math.max(...sorted.map((item) => Math.abs(item.profit)), 1);

  if (sorted.length < 2) return null;

  return (
    <div className={styles.chart}>
      <h3 className={styles.sectionTitle}>各檔損益</h3>
      <ul className={styles.chartList} onPointerLeave={() => setFocusId(null)}>
        {sorted.map(({ holding, profit, profitRatio, cost, value }) => {
          const width = (Math.abs(profit) / maxAbs) * 50;
          const dimmed = focusId !== null && focusId !== holding.id;
          return (
            <m.li
              key={holding.id}
              className={styles.chartRow}
              animate={{ opacity: dimmed ? 0.35 : 1 }}
              transition={SPRING_SOFT}
              tabIndex={0}
              aria-label={`${holding.name} 損益 ${signedMoney(profit)}，報酬率 ${formatSignedPercent(profitRatio)}`}
              onPointerEnter={() => setFocusId(holding.id)}
              onFocus={() => setFocusId(holding.id)}
              onBlur={() => setFocusId(null)}
            >
              <span className={styles.chartName}>{holding.name}</span>
              <span className={styles.chartTrack}>
                <span className={styles.chartAxis} aria-hidden="true" />
                <m.span
                  className={`${styles.chartBar} ${profit >= 0 ? styles.chartBarUp : styles.chartBarDown}`}
                  style={profit >= 0 ? { left: '50%' } : { right: '50%' }}
                  initial={{ width: 0 }}
                  animate={{ width: `${width}%` }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                />
                <AnimatePresence>
                  {focusId === holding.id && (
                    <m.span
                      className={styles.tooltip}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: 0.15 }}
                    >
                      成本 {formatMoney(cost)} → 市值 {formatMoney(value)}
                    </m.span>
                  )}
                </AnimatePresence>
              </span>
              <span className={`${styles.chartValue} ${trendClass(profit)}`}>
                {signedMoney(profit)}
                <small>{formatSignedPercent(profitRatio)}</small>
              </span>
            </m.li>
          );
        })}
      </ul>
    </div>
  );
}

// ========== 單檔持股卡片 ==========

interface HoldingCardProps {
  valuation: HoldingValuation;
  /** 手動記錄的股價，報價連不上時拿來判斷是否過期 */
  stored: StockHolding;
  quote: StockQuote | undefined;
  marketOpen: boolean;
  weight: number;
  canEdit: boolean;
  onEdit: () => void;
}

/**
 * 一檔持股一張卡：上面現價與今日漲跌，中間大大的損益，
 * 再用一條「成交均價 → 現價」的軌道把買進價跟現在價畫出來，最下面四格寫清楚數字。
 */
function HoldingCard({ valuation, stored, quote, marketOpen, weight, canEdit, onEdit }: HoldingCardProps) {
  const { holding, profit, profitRatio, cost, value } = valuation;
  const track = priceTrack(holding.avgCost, holding.price);
  const stale = !quote && isPriceStale(stored.priceUpdatedAt, new Date());
  const rising = holding.price >= holding.avgCost;

  return (
    <m.button
      type="button"
      className={styles.card}
      disabled={!canEdit}
      aria-label={`編輯 ${holding.symbol} ${holding.name}`}
      whileHover={canEdit ? { y: -2 } : undefined}
      whileTap={canEdit ? { scale: 0.985 } : undefined}
      transition={SPRING_SNAPPY}
      onClick={onEdit}
    >
      {/* ========== 名稱與現價 ========== */}
      <span className={styles.cardHead}>
        <span className={styles.cardName}>
          <strong>{holding.name}</strong>
          <span>{holding.symbol}・{sharesLabel(holding.shares)}</span>
        </span>
        <span className={styles.cardPrice}>
          {/* 股價一變就換 key，新數字從上方淡入，盤中跳價看得出來 */}
          <m.strong
            key={holding.price}
            initial={{ opacity: 0.3, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING_SOFT}
          >
            {formatPrice(holding.price)}
          </m.strong>
          {quote ? (
            <span className={trendClass(quote.change)}>
              {signedChange(quote.change)}（{formatSignedPercent(quote.changeRatio)}）
            </span>
          ) : (
            <span className={stale ? styles.stale : undefined}>
              {stale ? '股價待更新' : `${monthDayLabel(stored.priceUpdatedAt)} 記錄`}
            </span>
          )}
        </span>
      </span>

      {/* ========== 目前損益 ========== */}
      <span className={styles.cardProfit}>
        <span className={styles.label}>目前損益</span>
        <strong className={trendClass(profit)}>{signedMoney(profit)}</strong>
        <span className={`${styles.pill} ${profit > 0 ? styles.pillUp : profit < 0 ? styles.pillDown : ''}`}>
          {formatSignedPercent(profitRatio)}
        </span>
      </span>

      {/* ========== 成交均價 → 現價 ========== */}
      <span className={styles.track} aria-hidden="true">
        <span className={styles.trackLine} />
        <m.span
          className={`${styles.trackFill} ${rising ? styles.trackFillUp : styles.trackFillDown}`}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          style={{
            left: `${Math.min(track.costAt, track.priceAt) * 100}%`,
            width: `${Math.abs(track.priceAt - track.costAt) * 100}%`,
            transformOrigin: rising ? 'left' : 'right',
          }}
        />
        <span className={`${styles.trackDot} ${styles.trackDotCost}`} style={{ left: `${track.costAt * 100}%` }} />
        <m.span
          className={`${styles.trackDot} ${rising ? styles.trackDotUp : styles.trackDotDown}`}
          initial={{ left: `${track.costAt * 100}%` }}
          animate={{ left: `${track.priceAt * 100}%` }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        />
      </span>
      <span className={`${styles.trackLabels} ${rising ? '' : styles.trackLabelsReversed}`}>
        <span>成交均價 {formatPrice(holding.avgCost)}</span>
        <span>現價 {formatPrice(holding.price)}</span>
      </span>

      {/* ========== 四格數字 ========== */}
      <span className={styles.stats}>
        <span>
          <span className={styles.label}>成交均價</span>
          <strong>{formatPrice(holding.avgCost)}</strong>
        </span>
        <span>
          <span className={styles.label}>現價{quote ? `・${quoteTimeLabel(quote, marketOpen)}` : ''}</span>
          <strong>{formatPrice(holding.price)}</strong>
        </span>
        <span>
          <span className={styles.label}>買入總價</span>
          <strong>{formatMoney(cost)}</strong>
        </span>
        <span>
          <span className={styles.label}>目前市值</span>
          <strong>{formatMoney(value)}</strong>
        </span>
      </span>

      {/* ========== 佔整體庫存比重 ========== */}
      <span className={styles.weight}>
        <span className={styles.weightTrack}>
          <m.span
            className={styles.weightFill}
            initial={{ width: 0 }}
            animate={{ width: `${weight * 100}%` }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
        </span>
        <span className={styles.weightLabel}>佔庫存 {Math.round(weight * 100)}%</span>
        {canEdit && <span className={styles.edit} aria-hidden="true"><PencilIcon size={14} /></span>}
      </span>
    </m.button>
  );
}

// ========== 股票庫存分頁 ==========

interface StockPortfolioProps {
  holdings: StockHolding[];
  /** stock-quote Worker 的報價；連不上時退回各檔手動記錄的股價 */
  live: UseStockQuotesResult;
  canEdit: boolean;
  onAdd: () => void;
  onEdit: (holding: StockHolding) => void;
}

export default function StockPortfolio({ holdings, live, canEdit, onAdd, onEdit }: StockPortfolioProps) {
  // ========== 估值 ==========
  // 有報價的用報價算，沒有的（連不上或代號查不到）用手動股價
  const valuations = useMemo(
    () => holdings.map((holding) => valuateHolding(applyQuote(holding, live.quotes.get(holding.symbol)))),
    [holdings, live.quotes],
  );
  const portfolio = useMemo(() => summarizePortfolio(valuations), [valuations]);
  const todayProfit = useMemo(
    () => (live.quotes.size > 0
      ? holdings.reduce((sum, holding) => sum + dayProfit(holding, live.quotes.get(holding.symbol)), 0)
      : null),
    [holdings, live.quotes],
  );

  // ========== 畫面 ==========
  return (
    <section className={`${panelStyles.panel} page-section-enter`} aria-label="股票庫存">
      <div className={panelStyles.panelHeader}>
        <h2 className={panelStyles.panelTitle}>股票庫存</h2>
        {canEdit && (
          <m.button
            type="button"
            className={panelStyles.smallButton}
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
          message="輸入代號或名稱、股數和成交均價，就會自動抓股價算出損益"
          actionText={canEdit ? '新增第一檔股票' : undefined}
          onAction={canEdit ? onAdd : undefined}
        />
      ) : (
        <>
          <QuoteBar live={live} />
          <PortfolioHero {...portfolio} todayProfit={todayProfit} />
          <ProfitChart valuations={valuations} />

          <div className={styles.cards}>
            <AnimatePresence initial={false}>
              {valuations.map((valuation, index) => (
                <m.div
                  key={valuation.holding.id}
                  layout
                  variants={listItem}
                  initial="hidden"
                  animate="show"
                  exit="exit"
                  transition={SPRING_SOFT}
                >
                  <HoldingCard
                    valuation={valuation}
                    stored={holdings[index]}
                    quote={live.quotes.get(valuation.holding.symbol)}
                    marketOpen={live.marketOpen}
                    weight={portfolio.value > 0 ? valuation.value / portfolio.value : 0}
                    canEdit={canEdit}
                    onEdit={() => onEdit(holdings[index])}
                  />
                </m.div>
              ))}
            </AnimatePresence>
          </div>
        </>
      )}

      <p className={panelStyles.panelHint}>
        盤中停在這頁會每 30 秒自動更新股價，收盤後或切到別的頁面就停止；連不上報價時改用上次記錄的股價。損益不含賣出時的手續費與證交稅。
      </p>
    </section>
  );
}

'use client';

import { useId, useMemo, useState, type PointerEvent } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { formatSignedPercent } from '@/utils/expenses';
import {
  areaPath,
  chartDomain,
  formatPrice,
  linePath,
  pointX,
  priceTicks,
  signedChange,
  timeTicks,
  yRatio,
  type ChartPoint,
  type ChartRange,
} from '@/utils/stocks';
import styles from './StockDetail.module.css';

// ========== 共用：顏色與時間標籤 ==========

/**
 * 圖形用的漲跌色（跑過 dataviz 色盲檢查的那一組），文字還是用全站的 .up／.down
 * 平盤算漲，跟卡片上的現價顏色一致
 */
function strokeColor(last: number, base: number): string {
  return last >= base ? '#c2452d' : '#1f8a70';
}

const TIME_FORMAT = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const DATE_FORMAT = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  month: 'numeric',
  day: 'numeric',
});

const FULL_DATE_FORMAT = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

/** 依區間決定時間要多細：當日只看幾點、五日要看哪天幾點、日線看日期 */
function pointLabel(seconds: number, range: ChartRange): string {
  const date = new Date(seconds * 1000);
  if (range === '1d') return TIME_FORMAT.format(date);
  if (range === '5d') return `${DATE_FORMAT.format(date)} ${TIME_FORMAT.format(date)}`;
  return FULL_DATE_FORMAT.format(date);
}

// ========== 關注卡片的小走勢圖 ==========

interface SparklineProps {
  closes: number[];
  /** 昨收：虛線參考線，也決定線是紅是綠 */
  prevClose: number;
  /** 當日線的橫軸總長（根數），盤中只畫到一部分 */
  slots: number;
}

/** 小走勢圖用的座標系；用 preserveAspectRatio="none" 撐滿卡片寬度，線寬靠 non-scaling-stroke 固定 */
const SPARK_W = 100;
const SPARK_H = 36;

/**
 * 卡片上的當日小走勢：線＋淡淡的漸層面積＋昨收虛線
 *
 * 只是讓人一眼看出今天是一路漲、一路跌還是震盪，所以不畫軸也不做 hover；要看細節點卡片開詳情。
 */
export function Sparkline({ closes, prevClose, slots }: SparklineProps) {
  const gradientId = useId();
  const domain = useMemo(() => chartDomain(closes, [prevClose]), [closes, prevClose]);
  if (closes.length === 0) return null;

  const color = strokeColor(closes[closes.length - 1], prevClose);
  const baseY = SPARK_H - yRatio(prevClose, domain) * SPARK_H;
  const baseVisible = baseY >= 0 && baseY <= SPARK_H;

  return (
    <svg
      className={styles.spark}
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {baseVisible && (
        <line
          x1="0"
          x2={SPARK_W}
          y1={baseY}
          y2={baseY}
          className={styles.baseLine}
          vectorEffect="non-scaling-stroke"
        />
      )}
      <path d={areaPath(closes, domain, SPARK_W, SPARK_H, slots)} fill={`url(#${gradientId})`} />
      <m.path
        d={linePath(closes, domain, SPARK_W, SPARK_H, slots)}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
}

// ========== 個股詳情的互動走勢圖 ==========

interface PriceChartProps {
  points: ChartPoint[];
  range: ChartRange;
  /** 比較基準：當日線用昨收，其他區間用區間第一個價 */
  base: number;
  /** 當日線才畫的昨收虛線 */
  showBase: boolean;
  /** 關注設定的買進目標價，0 代表沒設 */
  target: number;
  /** 持股的成交均價，0 代表沒有持股 */
  cost: number;
  slots?: number;
}

const CHART_W = 600;
const CHART_H = 220;

/**
 * 互動走勢圖：滑鼠或手指在圖上移動時顯示十字線，泡泡寫時間、價格和相對基準的漲跌
 *
 * SVG 只畫線跟面積（會被拉伸），文字標籤、十字線、圓點都用 HTML 疊在上面，
 * 這樣拉寬拉窄時字不會變形，圓點也維持正圓。
 */
export function PriceChart({ points, range, base, showBase, target, cost, slots }: PriceChartProps) {
  // ========== 幾何計算 ==========
  const gradientId = useId();
  const closes = useMemo(() => points.map(([, close]) => close), [points]);
  const domain = useMemo(
    () => chartDomain(closes, [showBase ? base : null, target > 0 ? target : null, cost > 0 ? cost : null]),
    [closes, base, showBase, target, cost],
  );
  const yTicks = useMemo(() => priceTicks(domain), [domain]);
  const xTicks = useMemo(() => timeTicks(points, range, slots), [points, range, slots]);
  const [focus, setFocus] = useState<number | null>(null);

  if (points.length === 0) return null;

  const last = closes[closes.length - 1];
  const color = strokeColor(last, base);
  const xPercent = (index: number): number => (pointX(index, closes.length, CHART_W, slots) / CHART_W) * 100;
  const yPercent = (value: number): number => (1 - yRatio(value, domain)) * 100;
  // 均價說明放在走勢離得比較遠的那一側，才不會蓋到線
  const costAbove = cost > domain.max;
  const costOnRight = costAbove ? last < closes[0] : last > closes[0];
  const inDomain = (value: number): boolean => value >= domain.min && value <= domain.max;

  // ========== 十字線：依指標位置找最近的點 ==========
  const total = Math.max(slots ?? closes.length, closes.length);
  const pick = (event: PointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    // 當日線盤中只畫到一半，指到右邊空白處時停在最後一個點
    setFocus(Math.min(Math.round(ratio * (total - 1)), closes.length - 1));
  };

  const focused = focus !== null ? points[focus] : null;
  const focusChange = focused ? focused[1] - base : 0;

  // ========== 畫面 ==========
  return (
    <div className={styles.chartBox}>
      <div
        className={`${styles.plot} ${range === '1d' ? styles.plotTall : ''}`}
        role="img"
        aria-label={`走勢圖，最新 ${formatPrice(last)}`}
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={() => setFocus(null)}
      >
        <svg
          className={styles.plotSvg}
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.2" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* 橫格線對齊右側的價格刻度 */}
          {yTicks.map((tick) => (
            <line
              key={tick.value}
              x1="0"
              x2={CHART_W}
              y1={CHART_H * (1 - yRatio(tick.value, domain))}
              y2={CHART_H * (1 - yRatio(tick.value, domain))}
              className={styles.gridLine}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={areaPath(closes, domain, CHART_W, CHART_H, slots)} fill={`url(#${gradientId})`} />
          <m.path
            key={`${range}-${points[0][0]}`}
            d={linePath(closes, domain, CHART_W, CHART_H, slots)}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          />
        </svg>

        {/* ========== 價格刻度：放在圖的右側留白 ========== */}
        {yTicks.map((tick) => (
          <span key={tick.value} className={styles.priceTick} style={{ top: `${yPercent(tick.value)}%` }} aria-hidden="true">
            {tick.label}
          </span>
        ))}

        {/* ========== 參考線：昨收、目標價、成交均價 ========== */}
        {showBase && inDomain(base) && (
          <span className={styles.refLine} style={{ top: `${yPercent(base)}%` }}>
            <span className={styles.refTag}>昨收 {formatPrice(base)}</span>
          </span>
        )}
        {target > 0 && inDomain(target) && (
          <span className={`${styles.refLine} ${styles.refTarget}`} style={{ top: `${yPercent(target)}%` }}>
            <span className={styles.refTag}>目標 {formatPrice(target)}</span>
          </span>
        )}

        {/* 均價離現價太遠時畫線會把走勢壓扁，改在邊緣用文字說明 */}
        {cost > 0 && (inDomain(cost) ? (
          <span className={`${styles.refLine} ${styles.refCost} ${yPercent(cost) > 50 ? styles.refCostBelow : ''}`} style={{ top: `${yPercent(cost)}%` }}>
            <span className={styles.refTag}>均價 {formatPrice(cost)}</span>
          </span>
        ) : (
          <span className={`${styles.costOutside} ${costAbove ? styles.costAbove : ''} ${costOnRight ? styles.costRight : ''}`}>
            均價 {formatPrice(cost)}，在圖{costAbove ? '上' : '下'}方
          </span>
        ))}

        {/* ========== 十字線與泡泡 ========== */}
        <AnimatePresence>
          {focused && focus !== null && (
            <m.span
              className={styles.crosshair}
              style={{ left: `${xPercent(focus)}%` }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              <span
                className={styles.focusDot}
                style={{ top: `${yPercent(focused[1])}%`, backgroundColor: color }}
              />
              <span
                className={`${styles.bubble} ${xPercent(focus) > 60 ? styles.bubbleLeft : ''}`}
              >
                <span>{pointLabel(focused[0], range)}</span>
                <strong>{formatPrice(focused[1])}</strong>
                <span className={focusChange >= 0 ? styles.up : styles.down}>
                  {signedChange(focusChange)}（{formatSignedPercent(base > 0 ? focusChange / base : 0)}）
                </span>
              </span>
            </m.span>
          )}
        </AnimatePresence>
      </div>

      {/* ========== 時間刻度 ========== */}
      <div className={styles.axis} aria-hidden="true">
        {xTicks.map((tick) => {
          const left = xPercent(tick.index);
          // 靠兩側的標籤往內對齊，才不會超出圖外
          const shift = left < 4 ? '0%' : left > 96 ? '-100%' : '-50%';
          return (
            <span key={tick.index} style={{ left: `${left}%`, transform: `translateX(${shift})` }}>{tick.label}</span>
          );
        })}
      </div>
    </div>
  );
}

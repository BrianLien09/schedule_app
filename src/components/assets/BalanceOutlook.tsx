'use client';

import { useMemo, useState, type PointerEvent } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { ExpenseAccount } from '@/data/expenses';
import { EditorSegmented } from '@/components/shared/EditorForm';
import { formatMoney, monthDayLabel, shortDateLabel, type BalancePoint } from '@/utils/expenses';
import { projectBalance, type UpcomingPayment } from '@/utils/ledger';
import { listItem, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import panelStyles from '@/components/expense/Expense.module.css';
import styles from './Assets.module.css';

export type OutlookRange = '30' | '90';

const RANGE_OPTIONS: { value: OutlookRange; label: string }[] = [
  { value: '30', label: '30 天' },
  { value: '90', label: '90 天' },
];

const VIEW_WIDTH = 100;
const VIEW_HEIGHT = 60;

/** 沒有待繳帳單時，未來還是留兩週，看得出「接下來沒有要扣的」 */
const MIN_FUTURE_DAYS = 14;

/** 最後一筆扣款後多留幾天，標記才不會貼在圖的邊緣 */
const FUTURE_PADDING_DAYS = 3;

function dueText(payment: UpcomingPayment): string {
  if (payment.daysUntil < 0) return `逾期 ${-payment.daysUntil} 天`;
  if (payment.daysUntil === 0) return '今天';
  return `${payment.daysUntil} 天後`;
}

interface BalanceOutlookProps {
  /** 過去每天的總餘額，最後一點是今天 */
  past: BalancePoint[];
  payments: UpcomingPayment[];
  accounts: ExpenseAccount[];
  range: OutlookRange;
  canEdit: boolean;
  onRangeChange: (range: OutlookRange) => void;
  onMarkPaid: (payment: UpcomingPayment) => void;
  /** 扣款帳戶不夠錢時，帶著帳戶與差額打開轉帳 */
  onTopUp: (payment: UpcomingPayment) => void;
}

/**
 * 餘額走勢＋未來扣款
 *
 * 左邊實線是過去每天的帳戶總餘額，右邊虛線是把待繳卡費扣掉之後的樣子，
 * 每個圓點對應下面清單的一筆帳單；指到其中一邊，另一邊會一起亮。
 */
export default function BalanceOutlook({
  past,
  payments,
  accounts,
  range,
  canEdit,
  onRangeChange,
  onMarkPaid,
  onTopUp,
}: BalanceOutlookProps) {
  // ========== 資料整理 ==========
  const [hover, setHover] = useState<number | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const today = past[past.length - 1];
  const current = today?.balance ?? 0;
  const futureDays = Math.max(MIN_FUTURE_DAYS, (payments[payments.length - 1]?.daysUntil ?? 0) + FUTURE_PADDING_DAYS);
  const future = useMemo(
    () => projectBalance(current, payments, new Date(), futureDays),
    [current, payments, futureDays],
  );
  const todayIndex = past.length - 1;
  // 今天同時是過去的最後一點與未來的第一點，合併時只留過去那個
  const points = useMemo(() => [...past, ...future.slice(1)], [past, future]);
  const totalDue = payments.reduce((sum, payment) => sum + payment.amount, 0);

  // ========== 座標換算 ==========
  const values = [...past, ...future].map((point) => point.balance);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // 上下各留一成，線才不會貼邊；餘額完全沒變時給一個固定範圍，避免除以 0
  const padding = (high - low || Math.abs(high) || 1) * 0.1;
  const bottom = low - padding;
  const span = high + padding - bottom;
  const x = (index: number): number => (index / Math.max(points.length - 1, 1)) * VIEW_WIDTH;
  const y = (value: number): number => VIEW_HEIGHT - ((value - bottom) / span) * VIEW_HEIGHT;
  const percentX = (index: number): string => `${x(index)}%`;
  const percentY = (value: number): string => `${(y(value) / VIEW_HEIGHT) * 100}%`;

  const pastLine = past
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(2)},${y(point.balance).toFixed(2)}`)
    .join(' ');
  // 扣款是某一天一次扣掉，用階梯線才不會看起來像慢慢變少
  const futureLine = future
    .map((point, offset) => {
      const px = x(todayIndex + offset).toFixed(2);
      const py = y(point.balance).toFixed(2);
      return offset === 0 ? `M${px},${py}` : `H${px} V${py}`;
    })
    .join(' ');

  // ========== 滑過顯示數值 ==========
  const handleMove = (event: PointerEvent<HTMLDivElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    setHover(Math.round(ratio * (points.length - 1)));
  };
  const active = hover === null ? null : points[hover];

  const accountName = (id: string | null): string => (
    accounts.find((account) => account.id === id)?.name ?? '扣款帳戶'
  );

  // ========== 畫面 ==========
  return (
    <section className={`${panelStyles.panel} page-section-enter page-section-enter-delay-1`} aria-label="餘額走勢與未來扣款">
      <div className={panelStyles.panelHeader}>
        <div>
          <h2 className={panelStyles.panelTitle}>餘額走勢與扣款</h2>
          <p className={panelStyles.summaryMeta}>
            {totalDue > 0
              ? <>現在 {formatMoney(current)}，扣完卡費剩 <strong className={future[future.length - 1].balance < 0 ? panelStyles.negativeText : styles.strong}>{formatMoney(future[future.length - 1].balance)}</strong></>
              : <>現在 {formatMoney(current)}，目前沒有待繳卡費</>}
          </p>
        </div>
        <EditorSegmented value={range} options={RANGE_OPTIONS} ariaLabel="走勢區間" size="compact" animated onChange={onRangeChange} />
      </div>

      {/* ========== 走勢圖 ========== */}
      <div className={styles.chart}>
        <div className={styles.scale} aria-hidden="true">
          <span style={{ top: percentY(high) }}>{formatMoney(high)}</span>
          {high !== low && <span style={{ top: percentY(low) }}>{formatMoney(low)}</span>}
        </div>
        <div
          className={styles.plot}
          role="img"
          aria-label={`過去 ${range} 天從 ${formatMoney(past[0]?.balance ?? 0)} 到 ${formatMoney(current)}，扣完待繳卡費剩 ${formatMoney(future[future.length - 1].balance)}`}
          onPointerMove={handleMove}
          onPointerDown={handleMove}
          onPointerLeave={() => setHover(null)}
        >
          <span className={styles.gridLine} style={{ top: percentY(high) }} />
          {high !== low && <span className={styles.gridLine} style={{ top: percentY(low) }} />}
          <span className={styles.futureZone} style={{ left: percentX(todayIndex) }} />

          <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
            {/* 換區間時給 key，線重新畫一次 */}
            <m.path
              key={`past-${range}`}
              d={pastLine}
              className={styles.pastLine}
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            />
            <m.path
              key={`future-${range}`}
              d={futureLine}
              className={styles.futureLine}
              vectorEffect="non-scaling-stroke"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, delay: 0.6 }}
            />
          </svg>

          {payments.map((payment, index) => {
            const offset = Math.max(payment.daysUntil, 0);
            const focused = focusKey === payment.key;
            return (
              <m.span
                key={payment.key}
                className={`${styles.marker} ${payment.shortage > 0 ? styles.markerShort : ''}`}
                style={{ left: percentX(todayIndex + offset), top: percentY(future[offset].balance) }}
                initial={{ scale: 0 }}
                animate={{ scale: focused ? 1.6 : 1 }}
                transition={{ ...SPRING_SNAPPY, delay: focusKey ? 0 : 0.7 + index * 0.08 }}
              />
            );
          })}

          {active && hover !== null && (
            <>
              <span className={styles.cursor} style={{ left: percentX(hover) }} />
              <span className={styles.cursorDot} style={{ left: percentX(hover), top: percentY(active.balance) }} />
              <span
                className={`${styles.tip} ${hover > points.length / 2 ? styles.tipLeft : ''}`}
                style={{ left: percentX(hover) }}
              >
                {monthDayLabel(active.date)}{hover > todayIndex && '（預估）'}
                <strong>{formatMoney(active.balance)}</strong>
              </span>
            </>
          )}
        </div>
        <div className={styles.axis} aria-hidden="true">
          <span>{past[0] && monthDayLabel(past[0].date)}</span>
          <span className={styles.axisToday} style={{ left: percentX(todayIndex) }}>今天</span>
          <span>{monthDayLabel(future[future.length - 1].date)}</span>
        </div>
      </div>

      {/* ========== 扣款時間軸 ========== */}
      {payments.length > 0 && (
        <ul className={styles.timeline}>
          <AnimatePresence initial={false}>
            {payments.map((payment) => (
              <m.li
                key={payment.key}
                layout
                variants={listItem}
                initial="hidden"
                animate="show"
                exit="exit"
                transition={SPRING_SOFT}
                className={`${styles.payment} ${focusKey === payment.key ? styles.paymentActive : ''}`}
                onPointerEnter={() => setFocusKey(payment.key)}
                onPointerLeave={() => setFocusKey(null)}
              >
                <span className={styles.paymentDate}>
                  <strong>{monthDayLabel(payment.dueDate)}</strong>
                  <span className={payment.daysUntil < 0 ? panelStyles.negativeText : undefined}>{dueText(payment)}</span>
                </span>
                <span className={styles.paymentMain}>
                  <strong>{payment.card.name}</strong>
                  <span>
                    {payment.payFrom ? `從 ${accountName(payment.payFrom)} 自動扣` : '要自己繳'}
                    {payment.accumulating && `・累積中，${shortDateLabel(payment.statementDate)} 結帳`}
                  </span>
                  {payment.shortage > 0 && (
                    <span className={panelStyles.negativeText}>餘額不足，還差 {formatMoney(payment.shortage)}</span>
                  )}
                </span>
                <span className={styles.paymentSide}>
                  <strong>{formatMoney(payment.amount)}</strong>
                  {canEdit && payment.shortage > 0 && (
                    <button type="button" className={panelStyles.smallButton} onClick={() => onTopUp(payment)}>轉錢進去</button>
                  )}
                  {canEdit && !payment.payFrom && !payment.accumulating && (
                    <button type="button" className={panelStyles.smallButton} onClick={() => onMarkPaid(payment)}>標記已繳</button>
                  )}
                </span>
              </m.li>
            ))}
          </AnimatePresence>
        </ul>
      )}

      <p className={panelStyles.panelHint}>虛線只扣掉已經記在卡上的消費，還沒算接下來的收入與花費。</p>
    </section>
  );
}

'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { AnimatePresence, m, type Variants } from 'motion/react';
import type { ExpenseCategory, ExpenseRecord } from '@/data/expenses';
import { useCountUp } from '@/hooks/useCountUp';
import MonthStepper from '@/components/shared/pickers/MonthStepper';
import { PencilIcon, ReceiptIcon } from '@/components/shared/Icons';
import { budgetStatus, categoryBreakdown, formatMoney, summarizeRecords } from '@/utils/expenses';
import { compactAmount, spendingCalendar, type CalendarCell } from '@/utils/ledger';
import { localDateKey } from '@/utils/agenda';
import { SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import panelStyles from './Expense.module.css';
import styles from './Ledger.module.css';

type ColorStyle = CSSProperties & Record<'--cat-color', string>;

const WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日'] as const;

/** 換月時往左或往右滑，direction 是 1（下個月）或 -1（上個月） */
const monthSlide: Variants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 28 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.26, ease: [0.22, 1, 0.36, 1] } },
  exit: (direction: number) => ({ opacity: 0, x: direction * -28, transition: { duration: 0.14 } }),
};

function cellLabel(cell: CalendarCell, isToday: boolean): string {
  const month = Number(cell.date.slice(5, 7));
  const parts = [`${isToday ? '今天，' : ''}${month} 月 ${cell.day} 日`];
  if (cell.expense > 0) parts.push(`支出 ${formatMoney(cell.expense)}`);
  if (cell.income > 0) parts.push(`收入 ${formatMoney(cell.income)}`);
  if (cell.count === 0) parts.push('沒有紀錄');
  return parts.join('，');
}

interface LedgerCalendarProps {
  /** 當月全部紀錄，還沒套用篩選 */
  monthRecords: ExpenseRecord[];
  categories: ExpenseCategory[];
  monthKey: string;
  budget: number;
  selectedDate: string | null;
  selectedCategoryId: string | null;
  /** 剛記下的那一筆：日期用來找格子，id 換了就重播一次上色 */
  stamped: { id: string; date: string } | null;
  onMonthChange: (monthKey: string) => void;
  onSelectDate: (date: string | null) => void;
  onSelectCategory: (categoryId: string | null) => void;
  onOpenReceipt: () => void;
  onOpenSettings: () => void;
}

/**
 * 月曆帳本：整個記帳頁的主角
 *
 * 一格就是一天，花越多顏色越深，哪天爆掉、哪天忘了記一眼就看得到。
 * 點日期或分類會連動旁邊的明細；選了分類時月曆也只算那個分類，看得出「飲料都集中在哪幾天」。
 */
export default function LedgerCalendar({
  monthRecords,
  categories,
  monthKey,
  budget,
  selectedDate,
  selectedCategoryId,
  stamped,
  onMonthChange,
  onSelectDate,
  onSelectCategory,
  onOpenReceipt,
  onOpenSettings,
}: LedgerCalendarProps) {
  // ========== 資料整理 ==========
  const summary = useMemo(() => summarizeRecords(monthRecords), [monthRecords]);
  const breakdown = useMemo(() => categoryBreakdown(monthRecords, categories), [monthRecords, categories]);
  const cells = useMemo(() => {
    const visible = selectedCategoryId
      ? monthRecords.filter((record) => record.categoryId === selectedCategoryId)
      : monthRecords;
    return spendingCalendar(visible, monthKey);
  }, [monthRecords, monthKey, selectedCategoryId]);

  const now = new Date();
  const todayKey = localDateKey(now);
  const status = budgetStatus(budget, summary.expense, monthKey, now);
  const animatedSpent = useCountUp(summary.expense);

  // ========== 換月方向 ==========
  // 月份也會因為「補記別的月」從外面改變，所以比對前後月份來決定方向，不靠按鈕
  const [shown, setShown] = useState({ monthKey, direction: 1 });
  if (shown.monthKey !== monthKey) {
    setShown({ monthKey, direction: monthKey > shown.monthKey ? 1 : -1 });
  }

  // ========== 畫面 ==========
  return (
    <section className={`${panelStyles.panel} page-section-enter`} aria-label="月曆帳本">
      <div className={styles.calendarTop}>
        <MonthStepper value={monthKey} onChange={onMonthChange} ariaLabel="切換月份" />
        <m.button
          type="button"
          className={`${panelStyles.smallButton} ${panelStyles.smallButtonMuted}`}
          whileTap={{ scale: 0.96 }}
          transition={SPRING_SNAPPY}
          onClick={onOpenReceipt}
        >
          <ReceiptIcon size={16} />月結
        </m.button>
      </div>

      {/* ========== 本月支出與預算 ========== */}
      <div className={styles.summary}>
        <div className={panelStyles.summaryNumbers}>
          <span className={panelStyles.summaryLabel}>本月支出</span>
          <strong className={panelStyles.summarySpent}>{formatMoney(animatedSpent)}</strong>
          <span className={panelStyles.summaryMeta}>
            收入 <span className={panelStyles.incomeText}>{formatMoney(summary.income)}</span>・{summary.count} 筆
          </span>
        </div>

        <div className={panelStyles.summaryBudget}>
          {status ? (
            <>
              <div
                className={panelStyles.summaryMeter}
                role="meter"
                aria-label="預算使用量"
                aria-valuemin={0}
                aria-valuemax={status.budget}
                aria-valuenow={Math.min(status.spent, status.budget)}
              >
                <m.span
                  className={`${panelStyles.summaryMeterFill} ${panelStyles[`summaryMeter_${status.level}`]}`}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(status.ratio, 1) }}
                  transition={SPRING_SOFT}
                />
              </div>
              <button type="button" className={styles.budgetButton} onClick={onOpenSettings}>
                <span>
                  {status.level === 'over'
                    ? <>超出預算 <strong className={panelStyles.negativeText}>{formatMoney(-status.remaining)}</strong></>
                    : <>預算剩 <strong>{formatMoney(status.remaining)}</strong>{status.dailyAllowance !== null && `，每天約 ${formatMoney(status.dailyAllowance)}`}</>}
                </span>
                <PencilIcon size={14} />
              </button>
            </>
          ) : (
            <button type="button" className={styles.budgetButton} onClick={onOpenSettings}>
              <span>設定每月預算，這裡會顯示還能花多少</span>
              <PencilIcon size={14} />
            </button>
          )}
        </div>
      </div>

      {/* ========== 月曆 ========== */}
      <div className={styles.calendar}>
        <div className={styles.weekRow} aria-hidden="true">
          {WEEK_HEADERS.map((day) => <span key={day}>{day}</span>)}
        </div>
        <AnimatePresence mode="wait" initial={false} custom={shown.direction}>
          <m.div
            key={monthKey}
            className={styles.dayGrid}
            role="group"
            aria-label="選擇日期"
            variants={monthSlide}
            custom={shown.direction}
            initial="enter"
            animate="center"
            exit="exit"
          >
            {cells.map((cell) => {
              if (cell.outside) return <span key={cell.date} className={styles.dayBlank} aria-hidden="true" />;
              const selected = cell.date === selectedDate;
              const isToday = cell.date === todayKey;
              return (
                <m.button
                  key={cell.date}
                  type="button"
                  className={`${styles.day} ${styles[`level${cell.level}`]} ${isToday ? styles.dayToday : ''}`}
                  aria-pressed={selected}
                  aria-current={isToday ? 'date' : undefined}
                  aria-label={cellLabel(cell, isToday)}
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => onSelectDate(selected ? null : cell.date)}
                >
                  {/* 選取框在日期之間滑動，不會瞬間跳過去 */}
                  {selected && <m.span layoutId="ledger-day" className={styles.dayRing} transition={SPRING_SNAPPY} />}
                  {/* 記完帳那格蓋一圈暈開的顏色，知道剛剛記到哪一天 */}
                  {stamped?.date === cell.date && (
                    <m.span
                      key={stamped.id}
                      className={styles.dayStamp}
                      initial={{ opacity: 0.75, scale: 0.3 }}
                      animate={{ opacity: 0, scale: 1.5 }}
                      transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
                      aria-hidden="true"
                    />
                  )}
                  <span className={styles.dayNumber}>{cell.day}</span>
                  {cell.expense > 0 && <span className={styles.dayAmount}>{compactAmount(cell.expense)}</span>}
                  {cell.income > 0 && <span className={styles.dayIncome} aria-hidden="true" />}
                </m.button>
              );
            })}
          </m.div>
        </AnimatePresence>
        <div className={styles.legend} aria-hidden="true">
          <span className={styles.legendIncome}><span className={styles.dayIncomeKey} />有收入</span>
          <span className={styles.legendScale}>
            花得少
            {([1, 2, 3, 4] as const).map((level) => (
              <span key={level} className={`${styles.legendCell} ${styles[`level${level}`]}`} />
            ))}
            花得多
          </span>
        </div>
      </div>

      {/* ========== 分類：比例條＋可以點的分類 ========== */}
      {breakdown.length > 0 && (
        <div className={styles.categories}>
          <h2 className={styles.subTitle}>花在哪裡</h2>
          <div className={styles.shareBar} aria-hidden="true">
            {breakdown.map(({ category, amount }) => (
              <m.span
                key={category.id}
                layout
                className={styles.shareSegment}
                style={{ flexGrow: amount, backgroundColor: category.color }}
                animate={{ opacity: selectedCategoryId && selectedCategoryId !== category.id ? 0.25 : 1 }}
                transition={SPRING_SOFT}
                onClick={() => onSelectCategory(selectedCategoryId === category.id ? null : category.id)}
              />
            ))}
          </div>
          <div className={styles.categoryChips} role="group" aria-label="依分類篩選">
            {breakdown.map(({ category, amount, ratio }) => {
              const active = selectedCategoryId === category.id;
              const style: ColorStyle = { '--cat-color': category.color };
              return (
                <m.button
                  key={category.id}
                  type="button"
                  className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                  style={style}
                  aria-pressed={active}
                  whileTap={{ scale: 0.96 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => onSelectCategory(active ? null : category.id)}
                >
                  <span className={styles.chipIcon}><ExpenseCategoryIcon icon={category.icon} size={16} /></span>
                  <span className={styles.chipName}>{category.name}</span>
                  <strong>{formatMoney(amount)}</strong>
                  <small>{Math.round(ratio * 100)}%</small>
                </m.button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

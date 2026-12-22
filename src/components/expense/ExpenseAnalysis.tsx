'use client';

import { useMemo, type CSSProperties } from 'react';
import {
  CASH_ACCOUNT_LABEL,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseCategory,
  type ExpenseRecord,
} from '@/data/expenses';
import { useCountUp } from '@/hooks/useCountUp';
import { EmptyState } from '@/components/shared/Loading';
import MonthStepper from '@/components/shared/pickers/MonthStepper';
import { ChartBarIcon } from '@/components/shared/Icons';
import {
  categoryComparison,
  dailyAverage,
  formatMoney,
  formatSignedPercent,
  monthlyTrend,
  recordsInMonth,
  shortDateLabel,
  spendingByAccount,
  summarizeRecords,
  topExpenses,
} from '@/utils/expenses';
import { shiftMonthKey } from '@/utils/pickerDateTime';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import styles from './ExpenseAnalysis.module.css';

type BarStyle = CSSProperties & Record<'--cat-color' | '--bar', string>;
type TrendStyle = CSSProperties & Record<'--bar', string>;

/** 趨勢圖看幾個月：半年剛好看得出季節性（開學、年節），手機上也排得下 */
const TREND_MONTHS = 6;

interface ExpenseAnalysisProps {
  records: ExpenseRecord[];
  accounts: ExpenseAccount[];
  categories: ExpenseCategory[];
  monthKey: string;
  budget: number;
  onMonthChange: (monthKey: string) => void;
  onSelectRecord: (record: ExpenseRecord) => void;
  /** 點分類回到帳本，看那個分類的明細 */
  onSelectCategory: (categoryId: string) => void;
}

/** 「比上月多 12.5%」這類句子：上個月是 0 時沒有比例可算，只說金額 */
function compareText(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? '跟上個月一樣' : '上個月沒有支出';
  const diff = current - previous;
  if (diff === 0) return '跟上個月一樣';
  return `比上月${diff > 0 ? '多' : '少'} ${formatMoney(Math.abs(diff))}（${formatSignedPercent(diff / previous)}）`;
}

/**
 * 每月支出分析
 *
 * 記帳頁的收據回答「這個月花多少」，這頁回答「花在哪、跟上個月比怎樣、趨勢往哪走」。
 * 圖表都用 CSS 長條畫，不引入圖表套件：資料量最多幾十個分類，DOM 畫就夠，也不會讓首次載入變慢。
 */
export default function ExpenseAnalysis({
  records,
  accounts,
  categories,
  monthKey,
  budget,
  onMonthChange,
  onSelectRecord,
  onSelectCategory,
}: ExpenseAnalysisProps) {
  // ========== 資料整理 ==========
  const current = useMemo(() => recordsInMonth(records, monthKey), [records, monthKey]);
  const previous = useMemo(() => recordsInMonth(records, shiftMonthKey(monthKey, -1)), [records, monthKey]);
  const summary = useMemo(() => summarizeRecords(current), [current]);
  const previousSummary = useMemo(() => summarizeRecords(previous), [previous]);
  const trend = useMemo(() => monthlyTrend(records, monthKey, TREND_MONTHS), [records, monthKey]);
  const comparison = useMemo(() => categoryComparison(current, previous, categories), [current, previous, categories]);
  const byAccount = useMemo(() => spendingByAccount(current), [current]);
  const biggest = useMemo(() => topExpenses(current, 5), [current]);

  const daily = dailyAverage(summary.expense, monthKey, new Date());
  const balance = summary.income - summary.expense;
  const savingRate = summary.income > 0 ? balance / summary.income : null;
  const animatedExpense = useCountUp(summary.expense);

  // 趨勢圖的刻度上限：取最大值與預算的較大者，預算線才不會跑出圖外
  const trendMax = Math.max(...trend.map((item) => item.expense), budget, 1);
  const categoryMax = Math.max(...comparison.map((item) => Math.max(item.amount, item.previousAmount)), 1);
  const trendAverage = Math.round(
    trend.slice(0, -1).reduce((sum, item) => sum + item.expense, 0) / (TREND_MONTHS - 1),
  );

  const accountName = (id: string): string => {
    if (!id) return CASH_ACCOUNT_LABEL;
    return accounts.find((account) => account.id === id)?.name ?? '已刪除的帳戶';
  };

  // ========== 畫面 ==========
  return (
    <div className={styles.analysis}>
      <section className={`${styles.card} ${styles.overview} page-section-enter`} aria-label="本月概況">
        <div className={styles.overviewHeader}>
          <MonthStepper value={monthKey} onChange={onMonthChange} ariaLabel="切換分析月份" />
        </div>

        <div className={styles.hero}>
          <span className={styles.label}>本月支出</span>
          <strong className={styles.heroValue}>{formatMoney(animatedExpense)}</strong>
          <span className={styles.meta}>{compareText(summary.expense, previousSummary.expense)}</span>
        </div>

        <dl className={styles.tiles}>
          <div className={styles.tile}>
            <dt>收入</dt>
            <dd>{formatMoney(summary.income)}</dd>
          </div>
          <div className={styles.tile}>
            <dt>結餘</dt>
            <dd className={balance < 0 ? styles.worse : ''}>{formatMoney(balance)}</dd>
            {savingRate !== null && <span>儲蓄率 {Math.round(savingRate * 100)}%</span>}
          </div>
          <div className={styles.tile}>
            <dt>日均支出</dt>
            <dd>{daily === null ? '—' : formatMoney(daily)}</dd>
          </div>
          <div className={styles.tile}>
            <dt>前 5 個月平均</dt>
            <dd>{formatMoney(trendAverage)}</dd>
          </div>
        </dl>
      </section>

      {/* 月份切換時給 key，圖表重新長一次，看得出資料換了 */}
      <div key={monthKey} className={styles.grid}>
        <section className={`${styles.card} ${styles.wide} page-section-enter page-section-enter-delay-1`} aria-label="近半年支出趨勢">
          <div className={styles.cardHeader}>
            <h2 className={styles.title}>近 {TREND_MONTHS} 個月支出</h2>
            {budget > 0 && <span className={styles.legendBudget}>虛線：每月預算 {formatMoney(budget)}</span>}
          </div>
          <div className={styles.trend}>
            {trend.map((item, index) => {
              const active = item.monthKey === monthKey;
              const month = Number(item.monthKey.slice(5));
              const style: TrendStyle = { '--bar': `${(item.expense / trendMax) * 100}%`, animationDelay: `${index * 60}ms` };
              return (
                <button
                  key={item.monthKey}
                  type="button"
                  className={`${styles.trendColumn} ${active ? styles.trendActive : ''}`}
                  style={style}
                  aria-label={`${month} 月支出 ${formatMoney(item.expense)}，收入 ${formatMoney(item.income)}`}
                  aria-pressed={active}
                  onClick={() => onMonthChange(item.monthKey)}
                >
                  {/* 只在目前月份標數字，其餘滑過或點了才看，避免一排數字擠在一起 */}
                  <span className={styles.trendTip} role="tooltip">
                    支出 {formatMoney(item.expense)}
                    <br />
                    收入 {formatMoney(item.income)}
                  </span>
                  <span className={styles.trendTrack}>
                    {/* 預算線畫在每一欄裡，跟長條用同一個高度基準，連起來就是一條虛線 */}
                    {budget > 0 && (
                      <span className={styles.budgetLine} style={{ bottom: `${(budget / trendMax) * 100}%` }} aria-hidden="true" />
                    )}
                    {active && <span className={styles.trendValue}>{formatMoney(item.expense)}</span>}
                    <span className={styles.trendBar} />
                  </span>
                  <span className={styles.trendLabel}>{month} 月</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className={`${styles.card} ${styles.wide} page-section-enter page-section-enter-delay-2`} aria-label="分類支出與上月比較">
          <div className={styles.cardHeader}>
            <h2 className={styles.title}>花在哪裡</h2>
            <span className={styles.legendHint}>淡色條是上個月，點分類看明細</span>
          </div>
          {comparison.length === 0 ? (
            <EmptyState compact icon={<ChartBarIcon size={36} />} title="這兩個月都沒有支出" message="記幾筆帳之後，這裡會列出每個分類花了多少、跟上個月比多還少" />
          ) : (
            <ul className={styles.categoryList}>
              {comparison.map((item, index) => {
                const category = findExpenseCategory(item.category.id, categories);
                const style: BarStyle = {
                  '--cat-color': category.color,
                  '--bar': `${(item.amount / categoryMax) * 100}%`,
                };
                return (
                  <li
                    key={category.id}
                    className="anim-enter"
                    style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
                  >
                    <button type="button" className={styles.categoryRow} style={style} onClick={() => onSelectCategory(category.id)}>
                      <span className={styles.categoryIcon}><ExpenseCategoryIcon icon={category.icon} size={16} /></span>
                      <span className={styles.categoryMain}>
                        <span className={styles.categoryTop}>
                          <span className={styles.categoryName}>{category.name}</span>
                          <span className={styles.categoryAmount}>
                            {formatMoney(item.amount)}
                            {item.amount > 0 && <small>{Math.round(item.ratio * 100)}%</small>}
                          </span>
                        </span>
                        <span className={styles.categoryTrack}>
                          <span
                            className={styles.categoryPrevious}
                            style={{ width: `${(item.previousAmount / categoryMax) * 100}%` }}
                          />
                          <span className={styles.categoryBar} />
                        </span>
                        {/* 增減用文字＋箭頭表達，不只靠顏色 */}
                        <span className={`${styles.delta} ${item.delta > 0 ? styles.worse : item.delta < 0 ? styles.better : ''}`}>
                          {item.delta === 0
                            ? '跟上月持平'
                            : `${item.delta > 0 ? '▲ 多' : '▼ 少'} ${formatMoney(Math.abs(item.delta))}`}
                          <span className={styles.deltaBase}>（上月 {formatMoney(item.previousAmount)}）</span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={`${styles.card} page-section-enter page-section-enter-delay-3`} aria-label="付款方式">
          <h2 className={styles.title}>用什麼付</h2>
          {byAccount.length === 0 ? (
            <p className={styles.empty}>這個月還沒有支出</p>
          ) : (
            <ul className={styles.accountList}>
              {byAccount.map((item) => (
                <li key={item.accountId || 'cash'} className={styles.accountRow}>
                  <span className={styles.categoryTop}>
                    <span className={styles.categoryName}>{accountName(item.accountId)}</span>
                    <span className={styles.categoryAmount}>
                      {formatMoney(item.amount)}<small>{Math.round(item.ratio * 100)}%</small>
                    </span>
                  </span>
                  <span className={styles.categoryTrack}>
                    <span className={styles.accountBar} style={{ width: `${item.ratio * 100}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${styles.card} page-section-enter page-section-enter-delay-3`} aria-label="最大筆支出">
          <h2 className={styles.title}>最大筆的 5 筆</h2>
          {biggest.length === 0 ? (
            <p className={styles.empty}>這個月還沒有支出</p>
          ) : (
            <ol className={styles.topList}>
              {biggest.map((record, index) => {
                const category = findExpenseCategory(record.categoryId, categories);
                return (
                  <li key={record.id}>
                    <button type="button" className={styles.topRow} onClick={() => onSelectRecord(record)}>
                      <span className={styles.topRank}>{index + 1}</span>
                      <span className={styles.topText}>
                        <strong>{record.note || category.name}</strong>
                        <span>{shortDateLabel(record.date)}・{category.name}</span>
                      </span>
                      <span className={styles.topAmount}>{formatMoney(record.amount)}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

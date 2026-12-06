'use client';

import { useMemo, type CSSProperties } from 'react';
import {
  CASH_ACCOUNT_LABEL,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseRecord,
} from '@/data/expenses';
import MonthStepper from '@/components/shared/pickers/MonthStepper';
import { EmptyState } from '@/components/shared/Loading';
import { ReceiptIcon } from '@/components/shared/Icons';
import {
  categoryBreakdown,
  formatMoney,
  groupRecordsByDate,
  recordsInMonth,
  shortDateLabel,
  summarizeRecords,
} from '@/utils/expenses';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import styles from './Expense.module.css';

type ColorStyle = CSSProperties & Record<'--cat-color', string>;

/** 分類排行只列前幾名，其餘手機上會太長；完整明細在下方列表 */
const BREAKDOWN_LIMIT = 6;

interface ExpenseMonthViewProps {
  records: ExpenseRecord[];
  accounts: ExpenseAccount[];
  monthKey: string;
  onMonthChange: (monthKey: string) => void;
  onSelectRecord: (record: ExpenseRecord) => void;
}

export default function ExpenseMonthView({ records, accounts, monthKey, onMonthChange, onSelectRecord }: ExpenseMonthViewProps) {
  // ========== 當月資料整理 ==========
  const monthRecords = useMemo(() => recordsInMonth(records, monthKey), [records, monthKey]);
  const summary = useMemo(() => summarizeRecords(monthRecords), [monthRecords]);
  const breakdown = useMemo(() => categoryBreakdown(monthRecords).slice(0, BREAKDOWN_LIMIT), [monthRecords]);
  const groups = useMemo(() => groupRecordsByDate(monthRecords), [monthRecords]);
  const balance = summary.income - summary.expense;

  const accountName = (id: string): string => {
    if (!id) return CASH_ACCOUNT_LABEL;
    return accounts.find((account) => account.id === id)?.name ?? '已刪除的帳戶';
  };

  // ========== 畫面 ==========
  return (
    <section className={`${styles.panel} page-section-enter page-section-enter-delay-2`} aria-label="每月明細">
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>每月明細</h2>
        <MonthStepper value={monthKey} onChange={onMonthChange} ariaLabel="切換月份" />
      </div>

      {/* 月份切換時給 key，數字跟列表會重新播進場動畫，看得出資料換了 */}
      <div key={monthKey} className={styles.monthBody}>
        <div className={styles.summaryGrid}>
          <div className={styles.summaryTile}>
            <span className={styles.summaryLabel}>支出</span>
            <strong className={styles.summaryValue}>{formatMoney(summary.expense)}</strong>
          </div>
          <div className={styles.summaryTile}>
            <span className={styles.summaryLabel}>收入</span>
            <strong className={`${styles.summaryValue} ${styles.incomeText}`}>{formatMoney(summary.income)}</strong>
          </div>
          <div className={styles.summaryTile}>
            <span className={styles.summaryLabel}>結餘</span>
            <strong className={`${styles.summaryValue} ${balance < 0 ? styles.negativeText : ''}`}>
              {balance < 0 ? '-' : ''}{formatMoney(Math.abs(balance))}
            </strong>
          </div>
        </div>

        {breakdown.length > 0 && (
          <ul className={styles.breakdown} aria-label="支出分類排行">
            {breakdown.map(({ category, amount, ratio }) => {
              const style: ColorStyle = { '--cat-color': category.color };
              return (
                <li key={category.id} className={styles.breakdownRow} style={style}>
                  <span className={styles.breakdownName}>
                    <span className={styles.recordIcon}>
                      <ExpenseCategoryIcon icon={category.icon} size={15} />
                    </span>
                    {category.name}
                  </span>
                  <span className={styles.breakdownBar} aria-hidden="true">
                    <span className={styles.breakdownFill} style={{ width: `${Math.max(ratio * 100, 2)}%` }} />
                  </span>
                  <span className={styles.breakdownAmount}>
                    {formatMoney(amount)}
                    <small>{Math.round(ratio * 100)}%</small>
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {groups.length === 0 ? (
          <EmptyState compact icon={<ReceiptIcon size={36} />} title="這個月還沒有紀錄" message="在上方輸入金額、點一個分類就記好了" />
        ) : (
          <div className={styles.dayGroups}>
            {groups.map((group, index) => (
              <div key={group.date} className={`${styles.dayGroup} anim-enter`} style={{ '--i': Math.min(index, 8) } as CSSProperties}>
                <div className={styles.dayHeader}>
                  <span>{shortDateLabel(group.date)}</span>
                  <span className={styles.dayTotal}>
                    {group.expense > 0 && <>支出 {formatMoney(group.expense)}</>}
                    {group.expense > 0 && group.income > 0 && '・'}
                    {group.income > 0 && <span className={styles.incomeText}>收入 {formatMoney(group.income)}</span>}
                  </span>
                </div>
                <ul className={styles.recordList}>
                  {group.records.map((record) => {
                    const category = findExpenseCategory(record.categoryId);
                    const style: ColorStyle = { '--cat-color': category.color };
                    return (
                      <li key={record.id}>
                        <button type="button" className={styles.recordRow} style={style} onClick={() => onSelectRecord(record)}>
                          <span className={styles.recordIcon}>
                            <ExpenseCategoryIcon icon={category.icon} size={18} />
                          </span>
                          <span className={styles.recordText}>
                            <span className={styles.recordTitle}>{record.note || category.name}</span>
                            <span className={styles.recordMeta}>
                              {record.note ? `${category.name}・` : ''}{accountName(record.accountId)}
                            </span>
                          </span>
                          <span className={`${styles.recordAmount} ${record.kind === 'income' ? styles.incomeText : ''}`}>
                            {record.kind === 'income' ? '+' : '-'}{formatMoney(record.amount)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useExpenseData } from '@/hooks/useExpenseData';
import { useCountUp } from '@/hooks/useCountUp';
import { CreditCardIcon, ReceiptIcon } from '@/components/shared/Icons';
import { useCreditCardStatuses } from '@/components/expense/ExpenseAccountPanel';
import { localDateKey } from '@/utils/agenda';
import {
  budgetStatus,
  formatMoney,
  needsPaymentReminder,
  recordsInMonth,
  shortDateLabel,
  summarizeRecords,
} from '@/utils/expenses';
import type { ExpenseAccount, ExpenseRecord, ExpenseSettings } from '@/data/expenses';
import styles from './HomeExpenseCard.module.css';

interface HomeExpenseCardProps {
  now: Date;
}

interface HomeExpenseCardViewProps extends HomeExpenseCardProps {
  records: ExpenseRecord[];
  accounts: ExpenseAccount[];
  settings: ExpenseSettings;
}

/**
 * 首頁的記帳摘要：本月花了多少、預算還剩多少、哪張卡快到期
 *
 * 自己讀記帳資料而不是由首頁傳進來，首頁其他區塊就不用知道記帳的存在。
 * 完全沒用過記帳（沒紀錄、沒帳戶、沒預算）的家人不會看到這張卡，首頁不會多一塊空白。
 */
export default function HomeExpenseCard({ now }: HomeExpenseCardProps) {
  const { records, accounts, settings, loading } = useExpenseData();
  const unused = records.length === 0 && accounts.length === 0 && settings.monthlyBudget === 0;
  if (loading || unused) return null;
  return <HomeExpenseCardView now={now} records={records} accounts={accounts} settings={settings} />;
}

/** 純畫面：資料由外面傳入，方便在沒有登入的情況下預覽 */
export function HomeExpenseCardView({ now, records, accounts, settings }: HomeExpenseCardViewProps) {
  // ========== 資料整理 ==========
  const statuses = useCreditCardStatuses(accounts, records);
  const monthKey = localDateKey(now).slice(0, 7);
  const today = localDateKey(now);

  const month = useMemo(() => summarizeRecords(recordsInMonth(records, monthKey)), [records, monthKey]);
  const todaySpent = useMemo(
    () => summarizeRecords(records.filter((record) => record.date === today)).expense,
    [records, today],
  );
  const budget = budgetStatus(settings.monthlyBudget, month.expense, monthKey, now);
  const dueCards = statuses.filter(({ status }) => needsPaymentReminder(status));
  const animatedSpent = useCountUp(month.expense);

  // ========== 畫面 ==========
  return (
    <section
      className={`${styles.card} ${budget?.level === 'over' ? styles.cardOver : budget?.level === 'warn' ? styles.cardWarn : ''} page-section-enter page-section-enter-delay-2`}
      aria-labelledby="home-expense-title"
    >
      <header className={styles.header}>
        <div className={styles.heading}>
          <span className={styles.icon} aria-hidden="true"><ReceiptIcon size={22} /></span>
          <div>
            <p className={styles.eyebrow}>{now.getMonth() + 1} 月記帳</p>
            <h2 id="home-expense-title">本月花費</h2>
          </div>
        </div>
        <Link className={styles.link} href="/tools/expense">記一筆 →</Link>
      </header>

      <div className={styles.body}>
        <div className={styles.numbers}>
          <strong className={styles.spent}>{formatMoney(animatedSpent)}</strong>
          <span className={styles.meta}>今天 {formatMoney(todaySpent)}・收入 {formatMoney(month.income)}</span>
        </div>

        {budget && (
          <div className={styles.budget}>
            <div className={styles.meter} aria-hidden="true">
              <span
                className={`${styles.meterFill} ${styles[`meter_${budget.level}`]}`}
                style={{ width: `${Math.min(budget.ratio, 1) * 100}%` }}
              />
            </div>
            <p className={styles.budgetText}>
              {budget.level === 'over'
                ? <>已超出預算 <strong>{formatMoney(-budget.remaining)}</strong></>
                : <>預算用了 <strong>{Math.round(budget.ratio * 100)}%</strong>，剩 {formatMoney(budget.remaining)}{budget.dailyAllowance !== null && `，每天約 ${formatMoney(budget.dailyAllowance)}`}</>}
            </p>
          </div>
        )}
      </div>

      {dueCards.length > 0 && (
        <ul className={styles.dues}>
          {dueCards.map(({ account, status }) => (
            <li key={account.id} className={status.daysUntilDue < 0 ? styles.dueLate : undefined}>
              <CreditCardIcon size={16} />
              <span>
                <strong>{account.name}</strong>
                {' '}{shortDateLabel(status.previous.dueDate)} 截止，{formatMoney(status.previous.amount)}
              </span>
              <span className={styles.dueDays}>
                {status.daysUntilDue < 0 ? `逾期 ${-status.daysUntilDue} 天` : status.daysUntilDue === 0 ? '今天' : `剩 ${status.daysUntilDue} 天`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

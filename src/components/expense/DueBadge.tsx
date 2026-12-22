import type { CreditCardStatus } from '@/utils/expenses';
import styles from './Expense.module.css';

/** 繳款狀態徽章：已繳、逾期、剩幾天，三種顏色一眼分得出輕重 */
export default function DueBadge({ status, autopayShort }: { status: CreditCardStatus; autopayShort: boolean }) {
  if (status.previous.amount <= 0) return <span className={`${styles.badge} ${styles.badgeMuted}`}>無需繳款</span>;
  if (status.autopay) {
    // 自動扣繳不會逾期，重點變成「扣款帳戶夠不夠錢」
    if (status.previousPaid) return <span className={`${styles.badge} ${styles.badgeOk}`}>已自動扣款</span>;
    if (autopayShort) return <span className={`${styles.badge} ${styles.badgeDanger}`}>扣款帳戶餘額不足</span>;
    return <span className={`${styles.badge} ${styles.badgeMuted}`}>{status.daysUntilDue} 天後自動扣款</span>;
  }
  if (status.previousPaid) return <span className={`${styles.badge} ${styles.badgeOk}`}>已繳清</span>;
  if (status.daysUntilDue < 0) return <span className={`${styles.badge} ${styles.badgeDanger}`}>已逾期 {-status.daysUntilDue} 天</span>;
  if (status.daysUntilDue === 0) return <span className={`${styles.badge} ${styles.badgeDanger}`}>今天截止</span>;
  return (
    <span className={`${styles.badge} ${status.daysUntilDue <= 7 ? styles.badgeWarn : styles.badgeMuted}`}>
      剩 {status.daysUntilDue} 天
    </span>
  );
}

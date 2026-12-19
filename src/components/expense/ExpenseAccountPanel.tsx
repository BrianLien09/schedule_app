'use client';

import { useMemo } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  ACCOUNT_TYPE_LABELS,
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  type ExpenseAccount,
  type ExpenseRecord,
} from '@/data/expenses';
import { BankIcon, CreditCardIcon, PencilIcon, PlusIcon, WalletIcon } from '@/components/shared/Icons';
import { EmptyState } from '@/components/shared/Loading';
import {
  creditCardStatus,
  formatMoney,
  monthDayLabel,
  needsPaymentReminder,
  recordsInMonth,
  shortDateLabel,
  summarizeRecords,
  type BalancePoint,
  type CreditCardStatus,
} from '@/utils/expenses';
import { monthKeyOf, parseDateKey } from '@/utils/pickerDateTime';
import { useCountUp } from '@/hooks/useCountUp';
import { riseIn, SPRING_SNAPPY, staggerContainer } from '@/lib/motion';
import ExpenseSparkline from './ExpenseSparkline';
import styles from './Expense.module.css';

// ========== 共用小元件 ==========

function AccountTypeIcon({ account }: { account: ExpenseAccount }) {
  if (account.type === 'credit') return <CreditCardIcon size={20} />;
  if (account.type === 'bank') return <BankIcon size={20} />;
  return <WalletIcon size={20} />;
}

/** 繳款狀態徽章：已繳、逾期、剩幾天，三種顏色一眼分得出輕重 */
function DueBadge({ status, autopayShort }: { status: CreditCardStatus; autopayShort: boolean }) {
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

interface CardStatusEntry {
  account: ExpenseAccount;
  status: CreditCardStatus;
}

/** 自動扣繳的卡，上期還沒扣、扣款帳戶餘額又不夠付，就要提醒先轉帳進去 */
function isAutopayShort(entry: CardStatusEntry, balances: Map<string, number>): boolean {
  const { account, status } = entry;
  if (!status.autopay || status.previousPaid || status.previous.amount <= 0 || !account.autopayAccountId) return false;
  return (balances.get(account.autopayAccountId) ?? 0) < status.previous.amount;
}

/** 把每張信用卡的帳單狀態先算好，提醒條與帳戶卡片共用同一份結果 */
export function useCreditCardStatuses(accounts: ExpenseAccount[], records: ExpenseRecord[]): CardStatusEntry[] {
  return useMemo(() => {
    const today = new Date();
    return accounts.flatMap((account) => {
      const status = creditCardStatus(account, records, today);
      return status ? [{ account, status }] : [];
    });
  }, [accounts, records]);
}

// ========== 繳款提醒條 ==========

interface PaymentRemindersProps {
  entries: CardStatusEntry[];
  accounts: ExpenseAccount[];
  balances: Map<string, number>;
  canEdit: boolean;
  onTogglePaid: (account: ExpenseAccount, statementDate: string) => void;
}

/**
 * 放在記帳頁最上面：截止前 7 天或已逾期的卡片才出現，平常不佔空間
 *
 * 自動扣繳的卡不用提醒繳款，只有在扣款帳戶餘額不夠時才跳出來，提醒先轉錢進去。
 */
export function PaymentReminders({ entries, accounts, balances, canEdit, onTogglePaid }: PaymentRemindersProps) {
  const due = entries.filter(({ status }) => needsPaymentReminder(status));
  const short = entries.filter((entry) => isAutopayShort(entry, balances) && entry.status.daysUntilDue <= 7);
  if (due.length === 0 && short.length === 0) return null;

  const accountName = (id: string | null): string => accounts.find((item) => item.id === id)?.name ?? '扣款帳戶';

  return (
    <div className={`${styles.reminders} page-section-enter`} role="status">
      {short.map(({ account, status }) => (
        <div key={`short-${account.id}`} className={styles.reminder}>
          <span className={styles.reminderIcon}><BankIcon size={18} /></span>
          <span className={styles.reminderText}>
            <strong>{account.name}</strong>
            {' '}{shortDateLabel(status.previous.dueDate)} 會從 {accountName(account.autopayAccountId)} 扣 {formatMoney(status.previous.amount)}，
            目前餘額只有 {formatMoney(balances.get(account.autopayAccountId ?? '') ?? 0)}
          </span>
          <span className={`${styles.badge} ${styles.badgeDanger}`}>餘額不足</span>
        </div>
      ))}
      {due.map(({ account, status }) => (
        <div key={account.id} className={styles.reminder}>
          <span className={styles.reminderIcon}><CreditCardIcon size={18} /></span>
          <span className={styles.reminderText}>
            <strong>{account.name}</strong>
            {' '}{shortDateLabel(status.previous.dueDate)} 截止，已記錄 {formatMoney(status.previous.amount)}
          </span>
          <DueBadge status={status} autopayShort={false} />
          {canEdit && (
            <button type="button" className={styles.smallButton} onClick={() => onTogglePaid(account, status.previous.statementDate)}>
              標記已繳
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ========== 帳戶列表 ==========

interface ExpenseAccountPanelProps {
  accounts: ExpenseAccount[];
  records: ExpenseRecord[];
  statuses: CardStatusEntry[];
  balances: Map<string, number>;
  cashBalance: number;
  /** 帳戶 id → 近 30 天每日餘額；現金用空字串當 key */
  series: Map<string, BalancePoint[]>;
  onEditCash: () => void;
  /** 從某個帳戶發起轉帳，預先選好轉出 */
  onTransfer: (fromAccountId: string) => void;
  canEdit: boolean;
  onAdd: () => void;
  onEdit: (account: ExpenseAccount) => void;
  onTogglePaid: (account: ExpenseAccount, statementDate: string) => void;
}

/** 本期帳單週期已經過了幾成：用結帳日倒數換算，畫成進度條 */
function cycleProgress(status: CreditCardStatus): number {
  const start = parseDateKey(status.current.start);
  const end = parseDateKey(status.current.statementDate);
  if (!start || !end) return 0;
  const total = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  return Math.min(Math.max(1 - status.daysUntilStatement / total, 0), 1);
}

/** 餘額大字＋近 30 天走勢，現金卡和銀行卡共用 */
function BalanceBlock({ balance, points, label }: { balance: number; points: BalancePoint[]; label: string }) {
  const animated = useCountUp(balance);
  return (
    <div className={`${styles.billBlock} ${styles.balanceBlock}`}>
      <span className={styles.billLabel}>目前餘額・近 30 天</span>
      <strong className={`${styles.billAmount} ${balance < 0 ? styles.negativeText : ''}`}>{formatMoney(animated)}</strong>
      <ExpenseSparkline points={points} label={`${label}近 30 天餘額`} />
    </div>
  );
}

export default function ExpenseAccountPanel({
  accounts,
  records,
  statuses,
  balances,
  cashBalance,
  series,
  canEdit,
  onAdd,
  onEdit,
  onEditCash,
  onTransfer,
  onTogglePaid,
}: ExpenseAccountPanelProps) {
  // 銀行與電子支付沒有帳單週期，顯示本月從這個帳戶花出去的錢就夠用
  const thisMonth = useMemo(() => recordsInMonth(records, monthKeyOf(new Date())), [records]);
  const monthSpentOf = (id: string): number => summarizeRecords(thisMonth.filter((record) => record.accountId === id)).expense;

  // 卡片上的小按鈕共用同一組按壓回饋
  const tapProps = { whileTap: { scale: 0.95 }, transition: SPRING_SNAPPY };

  return (
    <section className={`${styles.panel} page-section-enter page-section-enter-delay-1`} aria-label="帳戶與卡片">
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>帳戶與卡片</h2>
        {canEdit && (
          <m.button type="button" className={styles.smallButton} onClick={onAdd} {...tapProps}>
            <PlusIcon size={16} />新增帳戶
          </m.button>
        )}
      </div>

      <m.div className={styles.accountGrid} variants={staggerContainer} initial="hidden" animate="show">
        {/* 現金不是帳戶文件，但提款、找零都會動到，固定放第一張 */}
        <m.article layout variants={riseIn} className={styles.accountCard}>
          <header className={styles.accountHeader}>
            <span className={`${styles.accountIcon} ${styles.cashIcon}`}><WalletIcon size={20} /></span>
            <span className={styles.accountTitle}>
              <strong>{CASH_ACCOUNT_LABEL}</strong>
              <span>錢包裡的錢・ATM 提款記成轉帳到這裡</span>
            </span>
            {canEdit && (
              <m.button type="button" className={styles.iconButton} aria-label="調整現金餘額" onClick={onEditCash} {...tapProps}>
                <PencilIcon size={16} />
              </m.button>
            )}
          </header>
          <div className={styles.billGrid}>
            <BalanceBlock balance={cashBalance} points={series.get(CASH_ACCOUNT_ID) ?? []} label={CASH_ACCOUNT_LABEL} />
            <div className={styles.billBlock}>
              <span className={styles.billLabel}>本月用現金支出</span>
              <strong className={styles.billAmount}>{formatMoney(monthSpentOf(CASH_ACCOUNT_ID))}</strong>
              {canEdit && (
                <m.button type="button" className={styles.smallButton} onClick={() => onTransfer(CASH_ACCOUNT_ID)} {...tapProps}>
                  轉帳
                </m.button>
              )}
            </div>
          </div>
        </m.article>

        {/* 不關掉 initial：第一次進資產頁時帳戶卡片也要淡入；之後新增、刪除則靠 layout 讓其他卡片補位 */}
        <AnimatePresence>
          {accounts.map((account) => {
            const entry = statuses.find((item) => item.account.id === account.id);
            const status = entry?.status;
            const autopayName = accounts.find((item) => item.id === account.autopayAccountId)?.name;
            return (
              <m.article
                key={account.id}
                layout
                variants={riseIn}
                initial="hidden"
                animate="show"
                exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
                className={styles.accountCard}
              >
                <header className={styles.accountHeader}>
                  <span className={styles.accountIcon}><AccountTypeIcon account={account} /></span>
                  <span className={styles.accountTitle}>
                    <strong>{account.name}</strong>
                    <span>
                      {ACCOUNT_TYPE_LABELS[account.type]}
                      {status && `・每月 ${account.statementDay} 日結帳、${account.dueDay} 日繳款`}
                    </span>
                    {autopayName && <span>自動扣繳：{autopayName}</span>}
                  </span>
                  {canEdit && (
                    <m.button
                      type="button"
                      className={styles.iconButton}
                      aria-label={`編輯 ${account.name}`}
                      onClick={() => onEdit(account)}
                      {...tapProps}
                    >
                      <PencilIcon size={16} />
                    </m.button>
                  )}
                </header>

                {status ? (
                  <>
                    <div className={styles.billGrid}>
                      <div className={styles.billBlock}>
                        <span className={styles.billLabel}>上期帳單・{monthDayLabel(status.previous.statementDate)} 結帳</span>
                        <strong className={styles.billAmount}>{formatMoney(Math.max(status.previous.amount, 0))}</strong>
                        <span className={styles.billMeta}>
                          {shortDateLabel(status.previous.dueDate)} {status.autopay ? '扣款' : '前繳款'}
                          <DueBadge status={status} autopayShort={entry ? isAutopayShort(entry, balances) : false} />
                        </span>
                        {/* 自動扣繳的卡到期會自己算已繳，不需要手動按 */}
                        {canEdit && !status.autopay && status.previous.amount > 0 && (
                          <m.button
                            type="button"
                            className={`${styles.smallButton} ${status.previousPaid ? styles.smallButtonMuted : ''}`}
                            onClick={() => onTogglePaid(account, status.previous.statementDate)}
                            {...tapProps}
                          >
                            {status.previousPaid ? '取消已繳' : '標記已繳'}
                          </m.button>
                        )}
                      </div>
                      <div className={styles.billBlock}>
                        <span className={styles.billLabel}>本期累積・{status.daysUntilStatement} 天後結帳</span>
                        <strong className={styles.billAmount}>{formatMoney(Math.max(status.current.amount, 0))}</strong>
                        <span className={styles.billMeta}>
                          {monthDayLabel(status.current.start)}～{monthDayLabel(status.current.statementDate)}
                        </span>
                      </div>
                    </div>
                    {/* 帳單週期進度：今天走到這期的哪裡，離結帳還多遠 */}
                    <div className={styles.cycle} aria-label={`本期已過 ${Math.round(cycleProgress(status) * 100)}%`}>
                      <span className={styles.cycleTrack}>
                        <m.span
                          className={styles.cycleFill}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: cycleProgress(status) }}
                          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                        />
                      </span>
                      <span className={styles.cycleLabels}>
                        <span>{monthDayLabel(status.current.start)} 開始・已過 {Math.round(cycleProgress(status) * 100)}%</span>
                        <span>{monthDayLabel(status.current.statementDate)} 結帳</span>
                      </span>
                    </div>
                  </>
                ) : (
                  <div className={styles.billGrid}>
                    <BalanceBlock
                      balance={balances.get(account.id) ?? 0}
                      points={series.get(account.id) ?? []}
                      label={account.name}
                    />
                    <div className={styles.billBlock}>
                      <span className={styles.billLabel}>本月從這裡支出</span>
                      <strong className={styles.billAmount}>{formatMoney(monthSpentOf(account.id))}</strong>
                      {canEdit && (
                        <m.button type="button" className={styles.smallButton} onClick={() => onTransfer(account.id)} {...tapProps}>
                          轉帳
                        </m.button>
                      )}
                    </div>
                  </div>
                )}

                {account.note && <p className={styles.accountNote}>{account.note}</p>}
              </m.article>
            );
          })}
        </AnimatePresence>
      </m.div>

      {accounts.length === 0 && (
        <EmptyState
          compact
          icon={<CreditCardIcon size={36} />}
          title="還沒有銀行帳戶或信用卡"
          message="新增銀行帳戶填上目前餘額，再新增信用卡設定結帳日與自動扣繳帳戶，餘額和卡費就會自動算好"
          actionText={canEdit ? '新增第一個帳戶' : undefined}
          onAction={canEdit ? onAdd : undefined}
        />
      )}

      <p className={styles.panelHint}>
        餘額＝你填的餘額＋之後記在該帳戶的收支與轉帳－自動扣繳的卡費，沒記到的消費不會算進去。繳卡費時不用再記一筆支出，不然會重複計算。
      </p>
    </section>
  );
}

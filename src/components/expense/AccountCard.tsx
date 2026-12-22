'use client';

import type { ReactNode } from 'react';
import { m } from 'motion/react';
import type { ExpenseAccount } from '@/data/expenses';
import { CreditCardIcon, PencilIcon } from '@/components/shared/Icons';
import { useCountUp } from '@/hooks/useCountUp';
import {
  formatMoney,
  monthDayLabel,
  shortDateLabel,
  type BalancePoint,
  type CreditCardStatus,
} from '@/utils/expenses';
import { parseDateKey } from '@/utils/pickerDateTime';
import { riseIn, SPRING_SNAPPY } from '@/lib/motion';
import DueBadge from './DueBadge';
import ExpenseSparkline from './ExpenseSparkline';
import styles from './AccountCard.module.css';

// 卡片上的小按鈕共用同一組按壓回饋
const TAP = { whileTap: { scale: 0.95 }, transition: SPRING_SNAPPY };

// ========== 共用外框 ==========

interface CardFrameProps {
  name: string;
  typeLabel: string;
  icon: ReactNode;
  /** 卡面主色；信用卡不給，用炭灰色 */
  color?: string;
  canEdit: boolean;
  onEdit: () => void;
  /** 有底色的卡面內容 */
  children: ReactNode;
  /** 卡面下方的次要資訊與按鈕 */
  footer: ReactNode;
}

/** 一張實體卡片：上半是有織紋底色的卡面，下半是米色的資訊列 */
function CardFrame({ name, typeLabel, icon, color, canEdit, onEdit, children, footer }: CardFrameProps) {
  return (
    <m.article
      layout
      variants={riseIn}
      initial="hidden"
      animate="show"
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.18 } }}
      whileHover={{ y: -3 }}
      className={styles.card}
    >
      <div
        className={`${styles.face} ${color ? '' : styles.faceCredit}`}
        // 分布條的原色太亮，白字會看不清楚，混進深炭灰壓暗再當底色
        style={color ? { backgroundColor: `color-mix(in srgb, ${color} 55%, #35322e)` } : undefined}
      >
        <header className={styles.header}>
          <span className={styles.icon}>{icon}</span>
          <span className={styles.title}>
            <strong>{name}</strong>
            <span>{typeLabel}</span>
          </span>
          {canEdit && (
            <m.button type="button" className={styles.edit} aria-label={`編輯 ${name}`} onClick={onEdit} {...TAP}>
              <PencilIcon size={16} />
            </m.button>
          )}
        </header>
        {children}
      </div>
      <div className={styles.footer}>{footer}</div>
    </m.article>
  );
}

// ========== 現金、銀行、電子支付 ==========

interface BalanceCardProps {
  name: string;
  typeLabel: string;
  icon: ReactNode;
  color?: string;
  balance: number;
  /** 近 30 天每日餘額 */
  points: BalancePoint[];
  monthSpent: number;
  note?: string;
  canEdit: boolean;
  onEdit: () => void;
  onTransfer: () => void;
  onReceive: () => void;
}

export function BalanceCard({
  name,
  typeLabel,
  icon,
  color = '#78716c',
  balance,
  points,
  monthSpent,
  note,
  canEdit,
  onEdit,
  onTransfer,
  onReceive,
}: BalanceCardProps) {
  const animated = useCountUp(balance);
  const change = balance - (points[0]?.balance ?? balance);

  return (
    <CardFrame
      name={name}
      typeLabel={typeLabel}
      icon={icon}
      color={color}
      canEdit={canEdit}
      onEdit={onEdit}
      footer={(
        <>
          <span className={styles.stat}>
            <span>本月支出</span>
            <strong>{formatMoney(monthSpent)}</strong>
          </span>
          {canEdit && (
            <span className={styles.actions}>
              <m.button type="button" className={styles.action} onClick={onReceive} {...TAP}>收款</m.button>
              <m.button type="button" className={styles.action} onClick={onTransfer} {...TAP}>轉帳</m.button>
            </span>
          )}
          {note && <p className={styles.note}>{note}</p>}
        </>
      )}
    >
      <div className={styles.figure}>
        <span className={styles.label}>目前餘額</span>
        <strong className={styles.amount}>{formatMoney(animated)}</strong>
        <span className={styles.meta}>
          {change === 0 ? '近 30 天沒有變動' : `近 30 天 ${change > 0 ? '+' : ''}${formatMoney(change)}`}
        </span>
      </div>
      <ExpenseSparkline points={points} label={`${name}近 30 天餘額`} />
    </CardFrame>
  );
}

// ========== 信用卡 ==========

/** 本期帳單週期已經過了幾成：用結帳日倒數換算，畫成進度條 */
function cycleProgress(status: CreditCardStatus): number {
  const start = parseDateKey(status.current.start);
  const end = parseDateKey(status.current.statementDate);
  if (!start || !end) return 0;
  const total = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  return Math.min(Math.max(1 - status.daysUntilStatement / total, 0), 1);
}

interface CreditCardProps {
  entry: { account: ExpenseAccount; status: CreditCardStatus };
  autopayName: string | undefined;
  autopayShort: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onTogglePaid: () => void;
}

export function CreditCard({ entry, autopayName, autopayShort, canEdit, onEdit, onTogglePaid }: CreditCardProps) {
  const { account, status } = entry;
  const progress = cycleProgress(status);
  const previousAmount = useCountUp(Math.max(status.previous.amount, 0));

  return (
    <CardFrame
      name={account.name}
      typeLabel={autopayName ? `信用卡・${autopayName} 自動扣繳` : '信用卡・自己繳款'}
      icon={<CreditCardIcon size={20} />}
      canEdit={canEdit}
      onEdit={onEdit}
      footer={(
        <>
          <span className={styles.stat}>
            <span>本期累積・{status.daysUntilStatement} 天後結帳</span>
            <strong>{formatMoney(Math.max(status.current.amount, 0))}</strong>
          </span>
          {/* 自動扣繳的卡到期會自己算已繳，不需要手動按 */}
          {canEdit && !status.autopay && status.previous.amount > 0 && (
            <span className={styles.actions}>
              <m.button type="button" className={styles.action} onClick={onTogglePaid} {...TAP}>
                {status.previousPaid ? '取消已繳' : '標記已繳'}
              </m.button>
            </span>
          )}
          {account.note && <p className={styles.note}>{account.note}</p>}
        </>
      )}
    >
      <div className={styles.figure}>
        <span className={styles.label}>上期帳單・{monthDayLabel(status.previous.statementDate)} 結帳</span>
        <strong className={styles.amount}>{formatMoney(previousAmount)}</strong>
        <span className={styles.meta}>
          {shortDateLabel(status.previous.dueDate)}{status.autopay ? '扣款' : '前繳款'}
          <span className={styles.badge}><DueBadge status={status} autopayShort={autopayShort} /></span>
        </span>
      </div>
      {/* 帳單週期進度：今天走到這期的哪裡，離結帳還多遠 */}
      <div className={styles.cycle} role="img" aria-label={`本期帳單已過 ${Math.round(progress * 100)}%`}>
        <span className={styles.cycleTrack}>
          <m.span
            className={styles.cycleFill}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: progress }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          />
        </span>
        <span className={styles.cycleLabels}>
          <span>{monthDayLabel(status.current.start)} 本期開始</span>
          <span>{monthDayLabel(status.current.statementDate)} 結帳</span>
        </span>
      </div>
    </CardFrame>
  );
}

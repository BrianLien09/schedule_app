'use client';

import { useMemo } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { AccountTransfer, ExpenseAccount } from '@/data/expenses';
import { EmptyState } from '@/components/shared/Loading';
import { PlusIcon } from '@/components/shared/Icons';
import {
  endpointLabel,
  externalName,
  formatMoney,
  shortDateLabel,
  transferDirection,
  transfersInMonth,
  transferTotals,
  type TransferDirection,
} from '@/utils/expenses';
import { monthKeyOf } from '@/utils/pickerDateTime';
import { listItem, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import TransferEndpointIcon from './TransferEndpointIcon';
import styles from './ExpenseTransfer.module.css';

/** 列表最多顯示幾筆，更早的轉帳很少需要回頭看 */
const RECENT_LIMIT = 10;

interface ExpenseTransferPanelProps {
  transfers: AccountTransfer[];
  accounts: ExpenseAccount[];
  canEdit: boolean;
  /** 剛新增或修改的那一筆，列表上會閃一下 */
  highlightId: string | null;
  onAdd: () => void;
  onEdit: (transfer: AccountTransfer) => void;
}

interface FlowItem {
  key: string;
  from: string;
  to: string;
  amount: number;
  count: number;
  direction: TransferDirection;
}

const TOTAL_LABELS: { direction: TransferDirection; label: string }[] = [
  { direction: 'in', label: '收到' },
  { direction: 'out', label: '轉出' },
  { direction: 'own', label: '互轉' },
];

/** 金額前面的正負號：錢變多加號、變少減號，自己互轉不加 */
const SIGN: Record<TransferDirection, string> = { in: '+', out: '-', own: '' };

/** 本月同方向的轉帳合併成一條流向，例如「台新 → 現金」這個月共提款 3 次 */
function monthlyFlows(transfers: AccountTransfer[]): FlowItem[] {
  const flows = new Map<string, FlowItem>();
  for (const transfer of transfers) {
    const key = `${transfer.fromAccountId}>${transfer.toAccountId}`;
    const flow = flows.get(key) ?? {
      key,
      from: transfer.fromAccountId,
      to: transfer.toAccountId,
      amount: 0,
      count: 0,
      direction: transferDirection(transfer),
    };
    flow.amount += transfer.amount;
    flow.count += 1;
    flows.set(key, flow);
  }
  return [...flows.values()].sort((a, b) => b.amount - a.amount);
}

/** 箭頭符號：在流向條尾端循環滑動，暗示錢的流動方向 */
function FlowArrow() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

export default function ExpenseTransferPanel({
  transfers,
  accounts,
  canEdit,
  highlightId,
  onAdd,
  onEdit,
}: ExpenseTransferPanelProps) {
  // ========== 資料整理 ==========
  const monthKey = monthKeyOf(new Date());
  const thisMonth = useMemo(() => transfersInMonth(transfers, monthKey), [transfers, monthKey]);
  const flows = useMemo(() => monthlyFlows(thisMonth), [thisMonth]);
  const flowMax = Math.max(...flows.map((flow) => flow.amount), 1);
  const totals = useMemo(() => transferTotals(thisMonth), [thisMonth]);
  const toneClass = { in: styles.toneIn, out: styles.toneOut, own: styles.toneOwn };
  const recent = useMemo(
    () => [...transfers]
      .sort((a, b) => (a.date === b.date ? b.timestamp - a.timestamp : b.date.localeCompare(a.date)))
      .slice(0, RECENT_LIMIT),
    [transfers],
  );

  // ========== 畫面 ==========
  return (
    <section className={`${styles.panel} page-section-enter page-section-enter-delay-2`} aria-label="轉帳紀錄">
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>轉帳</h2>
          <p className={styles.subtitle}>
            公司匯款、爸媽給的錢、提款、儲值都記在這裡，只影響餘額，不算進收入與支出
          </p>
        </div>
        {canEdit && (
          <m.button
            type="button"
            className={styles.addButton}
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={onAdd}
          >
            <PlusIcon size={16} />轉帳
          </m.button>
        )}
      </div>

      {transfers.length === 0 ? (
        <EmptyState
          compact
          icon={<FlowArrow />}
          title="還沒有轉帳紀錄"
          message="公司匯薪水、爸媽轉生活費、從銀行提款，記成轉帳，帳戶餘額就會跟著變"
          actionText={canEdit ? '記第一筆轉帳' : undefined}
          onAction={canEdit ? onAdd : undefined}
        />
      ) : (
        <div className={styles.body}>
          <div className={styles.overview}>
            {/* ========== 本月三種方向的合計 ========== */}
            <dl className={styles.totals} aria-label="本月轉帳合計">
              {TOTAL_LABELS.map(({ direction, label }) => (
                <div key={direction} className={`${styles.total} ${toneClass[direction]}`}>
                  <dt>本月{label}</dt>
                  <dd>{totals[direction].amount > 0 && SIGN[direction]}{formatMoney(totals[direction].amount)}</dd>
                  <dd className={styles.totalCount}>{totals[direction].count} 筆</dd>
                </div>
              ))}
            </dl>

            {/* ========== 本月資金流向：每一條是一個方向，長度代表金額 ========== */}
            {flows.length > 0 && (
              <div className={styles.flows}>
                <h3 className={styles.flowsTitle}>本月資金流向</h3>
                {flows.map((flow, index) => (
                  <div key={flow.key} className={`${styles.flowRow} ${toneClass[flow.direction]}`}>
                    <span className={styles.flowEnds}>
                      <span>{endpointLabel(flow.from, accounts)}</span>
                      <FlowArrow />
                      <span>{endpointLabel(flow.to, accounts)}</span>
                    </span>
                    <span className={styles.flowAmount}>
                      {formatMoney(flow.amount)}
                      {flow.count > 1 && <small>{flow.count} 筆</small>}
                    </span>
                    <span className={styles.flowTrack}>
                      <m.span
                        className={styles.flowBar}
                        style={{ width: `${(flow.amount / flowMax) * 100}%` }}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ ...SPRING_SOFT, delay: index * 0.06 }}
                      >
                        <span className={styles.flowPulse} aria-hidden="true" />
                      </m.span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ========== 最近紀錄 ========== */}
          <ul className={styles.list} aria-label="最近轉帳">
            <AnimatePresence initial={false}>
              {recent.map((transfer) => {
                const direction = transferDirection(transfer);
                // 圖示放「對方」那一邊：收款看是誰給的，其他看轉去哪
                const iconId = externalName(transfer.fromAccountId) !== null ? transfer.fromAccountId : transfer.toAccountId;
                return (
                  <m.li
                    key={transfer.id}
                    layout
                    variants={listItem}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    transition={SPRING_SOFT}
                    className={transfer.id === highlightId ? styles.rowNew : undefined}
                  >
                    <m.button
                      type="button"
                      className={`${styles.row} ${toneClass[direction]}`}
                      disabled={!canEdit}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => onEdit(transfer)}
                    >
                      <span className={styles.rowIcon}><TransferEndpointIcon id={iconId} accounts={accounts} /></span>
                      <span className={styles.rowMain}>
                        <span className={styles.rowRoute}>
                          <span>{endpointLabel(transfer.fromAccountId, accounts)}</span>
                          <FlowArrow />
                          <span>{endpointLabel(transfer.toAccountId, accounts)}</span>
                        </span>
                        <span className={styles.rowNote}>
                          {shortDateLabel(transfer.date)}{transfer.note && ` ${transfer.note}`}
                        </span>
                      </span>
                      <span className={styles.rowAmount}>{SIGN[direction]}{formatMoney(transfer.amount)}</span>
                    </m.button>
                  </m.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </div>
      )}
    </section>
  );
}

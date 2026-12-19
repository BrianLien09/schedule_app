'use client';

import { useMemo } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { AccountTransfer, ExpenseAccount } from '@/data/expenses';
import { EmptyState } from '@/components/shared/Loading';
import { PlusIcon } from '@/components/shared/Icons';
import { endpointLabel, formatMoney, shortDateLabel, transfersInMonth } from '@/utils/expenses';
import { monthKeyOf } from '@/utils/pickerDateTime';
import { listItem, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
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
}

/** 本月同方向的轉帳合併成一條流向，例如「台新 → 現金」這個月共提款 3 次 */
function monthlyFlows(transfers: AccountTransfer[]): FlowItem[] {
  const flows = new Map<string, FlowItem>();
  for (const transfer of transfers) {
    const key = `${transfer.fromAccountId}>${transfer.toAccountId}`;
    const flow = flows.get(key) ?? { key, from: transfer.fromAccountId, to: transfer.toAccountId, amount: 0, count: 0 };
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
  const monthTotal = thisMonth.reduce((sum, transfer) => sum + transfer.amount, 0);
  const recent = useMemo(
    () => [...transfers]
      .sort((a, b) => (a.date === b.date ? b.timestamp - a.timestamp : b.date.localeCompare(a.date)))
      .slice(0, RECENT_LIMIT),
    [transfers],
  );

  // ========== 畫面 ==========
  return (
    <section className={`${styles.panel} page-section-enter page-section-enter-delay-2`} aria-label="帳戶轉帳">
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>帳戶轉帳</h2>
          <p className={styles.subtitle}>
            {thisMonth.length > 0
              ? `本月 ${thisMonth.length} 筆，共移動 ${formatMoney(monthTotal)}`
              : '提款、儲值、買賣股票交割都記在這裡，不會算進支出'}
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
          message="從銀行提款、儲值 LINE Pay、把錢轉去買股票，記成轉帳兩邊的餘額會一起變"
          actionText={canEdit ? '記第一筆轉帳' : undefined}
          onAction={canEdit ? onAdd : undefined}
        />
      ) : (
        <>
          {/* 本月資金流向：每一條是一個方向，長度代表金額 */}
          {flows.length > 0 && (
            <div className={styles.flows}>
              <h3 className={styles.flowsTitle}>本月資金流向</h3>
              {flows.map((flow, index) => (
                <div key={flow.key} className={styles.flowRow}>
                  <span className={styles.flowEnds}>
                    <span>{endpointLabel(flow.from, accounts)}</span>
                    <FlowArrow />
                    <span>{endpointLabel(flow.to, accounts)}</span>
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
                  <span className={styles.flowAmount}>
                    {formatMoney(flow.amount)}
                    {flow.count > 1 && <small>{flow.count} 筆</small>}
                  </span>
                </div>
              ))}
            </div>
          )}

          <ul className={styles.list}>
            <AnimatePresence initial={false}>
              {recent.map((transfer) => (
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
                    className={styles.row}
                    disabled={!canEdit}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onEdit(transfer)}
                  >
                    <span className={styles.rowDate}>{shortDateLabel(transfer.date)}</span>
                    <span className={styles.rowMain}>
                      <span className={styles.rowRoute}>
                        <span className={styles.endpoint}>{endpointLabel(transfer.fromAccountId, accounts)}</span>
                        <FlowArrow />
                        <span className={styles.endpoint}>{endpointLabel(transfer.toAccountId, accounts)}</span>
                      </span>
                      {transfer.note && <span className={styles.rowNote}>{transfer.note}</span>}
                    </span>
                    <span className={styles.rowAmount}>{formatMoney(transfer.amount)}</span>
                  </m.button>
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}
    </section>
  );
}

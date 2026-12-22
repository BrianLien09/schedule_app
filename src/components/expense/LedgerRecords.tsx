'use client';

import { useMemo, type CSSProperties } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  CASH_ACCOUNT_LABEL,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseCategory,
  type ExpenseRecord,
} from '@/data/expenses';
import { EmptyState } from '@/components/shared/Loading';
import { CloseIcon, ReceiptIcon } from '@/components/shared/Icons';
import { formatMoney, groupRecordsByDate, shortDateLabel, summarizeRecords } from '@/utils/expenses';
import { filterRecords, type LedgerFilter } from '@/utils/ledger';
import { listItem, SPRING_SOFT } from '@/lib/motion';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import formStyles from '@/components/shared/EditorForm.module.css';
import panelStyles from './Expense.module.css';
import styles from './Ledger.module.css';

type ColorStyle = CSSProperties & Record<'--cat-color', string>;

/** 搜尋會翻全部月份，結果太多時只列最新的，畫面才不會卡 */
const SEARCH_LIMIT = 100;

interface LedgerRecordsProps {
  records: ExpenseRecord[];
  monthRecords: ExpenseRecord[];
  accounts: ExpenseAccount[];
  categories: ExpenseCategory[];
  monthKey: string;
  filter: LedgerFilter;
  /** 剛記下的那一筆，列表上會閃一下 */
  highlightId: string | null;
  canEdit: boolean;
  onFilterChange: (filter: LedgerFilter) => void;
  onSelectRecord: (record: ExpenseRecord) => void;
  /** 選了某天但沒有紀錄時，直接補記那天 */
  onAddForDate: () => void;
}

/**
 * 明細列表
 *
 * 平常顯示月曆那個月的紀錄，跟著月曆的日期、分類一起篩選；
 * 打關鍵字時改成搜尋全部月份，因為「上次買那個東西是什麼時候」通常不記得是哪個月。
 */
export default function LedgerRecords({
  records,
  monthRecords,
  accounts,
  categories,
  monthKey,
  filter,
  highlightId,
  canEdit,
  onFilterChange,
  onSelectRecord,
  onAddForDate,
}: LedgerRecordsProps) {
  // ========== 篩選 ==========
  const accountNames = useMemo(() => new Map(accounts.map((account) => [account.id, account.name])), [accounts]);
  const searching = filter.keyword.trim() !== '';
  const matched = useMemo(() => {
    const accountName = (id: string): string => (id ? accountNames.get(id) ?? '已刪除的帳戶' : CASH_ACCOUNT_LABEL);
    return filterRecords(
      searching ? records : monthRecords,
      filter,
      (record) => `${record.note} ${findExpenseCategory(record.categoryId, categories).name} ${accountName(record.accountId)}`,
    );
  }, [records, monthRecords, searching, filter, categories, accountNames]);

  const groups = useMemo(() => {
    if (!searching) return groupRecordsByDate(matched);
    const latest = [...matched].sort((a, b) => b.date.localeCompare(a.date)).slice(0, SEARCH_LIMIT);
    return groupRecordsByDate(latest);
  }, [matched, searching]);
  const summary = useMemo(() => summarizeRecords(matched), [matched]);

  const category = filter.categoryId ? findExpenseCategory(filter.categoryId, categories) : null;
  const filtered = searching || filter.date !== null || category !== null;

  // ========== 畫面 ==========
  return (
    <section className={`${panelStyles.panel} page-section-enter page-section-enter-delay-2`} aria-label="每筆明細">
      <div className={styles.listHeader}>
        <h2 className={panelStyles.panelTitle}>{searching ? '搜尋全部月份' : '每筆明細'}</h2>
        <input
          type="search"
          className={`${formStyles.control} ${styles.search}`}
          aria-label="搜尋備註、分類、帳戶或金額"
          placeholder="搜尋備註、分類、金額"
          value={filter.keyword}
          // 搜尋範圍是全部月份，留著某一天的條件會找不到東西，所以一起清掉
          onChange={(event) => onFilterChange({ ...filter, keyword: event.target.value, date: null })}
        />
      </div>

      {/* 目前套用的條件：每個都能單獨取消，並顯示篩選後的合計 */}
      <AnimatePresence initial={false}>
        {filtered && (
          <m.div
            key="filters"
            className={styles.activeFilters}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >
            {filter.date && (
              <button type="button" className={styles.filterTag} onClick={() => onFilterChange({ ...filter, date: null })}>
                {shortDateLabel(filter.date)}<CloseIcon size={14} />
                <span className={styles.srOnly}>取消日期篩選</span>
              </button>
            )}
            {category && (
              <button type="button" className={styles.filterTag} onClick={() => onFilterChange({ ...filter, categoryId: null })}>
                {category.name}<CloseIcon size={14} />
                <span className={styles.srOnly}>取消分類篩選</span>
              </button>
            )}
            <span className={styles.filterTotal} role="status">
              {summary.count} 筆
              {summary.expense > 0 && <>・支出 <strong>{formatMoney(summary.expense)}</strong></>}
              {summary.income > 0 && <>・收入 <strong className={panelStyles.incomeText}>{formatMoney(summary.income)}</strong></>}
            </span>
          </m.div>
        )}
      </AnimatePresence>

      {/* 換月份或切換搜尋時整塊交接；同一個月內篩選則逐筆淡出、補位 */}
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={searching ? 'search' : monthKey}
          className={panelStyles.dayGroups}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
          transition={{ duration: 0.22 }}
        >
          {groups.length === 0 ? (
            filter.date && canEdit ? (
              <EmptyState
                compact
                icon={<ReceiptIcon size={36} />}
                title={`${shortDateLabel(filter.date)} 沒有紀錄`}
                message="如果是忘了記，現在就能補上"
                actionText="補記這一天"
                onAction={onAddForDate}
              />
            ) : (
              <EmptyState
                compact
                icon={<ReceiptIcon size={36} />}
                title={filtered ? '找不到符合的紀錄' : '這個月還沒有紀錄'}
                message={filtered ? '換個關鍵字，或取消上面的篩選條件' : '輸入金額、點一個分類就記好了'}
              />
            )
          ) : (
            <AnimatePresence initial={false}>
              {groups.map((group) => (
                <m.div
                  key={group.date}
                  layout="position"
                  className={panelStyles.dayGroup}
                  variants={listItem}
                  initial="hidden"
                  animate="show"
                  exit="exit"
                  transition={SPRING_SOFT}
                >
                  <div className={panelStyles.dayHeader}>
                    <span>{searching && `${group.date.slice(0, 4)} 年 `}{shortDateLabel(group.date)}</span>
                    <span className={panelStyles.dayTotal}>
                      {group.expense > 0 && <>支出 {formatMoney(group.expense)}</>}
                      {group.expense > 0 && group.income > 0 && '・'}
                      {group.income > 0 && <span className={panelStyles.incomeText}>收入 {formatMoney(group.income)}</span>}
                    </span>
                  </div>
                  <ul className={panelStyles.recordList}>
                    {group.records.map((record) => {
                      const recordCategory = findExpenseCategory(record.categoryId, categories);
                      const style: ColorStyle = { '--cat-color': recordCategory.color };
                      const accountName = record.accountId
                        ? accountNames.get(record.accountId) ?? '已刪除的帳戶'
                        : CASH_ACCOUNT_LABEL;
                      return (
                        <li key={record.id} className={record.id === highlightId ? panelStyles.recordNew : undefined}>
                          <button type="button" className={panelStyles.recordRow} style={style} onClick={() => onSelectRecord(record)}>
                            <span className={panelStyles.recordIcon}>
                              <ExpenseCategoryIcon icon={recordCategory.icon} size={18} />
                            </span>
                            <span className={panelStyles.recordText}>
                              <span className={panelStyles.recordTitle}>{record.note || recordCategory.name}</span>
                              <span className={panelStyles.recordMeta}>
                                {record.note ? `${recordCategory.name}・` : ''}{accountName}
                              </span>
                            </span>
                            <span className={`${panelStyles.recordAmount} ${record.kind === 'income' ? panelStyles.incomeText : ''}`}>
                              {record.kind === 'income' ? '+' : '-'}{formatMoney(record.amount)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </m.div>
              ))}
            </AnimatePresence>
          )}
          {searching && matched.length > SEARCH_LIMIT && (
            <p className={panelStyles.panelHint}>只列出最新的 {SEARCH_LIMIT} 筆，多打幾個字可以縮小範圍。</p>
          )}
        </m.div>
      </AnimatePresence>
    </section>
  );
}

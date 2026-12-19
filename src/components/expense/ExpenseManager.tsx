'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'motion/react';
import { useExpenseData } from '@/hooks/useExpenseData';
import { useAccountBalances } from '@/hooks/useAccountBalances';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';
import {
  allCategories,
  type ExpenseAccount,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseRecordInput,
} from '@/data/expenses';
import { LoadingSpinner } from '@/components/shared/Loading';
import DataReadError from '@/components/shared/DataReadError';
import { EditorSegmented } from '@/components/shared/EditorForm';
import { PlusIcon } from '@/components/shared/Icons';
import { formatMoney } from '@/utils/expenses';
import { exportExpenseExcel } from '@/utils/expenseExport';
import { monthKeyOf } from '@/utils/pickerDateTime';
import { tabContent } from '@/lib/motion';
import ExpenseRecordForm from './ExpenseRecordForm';
import ExpenseQuickSheet from './ExpenseQuickSheet';
import ExpenseRecordEditor from './ExpenseRecordEditor';
import ExpenseMonthView from './ExpenseMonthView';
import ExpenseCategoryManager from './ExpenseCategoryManager';
import ExpenseDefaultAmountPanel from './ExpenseDefaultAmountPanel';
import ExpenseAnalysis from './ExpenseAnalysis';
import { PaymentReminders, useCreditCardStatuses } from './ExpenseAccountPanel';
import styles from './Expense.module.css';

type ExpenseTab = 'records' | 'analysis' | 'defaults';

const TAB_OPTIONS: { value: ExpenseTab; label: string }[] = [
  { value: 'records', label: '記帳' },
  { value: 'analysis', label: '分析' },
  { value: 'defaults', label: '預設金額' },
];

export default function ExpenseManager() {
  // ========== 資料與共用服務 ==========
  const {
    records,
    accounts,
    transfers,
    settings,
    loading,
    loadError,
    canEdit,
    addRecord,
    updateRecord,
    deleteRecord,
    togglePaidStatement,
    saveSettings,
  } = useExpenseData();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const statuses = useCreditCardStatuses(accounts, records);
  const categories = useMemo(() => allCategories(settings), [settings]);
  // 扣款提醒要知道扣款帳戶夠不夠錢，所以記帳頁也要算餘額
  const { balances } = useAccountBalances(accounts, records, transfers, settings.cashOpeningBalance);

  // ========== 畫面狀態 ==========
  const [tab, setTab] = useState<ExpenseTab>('records');
  const [monthKey, setMonthKey] = useState(() => monthKeyOf(new Date()));
  const [editingRecord, setEditingRecord] = useState<ExpenseRecord | null>(null);
  const [managingCategories, setManagingCategories] = useState(false);
  // 剛記下的那筆 id 與列印次數：列表高亮、收據重新列印都靠這兩個
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [printCount, setPrintCount] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // ========== 事件處理 ==========
  const handleDeleteRecord = async (record: ExpenseRecord): Promise<boolean> => {
    const confirmed = await confirm({
      title: '刪除紀錄',
      message: `確定要刪除這筆 ${formatMoney(record.amount)} 的紀錄嗎？`,
      confirmText: '刪除',
      danger: true,
    });
    if (!confirmed) return false;
    try {
      await deleteRecord(record.id);
      toast.success('已刪除');
      return true;
    } catch {
      toast.error('刪除失敗，請稍後再試');
      return false;
    }
  };

  const handleDeleteCategory = (category: ExpenseCategory): Promise<boolean> => confirm({
    title: '刪除分類',
    message: `確定要刪除「${category.name}」嗎？已經記在這個分類的紀錄會改顯示為「其他」。`,
    confirmText: '刪除',
    danger: true,
  });

  const handleSaveBudget = async (amount: number): Promise<void> => {
    await saveSettings({ monthlyBudget: amount });
    toast.success(amount > 0 ? `每月預算設為 ${formatMoney(amount)}` : '已取消每月預算');
  };

  const handleSaveDefaults = async (defaultAmounts: Record<string, number>): Promise<void> => {
    try {
      await saveSettings({ defaultAmounts });
      toast.success('預設金額已儲存');
    } catch {
      toast.error('儲存失敗，請稍後再試');
    }
  };

  const handleExport = (monthRecords: ExpenseRecord[]): void => {
    setExporting(true);
    exportExpenseExcel(monthRecords, categories, accounts, monthKey)
      .then(() => toast.success('Excel 已下載'))
      .catch(() => toast.error('匯出失敗，請稍後再試'))
      .finally(() => setExporting(false));
  };

  // 桌面行內表單與手機抽屜共用：存檔、提示、跳到那個月並讓收據重印
  const handleAddRecord = async (input: ExpenseRecordInput): Promise<void> => {
    const id = await addRecord(input);
    toast.success(`已記下 ${formatMoney(input.amount)}`);
    // 補記其他月份時，下方明細跟著跳到那個月，才看得到剛記的那筆
    setMonthKey(input.date.slice(0, 7));
    setHighlightId(id);
    setPrintCount((count) => count + 1);
  };

  const handleTogglePaid = (account: ExpenseAccount, statementDate: string): void => {
    const wasPaid = account.paidStatements.includes(statementDate);
    togglePaidStatement(account, statementDate)
      .then(() => toast.success(wasPaid ? '已改回未繳' : `${account.name} 已標記繳清`))
      .catch(() => toast.error('更新失敗，請稍後再試'));
  };

  // ========== 載入中 ==========
  if (loading) {
    return (
      <div key="loading" className={styles.container}>
        <LoadingSpinner text="正在讀取帳本..." />
      </div>
    );
  }

  // ========== 主要畫面 ==========
  return (
    <div key="content" className={styles.container}>
      <DataReadError message={loadError} />

      <header className={`${styles.pageHeader} page-section-enter`}>
        <h1 className={styles.pageTitle}>記帳</h1>
        <EditorSegmented value={tab} options={TAB_OPTIONS} ariaLabel="切換頁面" size="compact" animated onChange={setTab} />
      </header>

      {/* 帳戶、轉帳、股票搬到資產頁了，留一個入口給習慣從這裡找的人 */}
      <Link href="/tools/assets" className={`${styles.assetLink} page-section-enter`}>
        帳戶餘額、轉帳、股票庫存都在「資產」頁 →
      </Link>

      {/* 分頁切換：舊內容淡出、新內容淡入上升，mode="wait" 避免兩頁疊在一起 */}
      <AnimatePresence mode="wait" initial={false}>
      {tab === 'records' ? (
        <m.div key="records" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
          <PaymentReminders
            entries={statuses}
            accounts={accounts}
            balances={balances}
            canEdit={canEdit}
            onTogglePaid={handleTogglePaid}
          />

          {/* 手機版改用底部抽屜記帳，這塊行內表單只在桌面顯示 */}
          <section className={`${styles.panel} ${styles.quickPanel} page-section-enter page-section-enter-delay-1`} aria-label="快速記帳">
            <h2 className={styles.panelTitle}>快速記一筆</h2>
            <ExpenseRecordForm
              accounts={accounts}
              settings={settings}
              records={records}
              onManageCategories={() => setManagingCategories(true)}
              onManageDefaults={() => setTab('defaults')}
              submitLabel="記一筆"
              keepAfterSubmit
              compactDate
              disabled={!canEdit}
              onSubmit={handleAddRecord}
            />
          </section>

          <ExpenseMonthView
            records={records}
            accounts={accounts}
            categories={categories}
            monthKey={monthKey}
            onMonthChange={(next) => { setMonthKey(next); setHighlightId(null); }}
            onSelectRecord={setEditingRecord}
            highlightId={highlightId}
            printCount={printCount}
            budget={settings.monthlyBudget}
            canEdit={canEdit}
            onSaveBudget={handleSaveBudget}
            onExport={handleExport}
            exporting={exporting}
          />
        </m.div>
      ) : tab === 'analysis' ? (
        <m.div key="analysis" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
          <ExpenseAnalysis
            records={records}
            accounts={accounts}
            categories={categories}
            monthKey={monthKey}
            budget={settings.monthlyBudget}
            onMonthChange={setMonthKey}
            onSelectRecord={setEditingRecord}
          />
        </m.div>
      ) : (
        <m.div key="defaults" className={styles.stack} variants={tabContent} initial="hidden" animate="show" exit="exit">
          <ExpenseDefaultAmountPanel settings={settings} records={records} canEdit={canEdit} onSave={handleSaveDefaults} />
        </m.div>
      )}
      </AnimatePresence>

      {/*
        手機版的「記一筆」浮動按鈕。portal 到 body：頁面外層有轉場動畫的 transform，
        fixed 元素放在裡面會改成相對那層定位，捲動時就不會黏在畫面底部。
      */}
      {tab === 'records' && canEdit && !sheetOpen && typeof document !== 'undefined' && createPortal(
        <button type="button" className={styles.fab} onClick={() => setSheetOpen(true)}>
          <PlusIcon size={20} />記一筆
        </button>,
        document.body,
      )}

      {sheetOpen && (
        <ExpenseQuickSheet
          accounts={accounts}
          settings={settings}
          records={records}
          disabled={!canEdit}
          onSubmit={handleAddRecord}
          onManageCategories={() => setManagingCategories(true)}
          onManageDefaults={() => { setSheetOpen(false); setTab('defaults'); }}
          onClose={() => setSheetOpen(false)}
        />
      )}

      {editingRecord && (
        <ExpenseRecordEditor
          record={editingRecord}
          accounts={accounts}
          settings={settings}
          canEdit={canEdit}
          onSave={async (id, input) => {
            await updateRecord(id, input);
            toast.success('已更新');
          }}
          onDelete={handleDeleteRecord}
          onClose={() => setEditingRecord(null)}
        />
      )}

      {managingCategories && (
        <ExpenseCategoryManager
          settings={settings}
          canEdit={canEdit}
          onSave={saveSettings}
          onConfirmDelete={handleDeleteCategory}
          onClose={() => setManagingCategories(false)}
        />
      )}
    </div>
  );
}

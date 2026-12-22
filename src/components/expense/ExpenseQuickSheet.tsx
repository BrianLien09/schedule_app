'use client';

import { useState } from 'react';
import type { ExpenseAccount, ExpenseRecord, ExpenseRecordInput, ExpenseSettings } from '@/data/expenses';
import { useExpenseDraft, type ExpenseDraft } from '@/hooks/useExpenseDraft';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorSegmented } from '@/components/shared/EditorForm';
import CalendarPanel from '@/components/shared/pickers/CalendarPanel';
import { BackspaceIcon, CalendarIcon, ChevronLeftIcon, ChevronRightIcon, TagIcon, WalletIcon } from '@/components/shared/Icons';
import { addCalendarDays, localDateKey } from '@/utils/agenda';
import { formatDateLabel } from '@/utils/pickerDateTime';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import { KIND_OPTIONS, type CategoryStyle } from './ExpenseRecordForm';
import formStyles from '@/components/shared/EditorForm.module.css';
import pickerStyles from '@/components/shared/pickers/Pickers.module.css';
import styles from './ExpenseQuickSheet.module.css';

interface ExpenseQuickSheetProps {
  accounts: ExpenseAccount[];
  settings: ExpenseSettings;
  /** 用來在點分類時帶入上次金額 */
  records: ExpenseRecord[];
  /** 月曆上選的那天，補記時直接帶入 */
  defaultDate?: string;
  disabled?: boolean;
  onSubmit: (input: ExpenseRecordInput) => Promise<void>;
  onManageCategories: () => void;
  /** 跳到預設金額管理頁（會先關掉抽屜） */
  onManageDefaults: () => void;
  onClose: () => void;
}

/** 數字鍵盤的按鍵：數字直接接在金額後面，其餘是操作 */
type KeypadKey = '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '0' | '00' | 'back' | 'clear';

const DIGIT_ROWS: KeypadKey[][] = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
];

/** 今天、昨天最常用，做成膠囊一點就好；其他日期用左右箭頭逐日移動或打開月曆 */
const RECENT_DAYS: { offset: number; label: string }[] = [
  { offset: 0, label: '今天' },
  { offset: -1, label: '昨天' },
];

/**
 * 手機版的快速記帳：底部抽屜＋自己做的數字鍵盤
 *
 * 為什麼不用系統鍵盤：手機一叫出鍵盤就佔掉半個畫面，分類和「記一筆」全被蓋住，
 * 要收鍵盤、捲動、再點分類。自己畫鍵盤後，金額、分類、送出都在拇指範圍內，單手就能記完。
 */
export default function ExpenseQuickSheet({
  accounts,
  settings,
  records,
  defaultDate,
  disabled,
  onSubmit,
  onManageCategories,
  onManageDefaults,
  onClose,
}: ExpenseQuickSheetProps) {
  const draft = useExpenseDraft({ accounts, settings, defaultDate, records });

  return (
    <Modal isOpen onClose={onClose} title="記一筆" maxWidth="560px" className={styles.sheet}>
      <ModalContent render={(requestClose) => (
        <QuickSheetBody
          draft={draft}
          disabled={disabled}
          onManageCategories={onManageCategories}
          onManageDefaults={onManageDefaults}
          onSubmit={async () => {
            const saved = await draft.submit(onSubmit);
            if (saved) requestClose();
          }}
        />
      )} />
    </Modal>
  );
}

interface QuickSheetBodyProps {
  draft: ExpenseDraft;
  disabled?: boolean;
  onManageCategories: () => void;
  onManageDefaults: () => void;
  onSubmit: () => Promise<void>;
}

function QuickSheetBody({ draft, disabled, onManageCategories, onManageDefaults, onSubmit }: QuickSheetBodyProps) {
  // ========== 畫面狀態 ==========
  const [calendarOpen, setCalendarOpen] = useState(false);
  const today = new Date();
  const locked = draft.busy || Boolean(disabled);
  const recentKeys = RECENT_DAYS.map(({ offset }) => localDateKey(addCalendarDays(today, offset)));
  const amountLabel = draft.amountText ? Number(draft.amountText).toLocaleString('zh-TW') : '0';

  // ========== 按鍵處理 ==========
  const pressKey = (key: KeypadKey): void => {
    if (locked) return;
    // Android 上輕震一下，按到的手感比較明確；iOS 沒有這個 API 就略過
    if ('vibrate' in navigator) navigator.vibrate(8);
    if (key === 'back') draft.setAmountText((current) => current.slice(0, -1));
    else if (key === 'clear') draft.setAmountText('');
    // 金額是自動帶入的上次金額時，按數字代表要打新金額，整個換掉而不是接在後面
    else if (draft.amountAutoFilled) draft.setAmountText(key);
    else draft.setAmountText((current) => current + key);
  };

  const pickDate = (value: string): void => {
    draft.setDate(value);
    setCalendarOpen(false);
  };

  // ========== 畫面 ==========
  return (
    <div className={styles.body}>
      {/* 金額顯示：每多一位數換 key，數字從下面彈上來，看得出有按到 */}
      <div className={styles.amountRow}>
        <EditorSegmented value={draft.kind} options={KIND_OPTIONS} ariaLabel="收支類型" size="compact" onChange={draft.changeKind} />
        <output
          className={`${styles.amount} ${draft.kind === 'income' ? styles.amountIncome : ''} ${draft.amountText ? '' : styles.amountEmpty}`}
          aria-label="金額"
          aria-live="polite"
        >
          <span className={styles.amountPrefix}>$</span>
          <span key={`${draft.categoryId}-${draft.amountText.length}`} className={styles.amountValue}>{amountLabel}</span>
          {draft.amountAutoFilled && <span key={draft.categoryId} className={styles.autoFillBadge}>{draft.autoFillSource === 'default' ? '預設' : '上次'}</span>}
        </output>
      </div>

      {/* 分類兩列橫向滑動：20 個分類只佔兩列高度，鍵盤才放得進同一個畫面 */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span>分類</span>
          <span className={styles.manageLinks}>
            <button type="button" className={styles.manageLink} onClick={onManageDefaults}>
              <WalletIcon size={14} />預設金額
            </button>
            <button type="button" className={styles.manageLink} onClick={onManageCategories}>
              <TagIcon size={14} />管理
            </button>
          </span>
        </div>
        <div key={draft.kind} className={styles.categoryScroller} role="group" aria-label="分類">
          {draft.categories.map((category, index) => {
            const selected = category.id === draft.categoryId;
            const style: CategoryStyle = { '--cat-color': category.color, animationDelay: `${Math.min(index, 10) * 20}ms` };
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={selected}
                disabled={locked}
                className={`${styles.categoryChip} ${selected ? styles.categoryChipActive : ''}`}
                style={style}
                onClick={() => draft.selectCategory(category.id)}
              >
                <span className={styles.categoryIcon}>
                  <ExpenseCategoryIcon icon={category.icon} size={17} />
                </span>
                <span className={styles.categoryName}>{category.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 付款方式與日期各一列膠囊，放不下就左右滑，不換行把抽屜撐高 */}
      <div className={styles.chipRow} role="group" aria-label="付款方式">
        {draft.accountOptions.map((option) => (
          <button
            key={option.value || 'cash'}
            type="button"
            aria-pressed={option.value === draft.accountId}
            disabled={locked}
            className={`${styles.chip} ${option.value === draft.accountId ? styles.chipActive : ''}`}
            onClick={() => draft.setAccountId(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {/*
        日期列：中間是目前的日期（點了開月曆），左右箭頭以它為準往前後一天；
        補記好幾天的帳時一直按「後一天」就好，今天、昨天放在後面一鍵跳回來。
      */}
      <div className={`${styles.chipRow} ${styles.dateRow}`} role="group" aria-label="日期">
        <button
          type="button"
          className={styles.dayStep}
          aria-label="前一天"
          disabled={locked}
          onClick={() => { draft.shiftDate(-1); setCalendarOpen(false); }}
        >
          <ChevronLeftIcon size={16} />
        </button>
        <button
          type="button"
          aria-expanded={calendarOpen}
          aria-label="選擇日期"
          disabled={locked}
          className={`${styles.chip} ${styles.chipActive} ${styles.dateChip}`}
          onClick={() => setCalendarOpen((open) => !open)}
        >
          <CalendarIcon size={14} />
          <span key={draft.date} className={styles.dateLabel}>{formatDateLabel(draft.date, today)}</span>
        </button>
        <button
          type="button"
          className={styles.dayStep}
          aria-label="後一天"
          disabled={locked}
          onClick={() => { draft.shiftDate(1); setCalendarOpen(false); }}
        >
          <ChevronRightIcon size={16} />
        </button>
        {RECENT_DAYS.map(({ label }, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={draft.date === recentKeys[index]}
            disabled={locked}
            className={`${styles.chip} ${draft.date === recentKeys[index] ? styles.chipSoft : ''}`}
            onClick={() => pickDate(recentKeys[index])}
          >
            {label}
          </button>
        ))}
      </div>

      {calendarOpen && (
        <div className={`${pickerStyles.panel} ${styles.calendar}`}>
          <CalendarPanel value={draft.date} today={today} onSelect={pickDate} />
        </div>
      )}

      <input
        className={`${formStyles.control} ${styles.note}`}
        aria-label="備註"
        placeholder="備註（選填）"
        maxLength={100}
        value={draft.note}
        disabled={locked}
        onChange={(event) => draft.setNote(event.target.value)}
      />

      {draft.error && <p className={formStyles.error} role="alert">{draft.error}</p>}

      {/* 數字鍵盤：右側一整欄是倒退、清除與送出，拇指往右下就按得到「記一筆」 */}
      <div className={styles.keypad}>
        {DIGIT_ROWS.flat().map((key) => (
          <button key={key} type="button" className={styles.key} disabled={locked} onClick={() => pressKey(key)}>
            {key}
          </button>
        ))}
        <button type="button" className={`${styles.key} ${styles.keyZero}`} disabled={locked} onClick={() => pressKey('0')}>0</button>
        <button type="button" className={styles.key} disabled={locked} onClick={() => pressKey('00')}>00</button>
        <button
          type="button"
          className={`${styles.key} ${styles.keyAction} ${styles.keyBack}`}
          aria-label="刪除一位數"
          disabled={locked}
          onClick={() => pressKey('back')}
        >
          <BackspaceIcon size={22} />
        </button>
        <button
          type="button"
          className={`${styles.key} ${styles.keyAction} ${styles.keyClear}`}
          disabled={locked}
          onClick={() => pressKey('clear')}
        >
          清除
        </button>
        <button
          type="button"
          className={`${styles.key} ${styles.keySubmit}`}
          disabled={locked}
          onClick={() => { void onSubmit(); }}
        >
          {draft.busy ? '儲存中' : '記一筆'}
        </button>
      </div>
    </div>
  );
}

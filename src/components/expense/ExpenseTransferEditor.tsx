'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  CASH_ACCOUNT_ID,
  STOCK_ACCOUNT_ID,
  type AccountTransfer,
  type AccountTransferInput,
  type ExpenseAccount,
} from '@/data/expenses';
import { useCountUp } from '@/hooks/useCountUp';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField } from '@/components/shared/EditorForm';
import DatePicker from '@/components/shared/pickers/DatePicker';
import { endpointLabel, formatMoney, validateTransfer } from '@/utils/expenses';
import { localDateKey } from '@/utils/agenda';
import { EASE_OUT, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './ExpenseTransfer.module.css';

interface ExpenseTransferEditorProps {
  transfer?: AccountTransfer;
  /** 有餘額的帳戶（銀行、電子支付） */
  balanceAccounts: ExpenseAccount[];
  accounts: ExpenseAccount[];
  /** 帳戶 id → 目前餘額，現金用空字串當 key；股票交割沒有餘額 */
  balances: Map<string, number>;
  /** 從帳戶卡片點「轉帳」進來時，預先選好轉出帳戶 */
  initialFrom?: string;
  canEdit: boolean;
  onSave: (input: AccountTransferInput, existing?: AccountTransfer) => Promise<void>;
  onDelete: (transfer: AccountTransfer) => Promise<boolean>;
  onClose: () => void;
}

/** 金額欄只留數字，貼上「1,000」也能正常解析 */
function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

// ========== 轉帳前後的餘額預覽 ==========

interface BalancePreviewProps {
  label: string;
  before: number | undefined;
  delta: number;
}

/** 一列「現在 → 轉完」：數字滾動到新值，旁邊的長條同步縮放，看得出錢往哪邊流 */
function BalancePreview({ label, before, delta }: BalancePreviewProps) {
  const after = (before ?? 0) + delta;
  const animatedAfter = useCountUp(after);
  // 股票交割沒有餘額可看，只顯示這次的金額
  if (before === undefined) {
    return (
      <div className={styles.previewRow}>
        <span className={styles.previewName}>{label}</span>
        <span className={styles.previewValues}>
          <strong className={delta >= 0 ? styles.inflow : styles.outflow}>
            {delta >= 0 ? '+' : ''}{formatMoney(delta)}
          </strong>
        </span>
      </div>
    );
  }
  return (
    <div className={styles.previewRow}>
      <span className={styles.previewName}>{label}</span>
      <span className={styles.previewValues}>
        <span className={styles.previewBefore}>{formatMoney(before)}</span>
        <span aria-hidden="true">→</span>
        <strong className={after < 0 ? styles.outflow : undefined}>{formatMoney(animatedAfter)}</strong>
      </span>
    </div>
  );
}

/**
 * 新增或編輯一筆轉帳
 *
 * 轉出、轉入都用一排帳戶膠囊按鈕挑，比兩個下拉選單直覺；
 * 中間的交換按鈕可以一鍵對調方向（存錢跟提款只差在方向）。
 * 下面即時預覽兩邊餘額轉完會變多少，送出前就知道有沒有轉錯。
 */
export default function ExpenseTransferEditor({
  transfer,
  balanceAccounts,
  accounts,
  balances,
  initialFrom,
  canEdit,
  onSave,
  onDelete,
  onClose,
}: ExpenseTransferEditorProps) {
  // ========== 可選的帳戶 ==========
  // 現金放第一個（提款最常用），股票交割放最後（買賣股票才會用到）
  const endpoints = [
    CASH_ACCOUNT_ID,
    ...balanceAccounts.map((account) => account.id),
    STOCK_ACCOUNT_ID,
  ];
  const defaultFrom = initialFrom ?? balanceAccounts[0]?.id ?? CASH_ACCOUNT_ID;
  const defaultTo = endpoints.find((id) => id !== defaultFrom) ?? CASH_ACCOUNT_ID;

  // ========== 表單狀態 ==========
  const [fromId, setFromId] = useState(transfer?.fromAccountId ?? defaultFrom);
  const [toId, setToId] = useState(transfer?.toAccountId ?? defaultTo);
  const [amountText, setAmountText] = useState(transfer ? String(transfer.amount) : '');
  const [date, setDate] = useState(transfer?.date ?? localDateKey(new Date()));
  const [dateOpen, setDateOpen] = useState(false);
  const [note, setNote] = useState(transfer?.note ?? '');
  const [swapTurns, setSwapTurns] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const amount = Number(amountText) || 0;
  // 編輯舊轉帳時，目前餘額已經含這筆，預覽要先扣回來才不會算兩次
  const baseBalance = (id: string): number | undefined => {
    if (id === STOCK_ACCOUNT_ID) return undefined;
    const current = balances.get(id) ?? 0;
    if (!transfer) return current;
    if (transfer.fromAccountId === id) return current + transfer.amount;
    if (transfer.toAccountId === id) return current - transfer.amount;
    return current;
  };

  // ========== 事件處理 ==========
  const pickFrom = (id: string): void => {
    // 選到跟轉入一樣的帳戶時，自動把轉入換成原本的轉出，等於對調
    if (id === toId) setToId(fromId);
    setFromId(id);
    setError('');
  };

  const pickTo = (id: string): void => {
    if (id === fromId) setFromId(toId);
    setToId(id);
    setError('');
  };

  const swap = (): void => {
    setFromId(toId);
    setToId(fromId);
    setSwapTurns((turns) => turns + 1);
  };

  const submit = async (event: FormEvent<HTMLFormElement>, close: () => void): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const input: AccountTransferInput = { fromAccountId: fromId, toAccountId: toId, amount, date, note };
    const failure = validateTransfer(input);
    if (failure) {
      setError(failure);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(input, transfer);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (close: () => void): Promise<void> => {
    if (!transfer || busy) return;
    setBusy(true);
    try {
      if (await onDelete(transfer)) close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '刪除失敗');
    } finally {
      setBusy(false);
    }
  };

  // 一排帳戶膠囊；選中的底色用 layoutId 滑過去，轉出、轉入各自一組
  const chipRow = (selected: string, onPick: (id: string) => void, group: 'from' | 'to') => (
    <div className={styles.chips} role="radiogroup" aria-label={group === 'from' ? '轉出帳戶' : '轉入帳戶'}>
      {endpoints.map((id) => {
        const active = id === selected;
        const balance = baseBalance(id);
        return (
          <m.button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            className={`${styles.chip} ${active ? styles.chipActive : ''}`}
            disabled={busy || !canEdit}
            whileTap={{ scale: 0.96 }}
            transition={SPRING_SNAPPY}
            onClick={() => onPick(id)}
          >
            {active && (
              <m.span layoutId={`transfer-chip-${group}`} className={styles.chipPill} transition={SPRING_SOFT} />
            )}
            <span className={styles.chipText}>
              <span className={styles.chipName}>{endpointLabel(id, accounts)}</span>
              {balance !== undefined && <span className={styles.chipBalance}>{formatMoney(balance)}</span>}
            </span>
          </m.button>
        );
      })}
    </div>
  );

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={transfer ? '編輯轉帳' : '帳戶轉帳'} maxWidth="560px">
      <ModalContent render={(requestClose) => (
        <form className={formStyles.form} onSubmit={(event) => { void submit(event, requestClose); }}>
          <EditorField label="從">
            {chipRow(fromId, pickFrom, 'from')}
          </EditorField>

          <div className={styles.swapRow}>
            <m.button
              type="button"
              className={styles.swapButton}
              aria-label="對調轉出與轉入"
              disabled={busy || !canEdit}
              animate={{ rotate: swapTurns * 180 }}
              whileTap={{ scale: 0.9 }}
              transition={SPRING_SOFT}
              onClick={swap}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 4v16" />
                <path d="m3 16 4 4 4-4" />
                <path d="M17 20V4" />
                <path d="m21 8-4-4-4 4" />
              </svg>
            </m.button>
          </div>

          <EditorField label="到">
            {chipRow(toId, pickTo, 'to')}
          </EditorField>

          <EditorField label="金額" htmlFor="transfer-amount" required>
            <div className={styles.amountField}>
              <span aria-hidden="true">$</span>
              <input
                id="transfer-amount"
                inputMode="numeric"
                autoComplete="off"
                value={amountText}
                disabled={busy || !canEdit}
                placeholder="0"
                onChange={(event) => { setAmountText(digitsOnly(event.target.value).slice(0, 9)); setError(''); }}
              />
            </div>
          </EditorField>

          {/*
            預覽區塊一直佔著位置（固定最小高度），只在裡面交叉淡入提示與數字，
            下面的欄位才不會因為輸入第一個數字就整個往下跳。
          */}
          <div className={styles.preview} aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              {amount > 0 ? (
                <m.div
                  key="rows"
                  className={styles.previewInner}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={EASE_OUT}
                >
                  <BalancePreview label={endpointLabel(fromId, accounts)} before={baseBalance(fromId)} delta={-amount} />
                  <BalancePreview label={endpointLabel(toId, accounts)} before={baseBalance(toId)} delta={amount} />
                </m.div>
              ) : (
                <m.p
                  key="hint"
                  className={styles.previewHint}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={EASE_OUT}
                >
                  輸入金額後，這裡會顯示兩邊轉完的餘額
                </m.p>
              )}
            </AnimatePresence>
          </div>

          <DatePicker
            label="日期"
            value={date}
            onChange={(value) => { setDate(value); setError(''); }}
            isOpen={dateOpen}
            onOpenChange={setDateOpen}
            disabled={busy || !canEdit}
          />

          <EditorField label="備註" htmlFor="transfer-note">
            <input
              id="transfer-note"
              className={formStyles.control}
              maxLength={40}
              value={note}
              disabled={busy || !canEdit}
              placeholder="選填，例如：ATM 提款、儲值悠遊卡"
              onChange={(event) => setNote(event.target.value)}
            />
          </EditorField>

          {error && <p className={formStyles.error} role="alert">{error}</p>}

          <div className={formStyles.actions}>
            {transfer && (
              <button
                type="button"
                className={`${formStyles.btn} ${formStyles.btnDanger}`}
                disabled={busy || !canEdit}
                onClick={() => { void remove(requestClose); }}
              >
                刪除
              </button>
            )}
            <button type="submit" className={`${formStyles.btn} ${formStyles.btnSave}`} disabled={busy || !canEdit}>
              {busy ? '儲存中…' : transfer ? '儲存變更' : '確認轉帳'}
            </button>
          </div>
        </form>
      )} />
    </Modal>
  );
}

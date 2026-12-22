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
import { EditorField, EditorSegmented } from '@/components/shared/EditorForm';
import DatePicker from '@/components/shared/pickers/DatePicker';
import {
  endpointLabel,
  externalId,
  externalName,
  externalNames,
  formatMoney,
  transferDirection,
  validateTransfer,
  type TransferDirection,
} from '@/utils/expenses';
import { localDateKey } from '@/utils/agenda';
import { PlusIcon } from '@/components/shared/Icons';
import { EASE_OUT, SPRING_SNAPPY, SPRING_SOFT } from '@/lib/motion';
import formStyles from '@/components/shared/EditorForm.module.css';
import TransferEndpointIcon from './TransferEndpointIcon';
import styles from './TransferEditor.module.css';

interface ExpenseTransferEditorProps {
  transfer?: AccountTransfer;
  /** 過去的轉帳，用來列出常用的外部對象 */
  transfers: AccountTransfer[];
  /** 有餘額的帳戶（銀行、電子支付） */
  balanceAccounts: ExpenseAccount[];
  accounts: ExpenseAccount[];
  /** 帳戶 id → 目前餘額，現金用空字串當 key；股票交割沒有餘額 */
  balances: Map<string, number>;
  /** 從帳戶卡片點「收款」進來時，直接切到別人給我 */
  initialDirection?: TransferDirection;
  /** 從帳戶卡片點「轉帳」進來時，預先選好轉出帳戶 */
  initialFrom?: string;
  /** 補扣款帳戶的差額時，連轉入帳戶與金額一起帶好 */
  initialTo?: string;
  initialAmount?: number;
  canEdit: boolean;
  onSave: (input: AccountTransferInput, existing?: AccountTransfer) => Promise<void>;
  onDelete: (transfer: AccountTransfer) => Promise<boolean>;
  onClose: () => void;
}

/** 金額欄只留數字，貼上「1,000」也能正常解析 */
function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

// ========== 三種方向的文字 ==========

const DIRECTION_OPTIONS: { value: TransferDirection; label: string }[] = [
  { value: 'own', label: '自己互轉' },
  { value: 'in', label: '別人給我' },
  { value: 'out', label: '轉給別人' },
];

const DIRECTION_TEXT: Record<TransferDirection, { submit: string; note: string; hint: string }> = {
  own: {
    submit: '確認轉帳',
    note: '選填，例如：ATM 提款、儲值悠遊卡',
    hint: '錢只是換位置，淨資產不變',
  },
  in: {
    submit: '確認收款',
    note: '選填，例如：12 月薪水、零用錢',
    hint: '只會增加帳戶餘額，不算進記帳頁的收入；已經記過收入的錢不用再記一次',
  },
  out: {
    submit: '確認轉出',
    note: '選填，例如：還錢、孝親費',
    hint: '只會減少帳戶餘額，不算進記帳頁的支出；要列入預算的花費請改用記帳',
  },
};

type Side = 'from' | 'to';

// ========== 轉帳前後的餘額預覽 ==========

/** 一列「現在 → 轉完」：數字滾動到新值，送出前就看得出有沒有轉錯 */
function BalancePreview({ label, before, delta }: { label: string; before: number; delta: number }) {
  const after = before + delta;
  const animatedAfter = useCountUp(after);
  return (
    <div className={styles.previewRow}>
      <span className={styles.previewName}>{label}</span>
      <span className={styles.previewValues}>
        <span>{formatMoney(before)}</span>
        <span aria-hidden="true">→</span>
        <strong>{formatMoney(animatedAfter)}</strong>
        {after < 0 && <span className={styles.previewShort}>餘額不足</span>}
      </span>
    </div>
  );
}

/**
 * 新增或編輯一筆轉帳
 *
 * 上面是一張票卡：左邊轉出、右邊轉入、中間直接輸入金額，整筆轉帳長什麼樣一眼看完。
 * 點票卡的任一邊，下面就換成那一邊的選項；公司、爸媽這種別人的帳戶只要名稱，不用先建檔。
 */
export default function ExpenseTransferEditor({
  transfer,
  transfers,
  balanceAccounts,
  accounts,
  balances,
  initialDirection = 'own',
  initialFrom,
  initialTo,
  initialAmount,
  canEdit,
  onSave,
  onDelete,
  onClose,
}: ExpenseTransferEditorProps) {
  // ========== 可選的帳戶 ==========
  // 現金放第一個（提款最常用）；股票交割只有自己互轉才會用到，放最後
  const ownIds = [CASH_ACCOUNT_ID, ...balanceAccounts.map((account) => account.id)];
  const defaultOwn = balanceAccounts[0]?.id ?? CASH_ACCOUNT_ID;
  const otherOwn = (id: string): string => [...ownIds, STOCK_ACCOUNT_ID].find((item) => item !== id) ?? STOCK_ACCOUNT_ID;
  const defaultExternal = (side: 'in' | 'out'): string => externalId(externalNames(transfers, side)[0]);

  // ========== 表單狀態 ==========
  const [direction, setDirection] = useState<TransferDirection>(transfer ? transferDirection(transfer) : initialDirection);
  const [fromId, setFromId] = useState(
    transfer?.fromAccountId ?? (initialDirection === 'in' ? defaultExternal('in') : initialFrom ?? defaultOwn),
  );
  const [toId, setToId] = useState(() => {
    if (transfer) return transfer.toAccountId;
    if (initialTo !== undefined) return initialTo;
    if (initialDirection === 'in') return defaultOwn;
    return initialDirection === 'out' ? defaultExternal('out') : otherOwn(initialFrom ?? defaultOwn);
  });
  const [side, setSide] = useState<Side>('from');
  // 點「其他」才出現輸入框；選了現成的對象就收起來
  const [customName, setCustomName] = useState(false);
  const [amountText, setAmountText] = useState(String(transfer?.amount ?? initialAmount ?? ''));
  const [date, setDate] = useState(transfer?.date ?? localDateKey(new Date()));
  const [dateOpen, setDateOpen] = useState(false);
  const [note, setNote] = useState(transfer?.note ?? '');
  const [swapTurns, setSwapTurns] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const amount = Number(amountText) || 0;
  // 編輯舊轉帳時，目前餘額已經含這筆，預覽要先扣回來才不會算兩次
  const baseBalance = (id: string): number | undefined => {
    // 股票交割和別人的帳戶沒有餘額可看
    if (id === STOCK_ACCOUNT_ID || externalName(id) !== null) return undefined;
    const current = balances.get(id) ?? 0;
    if (!transfer) return current;
    if (transfer.fromAccountId === id) return current + transfer.amount;
    if (transfer.toAccountId === id) return current - transfer.amount;
    return current;
  };

  // ========== 事件處理 ==========
  const changeDirection = (next: TransferDirection): void => {
    if (next === direction) return;
    // 換方向時保留原本選的自己帳戶，不用重選
    const own = [fromId, toId].find((id) => ownIds.includes(id)) ?? defaultOwn;
    setFromId(next === 'in' ? defaultExternal('in') : own);
    setToId(next === 'in' ? own : next === 'out' ? defaultExternal('out') : otherOwn(own));
    setDirection(next);
    // 直接停在要選「對方是誰」的那一邊
    setSide(next === 'out' ? 'to' : 'from');
    setCustomName(false);
    setError('');
  };

  const pick = (id: string): void => {
    if (side === 'from') {
      // 選到跟另一邊一樣的帳戶時，自動換成原本的帳戶，等於對調
      if (id === toId) setToId(fromId);
      setFromId(id);
    } else {
      if (id === fromId) setFromId(toId);
      setToId(id);
    }
    setCustomName(false);
    setError('');
  };

  const nameExternal = (name: string): void => {
    if (side === 'from') setFromId(externalId(name));
    else setToId(externalId(name));
    setError('');
  };

  const swap = (): void => {
    setFromId(toId);
    setToId(fromId);
    if (direction !== 'own') setDirection(direction === 'in' ? 'out' : 'in');
    setSide(side === 'from' ? 'to' : 'from');
    setSwapTurns((turns) => turns + 1);
    setError('');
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

  // ========== 目前這一邊的選項 ==========
  const selected = side === 'from' ? fromId : toId;
  const pickingExternal = externalName(selected) !== null;
  const typedName = externalName(selected) ?? '';
  const knownNames = pickingExternal ? externalNames(transfers, side === 'from' ? 'in' : 'out').slice(0, 6) : [];
  const options = pickingExternal
    ? knownNames.map(externalId)
    : [...ownIds, ...(direction === 'own' ? [STOCK_ACCOUNT_ID] : [])];
  const pickerTitle = pickingExternal
    ? (side === 'from' ? '誰轉給我' : '轉給誰')
    : (side === 'from' ? '從哪個帳戶轉出' : '轉進哪個帳戶');
  const text = DIRECTION_TEXT[direction];
  const disabled = busy || !canEdit;
  const toneClass = { own: styles.toneOwn, in: styles.toneIn, out: styles.toneOut }[direction];

  // 票卡左右兩端：同時是「正在選哪一邊」的切換鈕
  const endTile = (tileSide: Side, id: string) => (
    <button
      type="button"
      className={`${styles.end} ${side === tileSide ? styles.endActive : ''}`}
      aria-pressed={side === tileSide}
      aria-label={`${tileSide === 'from' ? '轉出' : '轉入'}：${endpointLabel(id, accounts)}，點選更換`}
      disabled={disabled}
      onClick={() => { setSide(tileSide); setCustomName(false); }}
    >
      <span className={styles.endLabel}>{tileSide === 'from' ? '從' : '到'}</span>
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={externalName(id) === null ? id : 'external'}
          className={styles.endBody}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={EASE_OUT}
        >
          <span className={styles.endIcon}><TransferEndpointIcon id={id} accounts={accounts} size={22} /></span>
          <strong>{endpointLabel(id, accounts)}</strong>
        </m.span>
      </AnimatePresence>
    </button>
  );

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={transfer ? '編輯轉帳' : '新增轉帳'} maxWidth="560px">
      <ModalContent render={(requestClose) => (
        <form className={formStyles.form} onSubmit={(event) => { void submit(event, requestClose); }}>
          <EditorSegmented value={direction} options={DIRECTION_OPTIONS} ariaLabel="轉帳方向" animated onChange={changeDirection} />

          {/* ========== 票卡 ========== */}
          <div className={`${styles.ticket} ${toneClass}`}>
            <div className={styles.route}>
              {endTile('from', fromId)}
              <div className={styles.path}>
                {/* 圓點沿著虛線往右跑，表示錢的流向 */}
                <span className={styles.pathLine} aria-hidden="true"><span className={styles.pathDot} /></span>
                <m.button
                  type="button"
                  className={styles.swapButton}
                  aria-label="對調轉出與轉入"
                  disabled={disabled}
                  animate={{ rotate: swapTurns * 180 }}
                  whileTap={{ scale: 0.9 }}
                  transition={SPRING_SOFT}
                  onClick={swap}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16" />
                    <path d="m16 3 4 4-4 4" />
                    <path d="M20 17H4" />
                    <path d="m8 21-4-4 4-4" />
                  </svg>
                </m.button>
              </div>
              {endTile('to', toId)}
            </div>

            <label className={styles.amount}>
              <span className={styles.amountLabel}>金額</span>
              <span className={styles.amountField}>
                <span aria-hidden="true">$</span>
                <input
                  id="transfer-amount"
                  inputMode="numeric"
                  autoComplete="off"
                  value={amountText}
                  disabled={disabled}
                  placeholder="0"
                  style={{ width: `${Math.max(amountText.length, 1) + 0.6}ch` }}
                  onChange={(event) => { setAmountText(digitsOnly(event.target.value).slice(0, 9)); setError(''); }}
                />
              </span>
            </label>

            {/* 票根：固定最小高度，提示與數字交替時下面的欄位不會跳動 */}
            <div className={styles.stub} aria-live="polite">
              <AnimatePresence mode="wait" initial={false}>
                <m.div
                  key={amount > 0 ? 'rows' : direction}
                  className={styles.stubInner}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={EASE_OUT}
                >
                  {amount > 0 ? [
                    { id: fromId, delta: -amount },
                    { id: toId, delta: amount },
                  ].map(({ id, delta }) => {
                    const before = baseBalance(id);
                    return before !== undefined && (
                      <BalancePreview key={id} label={endpointLabel(id, accounts)} before={before} delta={delta} />
                    );
                  }) : <p className={styles.stubHint}>輸入金額後，這裡會顯示轉完的餘額</p>}
                </m.div>
              </AnimatePresence>
            </div>
          </div>

          {/* ========== 選帳戶或對象 ========== */}
          <EditorField label={pickerTitle}>
            <m.div
              key={`${side}-${pickingExternal}`}
              className={styles.chips}
              role="radiogroup"
              aria-label={pickerTitle}
              initial={{ opacity: 0, x: side === 'from' ? -12 : 12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={EASE_OUT}
            >
              {options.map((id) => {
                const active = id === selected && !customName;
                const balance = baseBalance(id);
                return (
                  <m.button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                    disabled={disabled}
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => pick(id)}
                  >
                    {active && <m.span layoutId="transfer-chip" className={styles.chipPill} transition={SPRING_SOFT} />}
                    <span className={styles.chipIcon}><TransferEndpointIcon id={id} accounts={accounts} size={18} /></span>
                    <span className={styles.chipText}>
                      <span className={styles.chipName}>{endpointLabel(id, accounts)}</span>
                      {balance !== undefined && <span className={styles.chipBalance}>{formatMoney(balance)}</span>}
                    </span>
                  </m.button>
                );
              })}
              {pickingExternal && (
                <button
                  type="button"
                  role="radio"
                  aria-checked={customName}
                  className={`${styles.chip} ${customName ? styles.chipCustom : ''}`}
                  disabled={disabled}
                  onClick={() => { setCustomName(true); nameExternal(''); }}
                >
                  <span className={styles.chipIcon}><PlusIcon size={18} /></span>
                  <span className={styles.chipName}>其他人</span>
                </button>
              )}
            </m.div>
            {pickingExternal && customName && (
              <m.input
                className={`${formStyles.control} ${styles.customInput}`}
                aria-label="對方名稱"
                autoFocus
                maxLength={12}
                value={typedName}
                disabled={disabled}
                placeholder="對方名稱，例如：房東、室友"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={EASE_OUT}
                onChange={(event) => nameExternal(event.target.value)}
              />
            )}
          </EditorField>

          <p className={styles.directionHint}>{text.hint}</p>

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
              placeholder={text.note}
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
              {busy ? '儲存中…' : transfer ? '儲存變更' : text.submit}
            </button>
          </div>
        </form>
      )} />
    </Modal>
  );
}

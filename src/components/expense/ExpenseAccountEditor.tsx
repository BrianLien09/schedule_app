'use client';

import { useState, type FormEvent } from 'react';
import {
  ACCOUNT_TYPE_LABELS,
  type AccountType,
  type ExpenseAccount,
  type ExpenseAccountInput,
} from '@/data/expenses';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField, EditorRow, EditorSegmented } from '@/components/shared/EditorForm';
import { dueDateAfter, validateExpenseAccount } from '@/utils/expenses';
import { localDateKey } from '@/utils/agenda';
import formStyles from '@/components/shared/EditorForm.module.css';

const TYPE_OPTIONS = (Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[])
  .map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] }));

const DAY_OPTIONS = Array.from({ length: 31 }, (_, index) => index + 1);

interface ExpenseAccountEditorProps {
  account?: ExpenseAccount;
  canEdit: boolean;
  onSave: (input: ExpenseAccountInput, existing?: ExpenseAccount) => Promise<void>;
  onDelete: (account: ExpenseAccount) => Promise<boolean>;
  onClose: () => void;
}

/** 用一個實際日期說明繳款日落在哪，避免使用者搞不清楚「20 號」是當月還是下個月 */
function dueExample(statementDay: number, dueDay: number): string {
  const today = new Date();
  const statement = new Date(today.getFullYear(), today.getMonth(), statementDay);
  const due = dueDateAfter(statement, dueDay);
  const [, month, day] = localDateKey(due).split('-').map(Number);
  return `例如 ${statement.getMonth() + 1}/${statement.getDate()} 結帳的帳單，要在 ${month}/${day} 前繳清`;
}

export default function ExpenseAccountEditor({ account, canEdit, onSave, onDelete, onClose }: ExpenseAccountEditorProps) {
  // ========== 表單狀態 ==========
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'credit');
  const [statementDay, setStatementDay] = useState<number | null>(account?.statementDay ?? null);
  const [dueDay, setDueDay] = useState<number | null>(account?.dueDay ?? null);
  const [note, setNote] = useState(account?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // ========== 送出與刪除 ==========
  const submit = async (event: FormEvent<HTMLFormElement>, close: () => void): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const input: ExpenseAccountInput = { name, type, statementDay, dueDay, note };
    const failure = validateExpenseAccount(input);
    if (failure) {
      setError(failure);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(input, account);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (close: () => void): Promise<void> => {
    if (!account || busy) return;
    setBusy(true);
    try {
      if (await onDelete(account)) close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '刪除失敗');
    } finally {
      setBusy(false);
    }
  };

  const daySelect = (id: string, value: number | null, onChange: (day: number) => void) => (
    <select
      id={id}
      className={`${formStyles.control} ${formStyles.select}`}
      value={value ?? ''}
      disabled={busy || !canEdit}
      onChange={(event) => { onChange(Number(event.target.value)); setError(''); }}
    >
      <option value="" disabled>請選擇</option>
      {DAY_OPTIONS.map((day) => (
        <option key={day} value={day}>每月 {day} 日</option>
      ))}
    </select>
  );

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={account ? '編輯帳戶' : '新增帳戶'} maxWidth="520px">
      <ModalContent render={(requestClose) => (
        <form className={formStyles.form} onSubmit={(event) => { void submit(event, requestClose); }}>
          <EditorField label="類型">
            <EditorSegmented value={type} options={TYPE_OPTIONS} ariaLabel="帳戶類型" onChange={(value) => { setType(value); setError(''); }} />
          </EditorField>

          <EditorField label="名稱" htmlFor="account-name" required>
            <input
              id="account-name"
              className={formStyles.control}
              maxLength={30}
              value={name}
              disabled={busy || !canEdit}
              placeholder={type === 'credit' ? '例如：玉山 Pi 卡' : type === 'bank' ? '例如：郵局、台新 Richart' : '例如：LINE Pay、悠遊卡'}
              onChange={(event) => { setName(event.target.value); setError(''); }}
            />
          </EditorField>

          {type === 'credit' && (
            <>
              <EditorRow>
                <EditorField label="結帳日" htmlFor="statement-day" required>
                  {daySelect('statement-day', statementDay, setStatementDay)}
                </EditorField>
                <EditorField label="繳款截止日" htmlFor="due-day" required>
                  {daySelect('due-day', dueDay, setDueDay)}
                </EditorField>
              </EditorRow>
              <p className={formStyles.hint}>
                {statementDay && dueDay
                  ? `${dueExample(statementDay, dueDay)}。遇到小月沒有該日期時，自動算到月底。`
                  : '帳單上寫的「結帳日」與「繳款截止日」，設定後會自動算出每期金額並在截止前 7 天提醒。'}
              </p>
            </>
          )}

          <EditorField label="備註" htmlFor="account-note">
            <input
              id="account-note"
              className={formStyles.control}
              maxLength={60}
              value={note}
              disabled={busy || !canEdit}
              placeholder="選填，例如：自動扣繳、回饋 3%"
              onChange={(event) => setNote(event.target.value)}
            />
          </EditorField>

          {error && <p className={formStyles.error} role="alert">{error}</p>}

          <div className={formStyles.actions}>
            {account && (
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
              {busy ? '儲存中…' : account ? '儲存變更' : '新增帳戶'}
            </button>
          </div>
        </form>
      )} />
    </Modal>
  );
}

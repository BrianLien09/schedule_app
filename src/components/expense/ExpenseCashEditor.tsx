'use client';

import { useState, type FormEvent } from 'react';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField } from '@/components/shared/EditorForm';
import formStyles from '@/components/shared/EditorForm.module.css';

interface ExpenseCashEditorProps {
  /** 目前算出來的現金餘額，預先填進欄位 */
  balance: number;
  canEdit: boolean;
  onSave: (target: number) => Promise<void>;
  onClose: () => void;
}

/**
 * 調整現金餘額
 *
 * 現金最容易跟記錄對不上（忘了記的零錢、撿到的錢），
 * 數一下錢包填進來就好，系統反推基準，之後的現金收支、提款會從這個數字繼續加減。
 */
export default function ExpenseCashEditor({ balance, canEdit, onSave, onClose }: ExpenseCashEditorProps) {
  // ========== 表單狀態 ==========
  const [text, setText] = useState(String(balance));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // ========== 送出 ==========
  const submit = async (event: FormEvent<HTMLFormElement>, close: () => void): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    const target = Number(text);
    if (text.trim() === '' || !Number.isInteger(target)) {
      setError('請輸入整數金額');
      return;
    }
    if (Math.abs(target) > 100_000_000) {
      setError('金額太大了，確認一下有沒有多按幾個 0');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave(target);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="調整現金餘額" maxWidth="420px">
      <ModalContent render={(requestClose) => (
        <form className={formStyles.form} onSubmit={(event) => { void submit(event, requestClose); }}>
          <EditorField
            label="錢包裡現在有多少錢"
            htmlFor="cash-balance"
            hint="數一下錢包填實際金額。之後用現金記的支出、ATM 提款會自動加減。"
          >
            <input
              id="cash-balance"
              className={formStyles.control}
              inputMode="numeric"
              value={text}
              disabled={busy || !canEdit}
              onChange={(event) => { setText(event.target.value.replace(/[^\d-]/g, '')); setError(''); }}
            />
          </EditorField>

          {error && <p className={formStyles.error} role="alert">{error}</p>}

          <div className={formStyles.actions}>
            <button type="submit" className={`${formStyles.btn} ${formStyles.btnSave}`} disabled={busy || !canEdit}>
              {busy ? '儲存中…' : '儲存'}
            </button>
          </div>
        </form>
      )} />
    </Modal>
  );
}

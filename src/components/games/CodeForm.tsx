'use client';

import { useState, type FormEvent } from 'react';
import type { GameCodeInput } from '@/data/gameCodes';
import { EditorField, EditorToggle } from '@/components/shared/EditorForm';
import { CloseIcon, PlusIcon } from '@/components/shared/Icons';
import form from '@/components/shared/EditorForm.module.css';
import type { PastedCode } from '@/utils/smartPaste';
import { codeKey } from '@/utils/gameCodes';
import styles from './Dialogs.module.css';

interface CodeRow extends PastedCode {
  /** 列表用的 key，不能用碼本身，不然打字時整列會重新掛載 */
  rowId: number;
}

interface CodeFormProps {
  gameId: string;
  initialCodes: PastedCode[];
  initialNote?: string;
  initialInvalid?: boolean;
  /** 編輯單一兌換碼：碼不能改，也不能加列 */
  editing?: boolean;
  onSave: (codes: GameCodeInput[]) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => void;
}

export default function CodeForm({ gameId, initialCodes, initialNote = '', initialInvalid = false, editing = false, onSave, onCancel, onDelete }: CodeFormProps) {
  const [rows, setRows] = useState<CodeRow[]>(() => (
    (initialCodes.length > 0 ? initialCodes : [{ code: '', expiresOn: '' }]).map((item, rowId) => ({ ...item, rowId }))
  ));
  const [note, setNote] = useState(initialNote);
  const [invalid, setInvalid] = useState(initialInvalid);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const updateRow = (rowId: number, updates: Partial<PastedCode>): void => {
    setRows((current) => current.map((row) => (row.rowId === rowId ? { ...row, ...updates } : row)));
  };

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    // 同一次貼上可能有重複的碼，只留第一組
    const unique = new Map(rows.filter((row) => row.code.trim()).reverse().map((row) => [codeKey(row.code), row]));
    if (unique.size === 0) {
      setError('請填寫兌換碼');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave([...unique.values()].reverse().map((row) => ({
        gameId, code: row.code.trim(), expiresOn: row.expiresOn, note: note.trim(), invalid,
      })));
    } catch {
      setError('儲存失敗，請確認網路後再試一次');
      setSaving(false);
    }
  };

  return (
    <form className={form.form} onSubmit={(event) => void handleSubmit(event)}>
      <EditorField label="兌換碼與期限" required hint="不知道期限可以留空，會顯示「期限未知」">
        <ul className={styles.codeRows}>
          {rows.map((row, index) => (
            <li key={row.rowId} className={styles.codeRow}>
              <input
                className={form.control}
                value={row.code}
                readOnly={editing}
                onChange={(event) => updateRow(row.rowId, { code: event.target.value })}
                placeholder="例如 QVPVWPWX"
                aria-label={`第 ${index + 1} 組兌換碼`}
              />
              <input
                type="date"
                className={form.control}
                value={row.expiresOn}
                onChange={(event) => updateRow(row.rowId, { expiresOn: event.target.value })}
                aria-label={`第 ${index + 1} 組的期限`}
              />
              {rows.length > 1 && (
                <button
                  type="button"
                  className={styles.removeRow}
                  aria-label={`移除第 ${index + 1} 組`}
                  onClick={() => setRows((current) => current.filter((item) => item.rowId !== row.rowId))}
                >
                  <CloseIcon size={18} />
                </button>
              )}
            </li>
          ))}
        </ul>
        {!editing && (
          <button
            type="button"
            className={form.inlineButton}
            onClick={() => setRows((current) => [...current, { code: '', expiresOn: '', rowId: Math.max(...current.map((row) => row.rowId)) + 1 }])}
          >
            <PlusIcon size={16} /> 再加一組
          </button>
        )}
      </EditorField>

      <EditorField label="備註" htmlFor="code-note">
        <input id="code-note" className={form.control} value={note} onChange={(event) => setNote(event.target.value)} placeholder="例如：週年慶補給" />
      </EditorField>

      <EditorToggle checked={invalid} onChange={setInvalid} label="標註為失效" hint="會移到「已失效」，隨時可以改回來" />

      {error && <p className={form.error} role="alert">{error}</p>}
      <div className={form.actions}>
        {onDelete && <button type="button" className={`${form.btn} ${form.btnDanger}`} disabled={saving} onClick={onDelete}>刪除</button>}
        <button type="button" className={`${form.btn} ${form.btnCancel}`} disabled={saving} onClick={onCancel}>取消</button>
        <button type="submit" className={`${form.btn} ${form.btnSave}`} disabled={saving}>{saving ? '儲存中…' : '儲存'}</button>
      </div>
    </form>
  );
}

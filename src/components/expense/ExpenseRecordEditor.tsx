'use client';

import type { ExpenseAccount, ExpenseRecord, ExpenseRecordInput, ExpenseSettings } from '@/data/expenses';
import Modal, { ModalContent } from '@/components/shared/Modal';
import ExpenseRecordForm from './ExpenseRecordForm';
import formStyles from '@/components/shared/EditorForm.module.css';

interface ExpenseRecordEditorProps {
  record: ExpenseRecord;
  accounts: ExpenseAccount[];
  settings: ExpenseSettings;
  canEdit: boolean;
  onSave: (id: string, input: ExpenseRecordInput) => Promise<void>;
  /** 回傳 false 代表使用者在確認框按了取消 */
  onDelete: (record: ExpenseRecord) => Promise<boolean>;
  onClose: () => void;
}

/** 點列表上的一筆紀錄打開；欄位跟快速記帳同一份表單，操作習慣一致 */
export default function ExpenseRecordEditor({ record, accounts, settings, canEdit, onSave, onDelete, onClose }: ExpenseRecordEditorProps) {
  return (
    <Modal isOpen onClose={onClose} title="編輯紀錄" maxWidth="560px">
      <ModalContent render={(requestClose) => (
        <ExpenseRecordForm
          accounts={accounts}
          settings={settings}
          initial={record}
          submitLabel="儲存變更"
          disabled={!canEdit}
          onSubmit={async (input) => {
            await onSave(record.id, input);
            requestClose();
          }}
          extraAction={(
            <button
              type="button"
              className={`${formStyles.btn} ${formStyles.btnDanger}`}
              disabled={!canEdit}
              onClick={() => {
                void onDelete(record).then((deleted) => { if (deleted) requestClose(); });
              }}
            >
              刪除
            </button>
          )}
        />
      )} />
    </Modal>
  );
}

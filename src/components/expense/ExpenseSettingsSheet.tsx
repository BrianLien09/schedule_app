'use client';

import { useState, type FormEvent } from 'react';
import { m } from 'motion/react';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField } from '@/components/shared/EditorForm';
import { ChevronRightIcon, TagIcon, WalletIcon } from '@/components/shared/Icons';
import { SPRING_SNAPPY } from '@/lib/motion';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './Ledger.module.css';

interface ExpenseSettingsSheetProps {
  budget: number;
  canEdit: boolean;
  onSaveBudget: (amount: number) => Promise<void>;
  onManageDefaults: () => void;
  onManageCategories: () => void;
  onClose: () => void;
}

/** 記帳設定：預算、預設金額、分類這些偶爾才改的東西集中在這裡，不佔分頁 */
export default function ExpenseSettingsSheet({
  budget,
  canEdit,
  onSaveBudget,
  onManageDefaults,
  onManageCategories,
  onClose,
}: ExpenseSettingsSheetProps) {
  // ========== 預算表單 ==========
  const [draft, setDraft] = useState(budget > 0 ? String(budget) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>, close: () => void): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSaveBudget(Number(draft || 0));
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  const links = [
    { key: 'defaults', title: '預設金額', text: '早餐、通勤這類固定花費，點分類就自動帶入', Icon: WalletIcon, onClick: onManageDefaults },
    { key: 'categories', title: '管理分類', text: '新增自己的分類，或把用不到的藏起來', Icon: TagIcon, onClick: onManageCategories },
  ];

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={onClose} title="記帳設定" maxWidth="480px">
      <ModalContent render={(requestClose) => (
        <div className={styles.settings}>
          <form className={formStyles.form} onSubmit={(event) => { void submit(event, requestClose); }}>
            <EditorField label="每月預算" htmlFor="monthly-budget" hint="留空就是不設定；用到 80% 時會變色提醒">
              <input
                id="monthly-budget"
                className={formStyles.control}
                inputMode="numeric"
                placeholder="例如 8000"
                value={draft}
                disabled={!canEdit || busy}
                onChange={(event) => setDraft(event.target.value.replace(/[^0-9]/g, '').slice(0, 8))}
              />
            </EditorField>
            {error && <p className={formStyles.error} role="alert">{error}</p>}
            <button
              type="submit"
              className={`${formStyles.btn} ${formStyles.btnSave}`}
              disabled={!canEdit || busy || Number(draft || 0) === budget}
            >
              {busy ? '儲存中…' : '儲存預算'}
            </button>
          </form>

          <div className={styles.settingLinks}>
            {links.map(({ key, title, text, Icon, onClick }) => (
              <m.button
                key={key}
                type="button"
                className={styles.settingLink}
                whileTap={{ scale: 0.98 }}
                transition={SPRING_SNAPPY}
                onClick={onClick}
              >
                <Icon size={20} />
                <span>
                  <strong>{title}</strong>
                  <small>{text}</small>
                </span>
                <ChevronRightIcon size={18} />
              </m.button>
            ))}
          </div>
        </div>
      )} />
    </Modal>
  );
}

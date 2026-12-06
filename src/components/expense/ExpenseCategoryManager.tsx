'use client';

import { useState, type CSSProperties, type FormEvent } from 'react';
import {
  CATEGORY_COLOR_CHOICES,
  CATEGORY_ICON_CHOICES,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpenseIconKey,
  type ExpenseKind,
  type ExpenseSettings,
} from '@/data/expenses';
import Modal from '@/components/shared/Modal';
import { EditorField, EditorSegmented } from '@/components/shared/EditorForm';
import { PlusIcon, TrashIcon } from '@/components/shared/Icons';
import { canHideCategory, validateCustomCategoryName } from '@/utils/expenses';
import ExpenseCategoryIcon from './ExpenseCategoryIcon';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './Expense.module.css';

type ColorStyle = CSSProperties & Record<'--cat-color', string>;

const KIND_OPTIONS: { value: ExpenseKind; label: string }[] = [
  { value: 'expense', label: '支出分類' },
  { value: 'income', label: '收入分類' },
];

interface ExpenseCategoryManagerProps {
  settings: ExpenseSettings;
  canEdit: boolean;
  onSave: (patch: Partial<ExpenseSettings>) => Promise<void>;
  /** 回傳 false 代表使用者在確認框取消 */
  onConfirmDelete: (category: ExpenseCategory) => Promise<boolean>;
  onClose: () => void;
}

/**
 * 分類管理：隱藏用不到的內建分類、新增自己的分類
 *
 * 內建分類只能隱藏不能刪，舊紀錄才不會失去分類；自訂分類可以刪，刪掉後舊紀錄顯示成「其他」。
 * 每個切換都直接存檔（樂觀更新交給 Firestore 的即時訂閱），不用再按一次儲存。
 */
export default function ExpenseCategoryManager({ settings, canEdit, onSave, onConfirmDelete, onClose }: ExpenseCategoryManagerProps) {
  // ========== 狀態 ==========
  const [kind, setKind] = useState<ExpenseKind>('expense');
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<ExpenseIconKey>('other');
  const [color, setColor] = useState(CATEGORY_COLOR_CHOICES[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const categories = [...EXPENSE_CATEGORIES, ...settings.customCategories].filter((category) => category.kind === kind);
  const isCustom = (category: ExpenseCategory): boolean => settings.customCategories.some((item) => item.id === category.id);

  // ========== 存檔共用流程 ==========
  const run = async (task: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  // ========== 事件處理 ==========
  const toggleHidden = (category: ExpenseCategory): void => {
    const hidden = settings.hiddenCategoryIds.includes(category.id);
    if (!hidden && !canHideCategory(settings, category)) {
      setError(`至少要留一個${kind === 'expense' ? '支出' : '收入'}分類`);
      return;
    }
    void run(() => onSave({
      hiddenCategoryIds: hidden
        ? settings.hiddenCategoryIds.filter((id) => id !== category.id)
        : [...settings.hiddenCategoryIds, category.id],
    }));
  };

  const remove = (category: ExpenseCategory): void => {
    void run(async () => {
      if (!await onConfirmDelete(category)) return;
      await onSave({
        customCategories: settings.customCategories.filter((item) => item.id !== category.id),
        hiddenCategoryIds: settings.hiddenCategoryIds.filter((id) => id !== category.id),
      });
    });
  };

  const add = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const failure = validateCustomCategoryName(name, settings, kind);
    if (failure) {
      setError(failure);
      return;
    }
    const category: ExpenseCategory = { id: `custom-${crypto.randomUUID()}`, name: name.trim(), kind, icon, color };
    void run(async () => {
      await onSave({ customCategories: [...settings.customCategories, category] });
      setName('');
    });
  };

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={onClose} title="管理分類" maxWidth="560px">
      <div className={formStyles.form}>
        <EditorSegmented value={kind} options={KIND_OPTIONS} ariaLabel="分類種類" onChange={(value) => { setKind(value); setError(''); }} />

        <p className={formStyles.hint}>點一下可以隱藏或顯示。隱藏的分類不會出現在記帳按鈕上，但舊紀錄照樣保留。</p>

        <div key={kind} className={styles.manageGrid}>
          {categories.map((category, index) => {
            const hidden = settings.hiddenCategoryIds.includes(category.id);
            const style: ColorStyle = { '--cat-color': category.color, animationDelay: `${Math.min(index, 12) * 18}ms` };
            return (
              <div key={category.id} className={`${styles.manageItem} ${hidden ? styles.manageItemHidden : ''}`} style={style}>
                <button
                  type="button"
                  className={styles.manageToggle}
                  aria-pressed={!hidden}
                  disabled={busy || !canEdit}
                  onClick={() => toggleHidden(category)}
                >
                  <span className={styles.categoryIcon}><ExpenseCategoryIcon icon={category.icon} size={16} /></span>
                  <span className={styles.manageText}>
                    <span className={styles.manageName}>{category.name}</span>
                    <span className={styles.manageState}>{hidden ? '已隱藏' : '顯示中'}</span>
                  </span>
                </button>
                {isCustom(category) && (
                  <button
                    type="button"
                    className={styles.manageDelete}
                    aria-label={`刪除「${category.name}」`}
                    disabled={busy || !canEdit}
                    onClick={() => remove(category)}
                  >
                    <TrashIcon size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* 新增自訂分類：名稱、圖示、顏色，旁邊有即時預覽 */}
        <form className={formStyles.sectionCard} onSubmit={add}>
          <div className={formStyles.sectionHeader}>
            <span>新增{kind === 'expense' ? '支出' : '收入'}分類</span>
            <span className={styles.previewChip} style={{ '--cat-color': color } as ColorStyle}>
              <span className={styles.categoryIcon}><ExpenseCategoryIcon icon={icon} size={16} /></span>
              {name.trim() || '預覽'}
            </span>
          </div>

          <EditorField label="名稱" htmlFor="category-name">
            <input
              id="category-name"
              className={formStyles.control}
              maxLength={6}
              placeholder={kind === 'expense' ? '例如：寵物、健身' : '例如：家教、二手拍賣'}
              value={name}
              disabled={busy || !canEdit}
              onChange={(event) => { setName(event.target.value); setError(''); }}
            />
          </EditorField>

          <EditorField label="圖示">
            <div className={styles.iconChoices} role="group" aria-label="圖示">
              {CATEGORY_ICON_CHOICES.map((choice, index) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={choice === icon}
                  aria-label={`第 ${index + 1} 個圖示`}
                  className={`${styles.iconChoice} ${choice === icon ? styles.iconChoiceActive : ''}`}
                  style={{ '--cat-color': color } as ColorStyle}
                  onClick={() => setIcon(choice)}
                >
                  <ExpenseCategoryIcon icon={choice} size={18} />
                </button>
              ))}
            </div>
          </EditorField>

          <EditorField label="顏色">
            <div className={styles.colorChoices} role="group" aria-label="顏色">
              {CATEGORY_COLOR_CHOICES.map((choice, index) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={choice === color}
                  aria-label={`第 ${index + 1} 種顏色`}
                  className={`${styles.colorChoice} ${choice === color ? styles.colorChoiceActive : ''}`}
                  style={{ backgroundColor: choice }}
                  onClick={() => setColor(choice)}
                />
              ))}
            </div>
          </EditorField>

          {error && <p className={formStyles.error} role="alert">{error}</p>}

          <button type="submit" className={`${formStyles.btn} ${formStyles.btnSave} ${styles.addCategoryButton}`} disabled={busy || !canEdit}>
            <PlusIcon size={16} />新增分類
          </button>
        </form>
      </div>
    </Modal>
  );
}

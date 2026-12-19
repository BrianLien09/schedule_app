'use client';

import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { StockWatchGroup } from '@/data/expenses';
import Modal, { ModalContent } from '@/components/shared/Modal';
import { EditorField } from '@/components/shared/EditorForm';
import { ChevronDownIcon, PlusIcon, TrashIcon } from '@/components/shared/Icons';
import { validateGroupName } from '@/utils/stocks';
import { listItem, SPRING_SOFT } from '@/lib/motion';
import formStyles from '@/components/shared/EditorForm.module.css';
import styles from './StockPortfolio.module.css';

interface StockWatchGroupManagerProps {
  groups: StockWatchGroup[];
  /** 每個群組裡有幾檔，刪除前提醒會搬到未分組 */
  counts: Map<string, number>;
  canEdit: boolean;
  /** 存整份群組陣列；被刪掉的群組 id 另外給，讓呼叫端把裡面的股票搬到未分組 */
  onSave: (groups: StockWatchGroup[], removedIds: string[]) => Promise<void>;
  onClose: () => void;
}

/** 常見的台股分類，一鍵建立，不用自己打字 */
const PRESET_NAMES = ['金融股', 'ETF', '高股息', '電子股', '債券', '傳產'];

/**
 * 管理關注清單的群組：新增、改名、調整順序、刪除
 *
 * 先在彈窗裡改草稿，按儲存才一次寫回；中途關掉就什麼都不會變，
 * 不會改到一半留下奇怪的狀態。
 */
export default function StockWatchGroupManager({ groups, counts, canEdit, onSave, onClose }: StockWatchGroupManagerProps) {
  // ========== 草稿狀態 ==========
  const [draft, setDraft] = useState<StockWatchGroup[]>(groups);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const removedIds = groups.filter((group) => !draft.some((item) => item.id === group.id)).map((group) => group.id);
  const movedCount = removedIds.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0);

  // ========== 編輯草稿 ==========
  const addGroup = (name: string): void => {
    const failure = validateGroupName(name, draft);
    if (failure) {
      setError(failure);
      return;
    }
    setDraft((list) => [...list, { id: crypto.randomUUID(), name: name.trim() }]);
    setNewName('');
    setError('');
  };

  const rename = (id: string, name: string): void => {
    setDraft((list) => list.map((group) => (group.id === id ? { ...group, name } : group)));
    setError('');
  };

  // 上下移動：跟相鄰的一組交換位置
  const move = (index: number, offset: -1 | 1): void => {
    setDraft((list) => {
      const next = [...list];
      const target = index + offset;
      if (target < 0 || target >= next.length) return list;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  // ========== 儲存 ==========
  const save = async (close: () => void): Promise<void> => {
    if (busy) return;
    for (const group of draft) {
      const failure = validateGroupName(group.name, draft, group.id);
      if (failure) {
        setError(failure);
        return;
      }
    }
    setBusy(true);
    try {
      await onSave(draft.map((group) => ({ ...group, name: group.name.trim() })), removedIds);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗，請再試一次');
    } finally {
      setBusy(false);
    }
  };

  const presets = PRESET_NAMES.filter((name) => !draft.some((group) => group.name === name));

  // ========== 畫面 ==========
  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="管理關注群組" maxWidth="480px">
      <ModalContent render={(requestClose) => (
        <div className={formStyles.form}>
          {draft.length === 0 ? (
            <p className={formStyles.hint}>還沒有群組。下面挑一個常用的，或自己取名字。</p>
          ) : (
            <ul className={styles.groupList}>
              <AnimatePresence initial={false}>
                {draft.map((group, index) => (
                  <m.li
                    key={group.id}
                    layout
                    className={styles.groupRow}
                    variants={listItem}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    transition={SPRING_SOFT}
                  >
                    <input
                      className={formStyles.control}
                      value={group.name}
                      maxLength={10}
                      aria-label={`第 ${index + 1} 個群組名稱`}
                      disabled={busy || !canEdit}
                      onChange={(event) => rename(group.id, event.target.value)}
                    />
                    <span className={styles.groupCount}>{counts.get(group.id) ?? 0} 檔</span>
                    <button
                      type="button"
                      className={styles.iconAction}
                      aria-label={`${group.name} 往上移`}
                      disabled={busy || index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <span className={styles.flip}><ChevronDownIcon size={18} /></span>
                    </button>
                    <button
                      type="button"
                      className={styles.iconAction}
                      aria-label={`${group.name} 往下移`}
                      disabled={busy || index === draft.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ChevronDownIcon size={18} />
                    </button>
                    <button
                      type="button"
                      className={`${styles.iconAction} ${styles.iconDanger}`}
                      aria-label={`刪除 ${group.name}`}
                      disabled={busy || !canEdit}
                      onClick={() => setDraft((list) => list.filter((item) => item.id !== group.id))}
                    >
                      <TrashIcon size={18} />
                    </button>
                  </m.li>
                ))}
              </AnimatePresence>
            </ul>
          )}

          <EditorField label="新增群組" htmlFor="group-new">
            <div className={styles.groupAdd}>
              <input
                id="group-new"
                className={formStyles.control}
                value={newName}
                maxLength={10}
                placeholder="例如：想存的股票"
                disabled={busy || !canEdit}
                onChange={(event) => {
                  setNewName(event.target.value);
                  setError('');
                }}
                onKeyDown={(event) => {
                  // Enter 是新增這一組，不是送出整個彈窗
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addGroup(newName);
                  }
                }}
              />
              <button
                type="button"
                className={`${formStyles.btn} ${formStyles.btnSave}`}
                disabled={busy || !canEdit || !newName.trim()}
                onClick={() => addGroup(newName)}
              >
                新增
              </button>
            </div>
          </EditorField>

          {presets.length > 0 && (
            <div className={styles.presets} role="group" aria-label="常用群組">
              {presets.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={styles.preset}
                  disabled={busy || !canEdit}
                  onClick={() => addGroup(name)}
                >
                  <PlusIcon size={14} />{name}
                </button>
              ))}
            </div>
          )}

          {movedCount > 0 && (
            <p className={formStyles.hint}>刪除的群組裡有 {movedCount} 檔股票，儲存後會搬到「未分組」，不會被刪掉。</p>
          )}
          {error && <p className={formStyles.error} role="alert">{error}</p>}

          <div className={formStyles.actions}>
            <button
              type="button"
              className={`${formStyles.btn} ${formStyles.btnSave}`}
              disabled={busy || !canEdit}
              onClick={() => { void save(requestClose); }}
            >
              {busy ? '儲存中…' : '儲存群組'}
            </button>
          </div>
        </div>
      )} />
    </Modal>
  );
}

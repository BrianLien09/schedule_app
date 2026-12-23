'use client';

import { useRef, type ComponentType, type ReactNode } from 'react';
import Modal, { ModalContent } from './Modal';
import styles from './ActionSheet.module.css';

export interface SheetAction {
  id: string;
  label: string;
  Icon: ComponentType<{ size?: number }>;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

interface ActionSheetProps {
  title: string;
  actions: SheetAction[];
  onClose: () => void;
  /** 操作按鈕上方的內容，例如這筆資料的摘要 */
  children?: ReactNode;
}

/**
 * 手機的操作選單：點一筆資料或「更多」，從底部滑出可以做的事。
 *
 * 把次要按鈕收進來，畫面上就不用每一列都排一串小按鈕，每個選項也有足夠的高度好按。
 */
export default function ActionSheet({ title, actions, onClose, children }: ActionSheetProps) {
  // 選到的動作等抽屜收完再執行：動作常常是再開一個彈窗，兩個同時動畫會疊在一起
  const pendingRef = useRef<(() => void) | null>(null);

  const handleClose = (): void => {
    onClose();
    pendingRef.current?.();
    pendingRef.current = null;
  };

  return (
    <Modal isOpen onClose={handleClose} title={title} maxWidth="420px">
      <ModalContent render={(requestClose) => (
        <div className={styles.body}>
          {children}

          <ul className={styles.actions}>
            {actions.map(({ id, label, Icon, onSelect, danger, disabled }) => (
              <li key={id}>
                <button
                  type="button"
                  className={`${styles.action} ${danger ? styles.danger : ''}`}
                  disabled={disabled}
                  onClick={() => {
                    pendingRef.current = onSelect;
                    requestClose();
                  }}
                >
                  <span className={styles.icon}><Icon size={18} /></span>
                  {label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )} />
    </Modal>
  );
}

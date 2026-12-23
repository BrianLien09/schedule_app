'use client';

import { useCallback, useState } from 'react';
import { useToast } from '@/context/ToastContext';
import Modal, { ModalContent } from '@/components/shared/Modal';
import Button from '@/components/shared/Button';
import { CopyIcon } from '@/components/shared/Icons';
import form from '@/components/shared/EditorForm.module.css';
import type { ImportPlan } from '@/utils/guideImport';
import { buildTaptapBookmarklet } from '@/utils/taptapBookmarklet';
import styles from './Dialogs.module.css';

// ========== 匯入前確認 ==========

interface ImportConfirmProps {
  gameName: string;
  plan: ImportPlan;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export function ImportConfirm({ gameName, plan, onConfirm, onClose }: ImportConfirmProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const total = plan.toCreate.length + plan.toEnrich.length;

  const confirm = async (): Promise<void> => {
    setSaving(true);
    setError('');
    try {
      await onConfirm();
    } catch {
      setError('匯入失敗，請確認網路後再試一次');
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`匯入到${gameName}`} maxWidth="520px">
      <ModalContent
        render={(requestClose) => (
          <div className={`${styles.scroll} ${styles.stack}`}>
            <dl className={styles.counts}>
              <div><dt>新增</dt><dd>{plan.toCreate.length}</dd></div>
              <div><dt>補上缺少的資料</dt><dd>{plan.toEnrich.length}</dd></div>
              <div><dt>已經有了</dt><dd>{plan.skipped}</dd></div>
            </dl>
            <p>只會存標題、連結、封面網址、角色屬性和共鳴碼，內文請到原文閱讀。原本自己填的標題和共鳴碼不會被覆蓋。</p>
            {error && <p className={form.error} role="alert">{error}</p>}
            <div className={form.actions}>
              <button type="button" className={`${form.btn} ${form.btnCancel}`} disabled={saving} onClick={requestClose}>取消</button>
              <button type="button" className={`${form.btn} ${form.btnSave}`} disabled={saving || total === 0} onClick={() => void confirm()}>
                {saving ? '匯入中…' : total === 0 ? '沒有新攻略' : `匯入 ${total} 篇`}
              </button>
            </div>
          </div>
        )}
      />
    </Modal>
  );
}

// ========== 書籤小工具教學 ==========

const COLLECTIONS = [
  { label: '角色養成攻略', url: 'https://www.taptap.cn/user/8268254/collections/821801145092541969' },
  { label: '角色狂想攻略', url: 'https://www.taptap.cn/user/8268254/collections/838317180079574262' },
];

export function TaptapGuideDialog({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();

  // React 會擋掉 href 裡的 javascript:，書籤又一定要這種網址，所以掛載後才直接寫進 DOM
  const attachBookmarklet = useCallback((element: HTMLAnchorElement | null) => {
    element?.setAttribute('href', buildTaptapBookmarklet());
  }, []);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(buildTaptapBookmarklet());
      toast.success('已複製，新增書籤時貼到網址欄');
    } catch {
      toast.error('複製失敗，請改用拖曳的方式');
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="從 TapTap 更新攻略" maxWidth="620px">
      <ModalContent
        render={() => (
          <div className={`${styles.scroll} ${styles.stack}`}>
            <p>TapTap 不允許程式自動抓取，所以用書籤把你正在看的合集整理成一份清單。書籤只要加一次。</p>
            <ol className={styles.steps}>
              <li>
                把這個按鈕拖到瀏覽器的書籤列：
                <br />
                <a ref={attachBookmarklet} className={styles.bookmarklet} onClick={(event) => event.preventDefault()}>整理攻略合集</a>
                <Button variant="ghost" onClick={() => void copy()}><CopyIcon size={18} /> 改用複製</Button>
              </li>
              <li>
                打開合集頁：
                <span className={styles.links}>
                  {COLLECTIONS.map((item) => <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer">{item.label}</a>)}
                </span>
              </li>
              <li>點一下書籤，它會順便讀最新 12 篇的共鳴碼，等右下角整理完再按「複製」。</li>
              <li>回到這裡按「貼上剪貼簿」，已經有的攻略會自動略過。</li>
            </ol>
          </div>
        )}
      />
    </Modal>
  );
}

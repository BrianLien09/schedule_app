'use client';

import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { RemoteCodeList } from '@/data/gameCodes';
import type { GameProfile } from '@/data/gameProfiles';
import { useToast } from '@/context/ToastContext';
import { useFitText } from '@/hooks/useFitText';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import type { RemoteState } from '@/hooks/useRemoteList';
import { BanIcon, CheckIcon, ChevronDownIcon, CopyIcon, ExternalLinkIcon, PencilIcon, PlusIcon, RefreshIcon, RestoreIcon } from '@/components/shared/Icons';
import { EASE_OUT, SPRING_SOFT, listItem, staggerContainer } from '@/lib/motion';
import { deadlineLabel, shortDate, type CodeView } from '@/utils/gameCodes';
import styles from './CodeTickets.module.css';

interface CodeTicketsProps {
  gameId: string;
  profile: GameProfile;
  codes: CodeView[];
  /** 有自動來源的遊戲才有；null 代表只能手動新增 */
  remote: RemoteState<RemoteCodeList> | null;
  canEdit: boolean;
  onRetry: () => void;
  onAdd: () => void;
  onEdit: (code: CodeView) => void;
  /** 標註失效；invalid 傳 false 恢復可用 */
  onMark: (code: CodeView, invalid: boolean) => Promise<void>;
}

/** 兌換碼本體，太長時自動縮小字級維持一行 */
function CodeText({ code }: { code: string }) {
  const ref = useFitText<HTMLElement>(code);
  return <strong ref={ref} className={styles.code}>{code}</strong>;
}

/** 兌換碼票券區：每組碼是一張票，複製後票根會撕開，代表自己已經拿去兌換 */
export default function CodeTickets({ gameId, profile, codes, remote, canEdit, onRetry, onAdd, onEdit, onMark }: CodeTicketsProps) {
  const { toast } = useToast();
  // 是否兌換過是每個人自己的狀態，兌換碼卻是全家共用，所以只記在這台裝置
  const [redeemed, setRedeemed] = useLocalStorage<string[]>('schedule-app:redeemed-codes', []);
  const [showExpired, setShowExpired] = useState(false);
  const [markingKey, setMarkingKey] = useState('');

  const available = codes.filter((code) => code.status !== 'expired');
  const expired = codes.filter((code) => code.status === 'expired');
  const redeemedKey = (code: CodeView): string => `${gameId}/${code.key}`;

  // ========== 操作 ==========

  const copy = async (view: CodeView): Promise<void> => {
    try {
      await navigator.clipboard.writeText(view.code);
      toast.success(`已複製 ${view.code}`);
      setRedeemed((current) => [...new Set([...current, redeemedKey(view)])]);
    } catch {
      toast.error('複製失敗，請長按兌換碼自行複製');
    }
  };

  const restore = (view: CodeView): void => {
    setRedeemed((current) => current.filter((key) => key !== redeemedKey(view)));
  };

  // 儲存期間先鎖住按鈕，連點才不會建立兩筆同樣的標註
  const mark = async (view: CodeView, invalid: boolean): Promise<void> => {
    setMarkingKey(view.key);
    await onMark(view, invalid);
    setMarkingKey('');
  };

  // ========== 畫面 ==========

  const renderTicket = (view: CodeView) => {
    const torn = redeemed.includes(redeemedKey(view));
    const isExpired = view.status === 'expired';
    return (
      <m.li key={view.key} layout variants={listItem} className={`${styles.ticket} ${isExpired ? styles.ticketExpired : ''}`}>
        <div className={styles.ticketBody}>
          <span className={`${styles.deadline} ${view.status === 'soon' ? styles.deadlineSoon : ''}`}>{deadlineLabel(view)}</span>
          <CodeText code={view.code} />
          <div className={styles.footer}>
            <span className={styles.meta}>
              {view.note && <span className={styles.note}>{view.note}</span>}
              {view.confirmedOn && (
                <span className={styles.confirmed}>{view.note && '・'}{shortDate(view.confirmedOn)} 確認有效</span>
              )}
              {!view.note && !view.confirmedOn && (view.fromRemote ? '獎勵未註明' : '手動新增')}
            </span>
            {/* 期限已過的票會自動歸類，不需要再標註；手動標註的才能恢復 */}
            {canEdit && (!isExpired || (view.invalid && view.manual)) && (
              <button
                type="button"
                className={styles.mark}
                aria-label={`${view.code} ${isExpired ? '恢復可用' : '標註已失效'}`}
                title={isExpired ? '恢復可用' : '標註已失效'}
                disabled={markingKey !== ''}
                onClick={() => void mark(view, !isExpired)}
              >
                {isExpired ? <RestoreIcon size={18} /> : <BanIcon size={18} />}
              </button>
            )}
          </div>
          {canEdit && (
            <button type="button" className={styles.edit} aria-label={`編輯 ${view.code}`} onClick={() => onEdit(view)}>
              <PencilIcon size={16} />
            </button>
          )}
        </div>

        <div className={styles.stubSlot}>
          <AnimatePresence initial={false}>
            {torn ? (
              <m.button
                key="torn"
                type="button"
                className={styles.stamp}
                title="點一下還原票根"
                aria-label={`${view.code} 已複製，點一下還原`}
                initial={{ opacity: 0, scale: 1.25, rotate: -18 }}
                animate={{ opacity: 1, scale: 1, rotate: -9 }}
                exit={{ opacity: 0 }}
                transition={{ ...SPRING_SOFT, delay: 0.16 }}
                onClick={() => restore(view)}
              >
                <CheckIcon size={16} />
                <span className={styles.stubText}>已複製</span>
              </m.button>
            ) : (
              <m.button
                key="stub"
                type="button"
                className={styles.stub}
                aria-label={`複製 ${view.code}`}
                whileHover={isExpired ? undefined : { x: 3, rotate: 1.5 }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
                exit={{ opacity: 0, x: 36, y: 54, rotate: 24, transition: { duration: 0.42, ease: [0.4, 0, 0.7, 1] } }}
                transition={EASE_OUT}
                onClick={() => void copy(view)}
              >
                <CopyIcon size={20} />
                <span className={styles.stubText}>複製</span>
              </m.button>
            )}
          </AnimatePresence>
        </div>
      </m.li>
    );
  };

  return (
    <section className={styles.section} aria-labelledby="codes-heading">
      <header className={styles.header}>
        <div>
          <h2 id="codes-heading" className={styles.heading}>兌換碼</h2>
          <p className={styles.source}>
            {remote?.list ? (
              <>
                <a href={remote.list.sourceUrl} target="_blank" rel="noopener noreferrer">
                  {profile.codeSourceLabel} <ExternalLinkIcon size={14} />
                </a>
                {remote.list.lastTestedOn && `，板友 ${shortDate(remote.list.lastTestedOn)} 全部實測`}
                {profile.codeSourceNote && `，${profile.codeSourceNote}`}
              </>
            ) : remote?.status === 'loading' ? `正在讀取${profile.codeSourceLabel}…` : '手動整理的兌換碼'}
          </p>
        </div>
        <div className={styles.headerActions}>
          {remote && (
            <button type="button" className={styles.iconButton} aria-label="重新讀取兌換碼" disabled={remote.status === 'loading'} onClick={onRetry}>
              <RefreshIcon size={18} className={remote.status === 'loading' ? styles.spinning : ''} />
            </button>
          )}
          {canEdit && (
            <button type="button" className={styles.iconButton} aria-label="新增兌換碼" onClick={onAdd}>
              <PlusIcon size={20} />
            </button>
          )}
        </div>
      </header>

      {remote?.status === 'error' && (
        <p className={styles.warning} role="status">
          {remote.list
            ? `目前連不上${profile.codeSourceLabel}，先顯示 ${new Date(remote.list.fetchedAt).toLocaleString('zh-TW')} 的內容。`
            : '目前讀不到兌換碼，可以按右邊的重新整理再試一次。'}
        </p>
      )}

      {available.length > 0 ? (
        <m.ul key={gameId} className={styles.grid} variants={staggerContainer} initial="hidden" animate="show">
          {available.map(renderTicket)}
        </m.ul>
      ) : (
        remote?.status !== 'loading' && <p className={styles.empty}>目前沒有可用的兌換碼{canEdit && '，把碼貼到上面就能新增'}</p>
      )}

      {expired.length > 0 && (
        <div className={styles.expired}>
          <button type="button" className={styles.expiredToggle} aria-expanded={showExpired} onClick={() => setShowExpired((value) => !value)}>
            <m.span animate={{ rotate: showExpired ? 180 : 0 }} transition={EASE_OUT} className={styles.chevron}>
              <ChevronDownIcon size={18} />
            </m.span>
            已失效 {expired.length} 組
          </button>
          <AnimatePresence>
            {showExpired && (
              <m.ul className={styles.grid} variants={staggerContainer} initial="hidden" animate="show" exit={{ opacity: 0 }}>
                {expired.map(renderTicket)}
              </m.ul>
            )}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}

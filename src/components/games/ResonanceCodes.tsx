'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useToast } from '@/context/ToastContext';
import { CheckIcon, CopyIcon } from '@/components/shared/Icons';
import { SPRING_SNAPPY } from '@/lib/motion';
import type { GuideResonance } from '@/utils/resonance';
import styles from './ResonanceCodes.module.css';

/** 共鳴碼按鈕：每種擺法一顆，按下去就複製 */
export default function ResonanceCodes({ codes, borrowedFrom }: GuideResonance) {
  const { toast } = useToast();
  const [copied, setCopied] = useState('');

  // 打勾只是短暫回饋，過一下就變回複製圖示
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(''), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async (code: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      toast.success('已複製共鳴碼');
    } catch {
      toast.error('瀏覽器不允許複製，請到原文手動複製');
    }
  };

  if (codes.length === 0) return null;

  return (
    <div className={styles.codes}>
      {codes.map(({ label, code }) => {
        const done = copied === code;
        return (
          <m.button
            key={code}
            type="button"
            className={`${styles.code} ${done ? styles.done : ''}`}
            title={code}
            aria-label={`複製共鳴碼 ${label}`}
            whileTap={{ scale: 0.97 }}
            transition={SPRING_SNAPPY}
            onClick={() => void copy(code)}
          >
            <span className={styles.icon}>
              <AnimatePresence mode="wait" initial={false}>
                <m.span
                  key={done ? 'done' : 'copy'}
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.12 }}
                >
                  {done ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                </m.span>
              </AnimatePresence>
            </span>
            <span>{label || '複製共鳴碼'}</span>
          </m.button>
        );
      })}
      {borrowedFrom && <p className={styles.source}>共鳴碼取自「{borrowedFrom}」</p>}
    </div>
  );
}

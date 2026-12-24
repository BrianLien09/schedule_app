'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import Button from '@/components/shared/Button';
import { CheckIcon, ChevronLeftIcon } from '@/components/shared/Icons';
import { CHANGELOG_LINK } from '@/config/navigation';
import { EASE_OUT, SPRING_SOFT } from '@/lib/motion';
import type { AuthUser } from '@/services/authProfileCache';
import FeedbackForm from './FeedbackForm';
import FeedbackHistory from './FeedbackHistory';
import styles from './Feedback.module.css';

/** 回報頁：上面填寫，下面看處理進度 */
export default function FeedbackBoard({ user }: { user: AuthUser }) {
  const [isSent, setIsSent] = useState(false);
  const reporter = { name: user.displayName || '家庭成員', email: user.email ?? '' };

  const handleSent = (): void => {
    setIsSent(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className={styles.board}>
      <header className={styles.header}>
        <Link href={CHANGELOG_LINK.href} className={styles.back}>
          <ChevronLeftIcon size={16} />
          {CHANGELOG_LINK.label}
        </Link>
        <h1 className={styles.title}>問題回報與功能建議</h1>
        <p className={styles.subtitle}>照著步驟填寫就可以，寫得越具體，越快能修好。</p>
      </header>

      <section className={styles.panel}>
        <AnimatePresence mode="wait" initial={false}>
          {isSent ? (
            <m.div
              key="sent-view"
              className={styles.sent}
              role="status"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={EASE_OUT}
            >
              <m.span
                className={styles.sentIcon}
                initial={{ scale: 0.4 }}
                animate={{ scale: 1 }}
                transition={SPRING_SOFT}
              >
                <CheckIcon size={30} />
              </m.span>
              <h2>已收到你的回報，謝謝！</h2>
              <p>處理進度會顯示在下方，修好後狀態會變成「已處理」。</p>
              <Button variant="secondary" onClick={() => setIsSent(false)}>再回報一筆</Button>
            </m.div>
          ) : (
            <m.div key="form-view" exit={{ opacity: 0 }} transition={EASE_OUT}>
              <FeedbackForm reporter={reporter} onSent={handleSent} />
            </m.div>
          )}
        </AnimatePresence>
      </section>

      <FeedbackHistory />
    </div>
  );
}

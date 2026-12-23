'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { FINANCE_LINKS, SALARY_LINK, isFinancePath } from '@/config/navigation';
import { useBackToClose } from '@/hooks/useBackToClose';
import { useDismissOnOutside } from '@/hooks/useDismissOnOutside';
import { EASE_OUT, SPRING_SNAPPY } from '@/lib/motion';
import { BriefcaseIcon, CalendarIcon, GamepadIcon, SchoolIcon, WalletIcon } from '../shared/Icons';
import styles from './BottomNav.module.css';

interface NavEntry {
  href: string;
  label: string;
  Icon: ComponentType<{ size?: number }>;
  /** 首頁需要完全比對，避免所有路徑都被判定為啟用 */
  exact?: boolean;
}

const LEADING: NavEntry[] = [
  { href: '/', label: '首頁', Icon: CalendarIcon, exact: true },
  { href: '/schedule/school', label: '課表', Icon: SchoolIcon },
  { href: '/schedule/work', label: '班表', Icon: BriefcaseIcon },
  { href: SALARY_LINK.href, label: SALARY_LINK.shortLabel, Icon: SALARY_LINK.Icon },
];

const TRAILING: NavEntry[] = [
  { href: '/games', label: '遊戲', Icon: GamepadIcon },
];

/**
 * 手機底部導覽列
 *
 * 為什麼獨立於 Navbar：原本手機換頁需「開漢堡選單 → 展開子選單 → 點連結」三步，
 * 常用頁面改為一步直達；顯示與否完全交給 CSS 媒體查詢，避免 JS 判斷造成 SSR 首次渲染閃動。
 * 薪資常用所以獨立一格；記帳、資產、股票收成「財務」一格，點了從底部往上彈出選項，格子維持六個，每格才夠大好按。
 */
export default function BottomNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [financeOpen, setFinanceOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // ========== 財務選單開關 ==========
  useDismissOnOutside(wrapRef, financeOpen, () => setFinanceOpen(false));
  useBackToClose(financeOpen, () => setFinanceOpen(false));

  // 換頁後收起來
  useEffect(() => {
    const timer = window.setTimeout(() => setFinanceOpen(false), 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  // 未登入時各頁都只顯示登入提示，不需要導覽
  if (!user) return null;

  const renderEntry = ({ href, label, Icon, exact }: NavEntry) => {
    const isActive = exact ? pathname === href : pathname.startsWith(href);
    return (
      <Link
        key={href}
        href={href}
        className={`${styles.item} ${isActive ? styles.active : ''}`}
        aria-current={isActive ? 'page' : undefined}
      >
        <span className={styles.icon}>
          <Icon size={22} />
        </span>
        <span className={styles.label}>{label}</span>
      </Link>
    );
  };

  const financeActive = isFinancePath(pathname);

  // ========== 畫面 ==========
  return (
    <div ref={wrapRef} className={styles.wrap}>
      <AnimatePresence>
        {financeOpen && (
          <m.div
            key="finance-menu"
            className={styles.sheet}
            role="menu"
            aria-label="財務"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12, transition: { duration: 0.15 } }}
            transition={EASE_OUT}
          >
            {FINANCE_LINKS.map(({ href, shortLabel, description, Icon }, index) => {
              const active = pathname.startsWith(href);
              return (
                <m.div
                  key={href}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...EASE_OUT, delay: 0.04 * index }}
                  whileTap={{ scale: 0.96 }}
                >
                  <Link
                    href={href}
                    role="menuitem"
                    className={`${styles.sheetItem} ${active ? styles.sheetItemActive : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setFinanceOpen(false)}
                  >
                    <span className={styles.sheetIcon}><Icon size={22} /></span>
                    <strong>{shortLabel}</strong>
                    <span>{description}</span>
                  </Link>
                </m.div>
              );
            })}
          </m.div>
        )}
      </AnimatePresence>

      <nav className={styles.bottomNav} aria-label="主要導覽">
        {LEADING.map(renderEntry)}

        <button
          type="button"
          className={`${styles.item} ${financeActive || financeOpen ? styles.active : ''}`}
          aria-haspopup="menu"
          aria-expanded={financeOpen}
          onClick={() => setFinanceOpen((open) => !open)}
        >
          <m.span
            className={styles.icon}
            animate={{ rotate: financeOpen ? -8 : 0, scale: financeOpen ? 1.08 : 1 }}
            transition={SPRING_SNAPPY}
          >
            <WalletIcon size={22} />
          </m.span>
          <span className={styles.label}>財務</span>
        </button>

        {TRAILING.map(renderEntry)}
      </nav>
    </div>
  );
}

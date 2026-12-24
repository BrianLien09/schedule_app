'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition, type ComponentType } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { SchoolIcon, BriefcaseIcon, GamepadIcon, ChevronDownIcon, WalletIcon } from '../shared/Icons';
import { FINANCE_LINKS, SALARY_LINK, isFinancePath } from '@/config/navigation';
import { useDismissOnOutside } from '@/hooks/useDismissOnOutside';
import { EASE_OUT, SPRING_SNAPPY } from '@/lib/motion';
import styles from './GlassRadioNav.module.css';

interface FlatItem {
  id: string;
  href: string;
  label: string;
  Icon?: ComponentType<{ size?: number }>;
  isActive: (path: string) => boolean;
}

/** 財務群組在滑塊上的位置（第幾格），點下拉選單裡的頁面時滑塊先移到這裡 */
const FINANCE_POSITION = 4;

/** 滑鼠移開後多久才收起下拉選單：留一點緩衝，斜著移進選單時不會半路關掉 */
const HOVER_CLOSE_DELAY = 160;

const FLAT_ITEMS: FlatItem[] = [
  { id: 'overview', href: '/', label: '總覽', isActive: (path) => path === '/' || path === '/schedule/overview' },
  { id: 'school', href: '/schedule/school', label: '學校課表', Icon: SchoolIcon, isActive: (path) => path.startsWith('/schedule/school') },
  { id: 'work', href: '/schedule/work', label: '行程月曆', Icon: BriefcaseIcon, isActive: (path) => path.startsWith('/schedule/work') },
  { id: 'salary', href: SALARY_LINK.href, label: SALARY_LINK.label, Icon: SALARY_LINK.Icon, isActive: (path) => path.startsWith(SALARY_LINK.href) },
  // 第 4 格是財務群組，畫面上另外處理
  { id: 'games', href: '/games', label: '遊戲攻略', Icon: GamepadIcon, isActive: (path) => path === '/games' },
];

/**
 * Glass Radio Navigation
 * 桌面版導覽列：扁平單層＋滑動高亮 (Glider)，記帳、資產收在「財務」下拉選單裡
 */
export default function GlassRadioNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingPosition, setPendingPosition] = useState<number | null>(null);
  const [financeOpen, setFinanceOpen] = useState(false);
  const groupRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  // ========== 滑塊位置 ==========
  // 格子順序：總覽、學校課表、行程月曆、薪資計算、財務、遊戲攻略
  const getGliderPosition = useCallback((path: string): number | null => {
    if (isFinancePath(path)) return FINANCE_POSITION;
    const index = FLAT_ITEMS.findIndex((item) => item.isActive(path));
    // 開發日誌這類頁面不在導覽列上，滑塊要藏起來，不能停在總覽誤導人
    if (index < 0) return null;
    // 遊戲攻略排在財務後面，索引要往後推一格
    return index >= FINANCE_POSITION ? index + 1 : index;
  }, []);

  // isPending 為 false 代表路由切換已完成，此時 pendingPosition 應讓位給真實 pathname
  const gliderPosition = (isPending && pendingPosition !== null)
    ? pendingPosition
    : getGliderPosition(pathname);

  // ========== 導覽 ==========
  // 點了就先移動滑塊，不用等路由載入完才有反應
  const navigate = useCallback((href: string, position: number) => {
    setPendingPosition(position);
    setFinanceOpen(false);
    startTransition(() => {
      router.push(href);
    });
  }, [router]);

  // ========== 下拉選單開關 ==========
  useDismissOnOutside(groupRef, financeOpen, () => setFinanceOpen(false));

  const cancelClose = (): void => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  };

  const scheduleClose = (): void => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => setFinanceOpen(false), HOVER_CLOSE_DELAY);
  };

  // 換頁後一定收起來；元件卸載時清掉計時器
  useEffect(() => {
    const timer = window.setTimeout(() => setFinanceOpen(false), 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);
  useEffect(() => cancelClose, []);

  const renderFlat = (item: FlatItem, position: number) => (
    <div key={item.id} className={styles.slot}>
      <input
        type="radio"
        name="nav"
        id={`nav-${item.id}`}
        checked={item.isActive(pathname)}
        readOnly
        onClick={(event) => { event.preventDefault(); navigate(item.href, position); }}
      />
      <label
        htmlFor={`nav-${item.id}`}
        onClick={(event) => { event.preventDefault(); navigate(item.href, position); }}
      >
        <span>
          {item.Icon && <item.Icon size={16} />}
          <span>{item.label}</span>
        </span>
      </label>
    </div>
  );

  const financeActive = isFinancePath(pathname);

  // ========== 畫面 ==========
  return (
    <div className={styles.glassRadioGroup}>
      {FLAT_ITEMS.slice(0, FINANCE_POSITION).map((item, index) => renderFlat(item, index))}

      {/* 財務群組：滑鼠移上去或點一下展開，鍵盤可用 Enter／空白鍵開、Esc 關 */}
      <div
        ref={groupRef}
        className={styles.slot}
        onPointerEnter={(event) => { if (event.pointerType === 'mouse') { cancelClose(); setFinanceOpen(true); } }}
        onPointerLeave={(event) => { if (event.pointerType === 'mouse') scheduleClose(); }}
      >
        <button
          type="button"
          className={`${styles.groupButton} ${financeActive ? styles.groupButtonActive : ''}`}
          aria-haspopup="menu"
          aria-expanded={financeOpen}
          onClick={() => setFinanceOpen((open) => !open)}
        >
          <span>
            <WalletIcon size={16} />
            <span>財務</span>
            <m.span
              className={styles.chevron}
              animate={{ rotate: financeOpen ? 180 : 0 }}
              transition={SPRING_SNAPPY}
            >
              <ChevronDownIcon size={14} />
            </m.span>
          </span>
        </button>

        <AnimatePresence>
          {financeOpen && (
            <m.div
              className={styles.menu}
              role="menu"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6, transition: { duration: 0.14 } }}
              transition={EASE_OUT}
            >
              {FINANCE_LINKS.map(({ href, label, description, Icon }, index) => {
                const active = pathname.startsWith(href);
                return (
                  <m.div
                    key={href}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...EASE_OUT, delay: 0.03 * index }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {/* 用 Link 才會自動補上正式站的 basePath，另開分頁也連得到 */}
                    <Link
                      href={href}
                      role="menuitem"
                      className={`${styles.menuItem} ${active ? styles.menuItemActive : ''}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={(event) => {
                        // 按著 Ctrl／Cmd 是要開新分頁，交給瀏覽器
                        if (event.metaKey || event.ctrlKey) return;
                        event.preventDefault();
                        navigate(href, FINANCE_POSITION);
                      }}
                    >
                      <span className={styles.menuIcon}><Icon size={18} /></span>
                      <span className={styles.menuText}>
                        <strong>{label}</strong>
                        <span>{description}</span>
                      </span>
                    </Link>
                  </m.div>
                );
              })}
            </m.div>
          )}
        </AnimatePresence>
      </div>

      {FLAT_ITEMS.slice(FINANCE_POSITION).map((item, index) => renderFlat(item, FINANCE_POSITION + 1 + index))}

      {/* Glider 滑動高亮 */}
      <div
        className={styles.glassGlider}
        style={{
          transform: `translateX(${(gliderPosition ?? 0) * 100}%)`,
          opacity: gliderPosition === null ? 0 : undefined,
        }}
      />
    </div>
  );
}

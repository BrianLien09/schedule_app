'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useState, useTransition } from 'react';
import { SchoolIcon, BriefcaseIcon, GamepadIcon, CalculatorIcon, ReceiptIcon, WalletIcon } from '../shared/Icons';
import styles from './GlassRadioNav.module.css';

/**
 * Glass Radio Navigation
 * 桌面版使用的 Glass Radio Group 導航列
 * 特色：扁平化單層結構 + 滑動高亮 (Glider)
 */
export default function GlassRadioNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingPosition, setPendingPosition] = useState<number | null>(null);

  /**
   * 根據路由計算 Glider 位置
   * 0: 總覽
   * 1: 學校課表
   * 2: 行程月曆
   * 3: 薪資計算
   * 4: 記帳
   * 5: 資產
   * 6: 遊戲攻略
   */
  const getGliderPosition = useCallback((path: string): number => {
    if (path === '/' || path === '/schedule/overview') return 0;
    if (path.startsWith('/schedule/school')) return 1;
    if (path.startsWith('/schedule/work')) return 2;
    if (path.startsWith('/tools/salary')) return 3;
    if (path.startsWith('/tools/expense')) return 4;
    if (path.startsWith('/tools/assets')) return 5;
    if (path === '/games') return 6;
    return 0;
  }, []);

  /**
   * isPending 為 false 代表路由切換已完成，此時 pendingPosition 應讓位給真實 pathname
   */
  const gliderPosition = (isPending && pendingPosition !== null)
    ? pendingPosition
    : getGliderPosition(pathname);

  /**
   * 處理導航點擊 - 立即更新 Glider，無需等待路由變更
   */
  const handleNavClick = useCallback((e: React.MouseEvent<HTMLLabelElement | HTMLInputElement>, href: string, position: number) => {
    e.preventDefault();
    setPendingPosition(position);
    startTransition(() => {
      router.push(href);
    });
  }, [router]);

  return (
    <div className={styles.glassRadioGroup}>
      {/* 總覽 */}
      <input
        type="radio"
        name="nav"
        id="nav-overview"
        checked={pathname === '/' || pathname === '/schedule/overview'}
        readOnly
        onClick={(e) => handleNavClick(e, '/', 0)}
      />
      <label 
        htmlFor="nav-overview"
        onClick={(e) => handleNavClick(e, '/', 0)}
      >
        <span>總覽</span>
      </label>

      {/* 學校課表 */}
      <input
        type="radio"
        name="nav"
        id="nav-school"
        checked={pathname.startsWith('/schedule/school')}
        readOnly
        onClick={(e) => handleNavClick(e, '/schedule/school', 1)}
      />
      <label 
        htmlFor="nav-school"
        onClick={(e) => handleNavClick(e, '/schedule/school', 1)}
      >
        <span>
          <SchoolIcon size={16} />
          <span>學校課表</span>
        </span>
      </label>

      {/* 行程月曆 */}
      <input
        type="radio"
        name="nav"
        id="nav-work"
        checked={pathname.startsWith('/schedule/work')}
        readOnly
        onClick={(e) => handleNavClick(e, '/schedule/work', 2)}
      />
      <label 
        htmlFor="nav-work"
        onClick={(e) => handleNavClick(e, '/schedule/work', 2)}
      >
        <span>
          <BriefcaseIcon size={16} />
          <span>行程月曆</span>
        </span>
      </label>

      {/* 薪資計算 */}
      <input
        type="radio"
        name="nav"
        id="nav-salary"
        checked={pathname.startsWith('/tools/salary')}
        readOnly
        onClick={(e) => handleNavClick(e, '/tools/salary', 3)}
      />
      <label 
        htmlFor="nav-salary"
        onClick={(e) => handleNavClick(e, '/tools/salary', 3)}
      >
        <span>
          <CalculatorIcon size={16} />
          <span>薪資計算</span>
        </span>
      </label>

      {/* 記帳 */}
      <input
        type="radio"
        name="nav"
        id="nav-expense"
        checked={pathname.startsWith('/tools/expense')}
        readOnly
        onClick={(e) => handleNavClick(e, '/tools/expense', 4)}
      />
      <label 
        htmlFor="nav-expense"
        onClick={(e) => handleNavClick(e, '/tools/expense', 4)}
      >
        <span>
          <ReceiptIcon size={16} />
          <span>記帳</span>
        </span>
      </label>

      {/* 資產 */}
      <input
        type="radio"
        name="nav"
        id="nav-assets"
        checked={pathname.startsWith('/tools/assets')}
        readOnly
        onClick={(e) => handleNavClick(e, '/tools/assets', 5)}
      />
      <label
        htmlFor="nav-assets"
        onClick={(e) => handleNavClick(e, '/tools/assets', 5)}
      >
        <span>
          <WalletIcon size={16} />
          <span>資產</span>
        </span>
      </label>

      {/* 遊戲攻略 */}
      <input
        type="radio"
        name="nav"
        id="nav-games"
        checked={pathname === '/games'}
        readOnly
        onClick={(e) => handleNavClick(e, '/games', 6)}
      />
      <label 
        htmlFor="nav-games"
        onClick={(e) => handleNavClick(e, '/games', 6)}
      >
        <span>
          <GamepadIcon size={16} />
          <span>遊戲攻略</span>
        </span>
      </label>

      {/* Glider 滑動高亮 */}
      <div
        className={styles.glassGlider}
        style={{
          transform: `translateX(${gliderPosition * 100}%)`,
        }}
      />
    </div>
  );
}

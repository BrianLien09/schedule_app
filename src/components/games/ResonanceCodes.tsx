'use client';

import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useToast } from '@/context/ToastContext';
import { CheckIcon, ChevronDownIcon, CopyIcon } from '@/components/shared/Icons';
import type { GuideResonance } from '@/utils/resonance';
import styles from './ResonanceCodes.module.css';

const MENU_WIDTH = 260;
const EDGE = 12;

interface ResonanceCodesProps extends GuideResonance {
  /** 詳情頁空間夠，直接列出全部；卡片上收成一顆按鈕 */
  expanded?: boolean;
}

/** 共鳴碼：只有一組就直接複製，好幾組時從選單挑擺法，選了就複製 */
export default function ResonanceCodes({ codes, borrowedFrom, expanded = false }: ResonanceCodesProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // 打勾只是短暫回饋，過一下就變回原本的圖示
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(''), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // 選單固定在畫面上，頁面一捲動就會和按鈕分開，所以直接收起來
  useEffect(() => {
    if (!isOpen) return;
    const closeMenu = (): void => menuRef.current?.hidePopover();
    window.addEventListener('scroll', closeMenu, { passive: true });
    window.addEventListener('resize', closeMenu);
    return () => {
      window.removeEventListener('scroll', closeMenu);
      window.removeEventListener('resize', closeMenu);
    };
  }, [isOpen]);

  // ========== 操作 ==========

  const copy = async (label: string, code: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      toast.success(label ? `已複製：${label}` : '已複製共鳴碼');
    } catch {
      toast.error('瀏覽器不允許複製，請到原文手動複製');
    }
    if (menuRef.current?.matches(':popover-open')) menuRef.current.hidePopover();
  };

  /** 打開前先算位置：貼齊按鈕、不超出畫面，下半部放不下就往上開 */
  const placeMenu = (): void => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const viewportWidth = document.documentElement.clientWidth;
    const width = Math.max(rect.width, MENU_WIDTH);
    const openUp = rect.bottom > window.innerHeight * 0.6;
    setPosition({
      width,
      left: Math.max(EDGE, Math.min(rect.left, viewportWidth - width - EDGE)),
      top: openUp ? 'auto' : rect.bottom + 6,
      bottom: openUp ? window.innerHeight - rect.top + 6 : 'auto',
    });
  };

  // ========== 畫面 ==========

  if (codes.length === 0) return null;

  const list = (
    <>
      {codes.map(({ label, code }) => (
        <button
          key={code}
          type="button"
          className={`${styles.code} ${copied === code ? styles.done : ''}`}
          title={code}
          aria-label={`複製共鳴碼 ${label}`}
          onClick={() => void copy(label, code)}
        >
          {copied === code ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
          <span>{label || '複製共鳴碼'}</span>
        </button>
      ))}
      {borrowedFrom && <p className={styles.source}>共鳴碼取自「{borrowedFrom}」</p>}
    </>
  );

  if (expanded) return <div className={styles.codes}>{list}</div>;

  // 借用別篇的碼一定走選單，出處才看得到
  if (codes.length === 1 && !borrowedFrom) {
    const [{ label, code }] = codes;
    return (
      <button
        type="button"
        className={`${styles.code} ${copied ? styles.done : ''}`}
        title={label}
        aria-label={`複製共鳴碼 ${label}`}
        onClick={() => void copy(label, code)}
      >
        {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
        <span>{copied ? '已複製' : '複製共鳴碼'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.code} ${copied ? styles.done : ''}`}
        popoverTarget={menuId}
        aria-expanded={isOpen}
      >
        {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
        <span>{copied ? '已複製' : `共鳴碼 ${codes.length} 組`}</span>
        <ChevronDownIcon size={16} className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`} />
      </button>
      {/* popover 會畫在最上層，不會被卡片的 overflow 裁掉，點旁邊或按 Esc 也會自動關 */}
      <div
        ref={menuRef}
        id={menuId}
        popover="auto"
        className={styles.menu}
        style={position}
        onBeforeToggle={(event) => { if (event.newState === 'open') placeMenu(); }}
        onToggle={(event) => setIsOpen(event.newState === 'open')}
      >
        {list}
      </div>
    </>
  );
}

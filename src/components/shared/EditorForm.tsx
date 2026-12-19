'use client';

import { useId, type ReactNode } from 'react';
import { m } from 'motion/react';
import { SPRING_SOFT } from '@/lib/motion';
import styles from './EditorForm.module.css';

interface EditorFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}

/** 標籤 + 控制項 + 說明文字的標準欄位，讓所有新增卡片的欄位節奏一致。 */
export function EditorField({ label, htmlFor, required, hint, children }: EditorFieldProps) {
  const LabelTag = htmlFor ? 'label' : 'span';
  return (
    <div className={styles.field}>
      {/* 自製選擇器是一組按鈕而非單一輸入框，沒有 htmlFor 時改用 span，避免 label 點擊落空 */}
      <LabelTag className={styles.label} htmlFor={htmlFor}>
        {label}
        {required && <span className={styles.required}>*</span>}
      </LabelTag>
      {children}
      {hint && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}

/** 兩欄並排；極窄螢幕由 CSS 自動改為單欄。 */
export function EditorRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}

interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface EditorSegmentedProps<T extends string> {
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  /** compact 用於標題列等空間有限的位置 */
  size?: 'default' | 'compact';
  /** 選中的底色用滑塊從舊選項滑到新選項；預設關閉，其他頁面維持原本的瞬間切換 */
  animated?: boolean;
}

/** 2~3 個選項的單選分段控制；選項少時比下拉選單更快、也一眼看得出目前選擇。 */
export function EditorSegmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'default',
  animated = false,
}: EditorSegmentedProps<T>) {
  // 每個分段控制要有自己的 layoutId，同一頁有兩組時滑塊才不會跨組亂飛
  const pillId = useId();

  return (
    <div className={`${styles.segmented} ${size === 'compact' ? styles.segmentedCompact : ''}`} role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = value === option.value;
        const activeClass = animated ? styles.segmentActiveText : styles.segmentActive;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            className={`${styles.segment} ${active ? activeClass : ''}`}
            onClick={() => onChange(option.value)}
          >
            {animated && active && (
              <m.span layoutId={`segment-pill-${pillId}`} className={styles.segmentPill} transition={SPRING_SOFT} />
            )}
            <span className={styles.segmentLabel}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface EditorToggleProps {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  /** compact 與分段控制同高，可並排在同一列 */
  compact?: boolean;
  title?: string;
}

/** 整張卡片可點擊的開關。 */
export function EditorToggle({ checked, disabled, onChange, label, hint, compact, title }: EditorToggleProps) {
  return (
    <label className={`${styles.toggle} ${compact ? styles.toggleCompact : ''} ${checked ? styles.toggleChecked : ''} ${disabled ? styles.toggleDisabled : ''}`} title={title}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className={styles.toggleText}>
        {label}
        {hint && <span className={styles.hint}>{hint}</span>}
      </span>
    </label>
  );
}

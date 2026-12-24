'use client';

import { m } from 'motion/react';
import { SPRING_SNAPPY } from '@/lib/motion';
import styles from './Feedback.module.css';

interface ChoiceChipsProps<T extends string> {
  label: string;
  options: readonly T[];
  value: T | '';
  onChange: (value: T | '') => void;
  /** 選項的顯示文字；沒給就直接顯示選項本身 */
  getLabel?: (option: T) => string;
  /** 選填的題目再點一次可以取消 */
  clearable?: boolean;
}

/** 選項長短不一的單選題；用膠囊自動換行，手機上每個都點得到 */
export default function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
  getLabel = (option) => option,
  clearable = false,
}: ChoiceChipsProps<T>) {
  return (
    <div className={styles.chips} role="group" aria-label={label}>
      {options.map((option) => {
        const isActive = option === value;
        return (
          <m.button
            key={option}
            type="button"
            className={`${styles.chip} ${isActive ? styles.chipActive : ''}`}
            aria-pressed={isActive}
            whileTap={{ scale: 0.95 }}
            transition={SPRING_SNAPPY}
            onClick={() => onChange(isActive && clearable ? '' : option)}
          >
            {getLabel(option)}
          </m.button>
        );
      })}
    </div>
  );
}

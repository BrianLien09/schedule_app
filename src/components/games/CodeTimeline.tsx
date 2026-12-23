'use client';

import { m } from 'motion/react';
import { daysBetween, shortDate, type CodeView } from '@/utils/gameCodes';
import styles from './CodeTimeline.module.css';

const WINDOW_DAYS = 14;
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

interface CodeTimelineProps {
  codes: CodeView[];
  today: string;
}

/** 未來兩週的期限時間軸：每條橫條從今天畫到到期日，越短代表越急 */
export default function CodeTimeline({ codes, today }: CodeTimelineProps) {
  const dated = codes.filter((code) => code.daysLeft !== null);
  // 都沒有期限時整條時間軸是空的，乾脆不顯示
  if (dated.length === 0) return null;

  const days = Array.from({ length: WINDOW_DAYS }, (_, index) => {
    const date = new Date(Date.parse(`${today}T00:00:00Z`) + index * 86_400_000);
    return { key: date.toISOString().slice(0, 10), weekday: date.getUTCDay() };
  });

  return (
    <div className={styles.timeline}>
      <div className={styles.axis} aria-hidden="true">
        {days.map((day, index) => (
          <span key={day.key} className={`${styles.day} ${index === 0 ? styles.today : ''} ${index % 2 ? styles.dayOdd : ''}`}>
            <span>{index === 0 ? '今天' : WEEKDAYS[day.weekday]}</span>
            <strong>{shortDate(day.key)}</strong>
          </span>
        ))}
      </div>
      <ul className={styles.rows}>
        {dated.map((code, index) => {
          const span = Math.min(WINDOW_DAYS, daysBetween(today, code.expiresOn) + 1);
          return (
            <li key={code.key} className={styles.row} title={`${code.code}：${shortDate(code.expiresOn)} 到期`}>
              <m.span
                className={`${styles.bar} ${code.status === 'soon' ? styles.barSoon : ''}`}
                style={{ width: `${(span / WINDOW_DAYS) * 100}%` }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.6, delay: 0.15 + index * 0.08, ease: [0.22, 1, 0.36, 1] }}
              />
              <span className={styles.label}>
                <strong>{code.code}</strong>
                {shortDate(code.expiresOn)} 到期
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

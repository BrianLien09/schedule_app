'use client';

import { useState } from 'react';
import type { PayBreakdown } from '@/utils/salaryStats';
import styles from './SalaryAnalytics.module.css';

export interface MonthStats {
  month: string; // YYYY-MM
  totalPay: number;
  totalHours: number;
  recordCount: number;
}

interface SalaryAnalyticsProps {
  statsFilter: string;
  setStatsFilter: (val: string) => void;
  statsQuickFilters: Array<{ label: string; value: string; description: string }>;
  showStats: boolean;
  setShowStats: (val: boolean) => void;
  statsTotalPay: number;
  statsTotalHours: number;
  statsAvgHourlyRate: number;
  statsWorkDays: number;
  /** 統計範圍內逐月扣除勞保後的金額 */
  statsTakeHome: PayBreakdown;
  monthlyStats: MonthStats[];
  maxMonthlyPay: number;
}

/**
 * 薪資視覺化統計與跨月趨勢組件
 * 
 * 呈現過去 6 個月收入趨勢長條圖與統計指標。
 */
export default function SalaryAnalytics({
  statsFilter,
  setStatsFilter,
  statsQuickFilters,
  showStats,
  setShowStats,
  statsTotalPay,
  statsTotalHours,
  statsAvgHourlyRate,
  statsWorkDays,
  statsTakeHome,
  monthlyStats,
  maxMonthlyPay,
}: SalaryAnalyticsProps) {
  // 手機沒有滑鼠提示，改成點長條顯示那個月的數字
  const [activeMonth, setActiveMonth] = useState<string | null>(null);
  const activeStat = monthlyStats.find((stat) => stat.month === activeMonth);

  return (
    <div className="glass no-print" style={{ padding: 'var(--spacing-lg)', marginBottom: 'var(--spacing-lg)' }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 'var(--spacing-md)',
        gap: 'var(--spacing-md)',
        flexWrap: 'wrap',
      }}>
        <h3 style={{ fontSize: '1.2rem', fontWeight: '600' }}>
          薪資統計與趨勢分析
        </h3>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {statsQuickFilters.map(filter => (
              <button
                key={filter.value}
                type="button"
                onClick={() => setStatsFilter(filter.value)}
                aria-pressed={statsFilter === filter.value}
                className={`${styles.filterChip} ${statsFilter === filter.value ? styles.filterChipActive : ''}`}
                title={filter.description}
              >
                {filter.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowStats(!showStats)}
            className={styles.toggleButton}
            aria-expanded={showStats}
          >
            {showStats ? '隱藏圖表' : '顯示圖表'}
          </button>
        </div>
      </div>

      {showStats && (
        <div className={styles.statsContent}>
          {/* 總覽指標列 */}
          <div className={styles.statGrid}>
            <div className={`${styles.statCard} ${styles.statCardHero}`}>
              <div className={styles.statLabel}>實際到帳</div>
              <div className={styles.statValue}>${statsTakeHome.netPay.toLocaleString()}</div>
              <div className={styles.statFoot}>
                應發 ${statsTotalPay.toLocaleString()}
                {statsTakeHome.laborInsurance > 0 && <> − 勞保 ${statsTakeHome.laborInsurance.toLocaleString()}</>}
              </div>
            </div>

            <div className={styles.statCard} style={{
              padding: '1rem',
              borderRadius: '12px',
              background: 'rgba(95, 113, 134, 0.12)',
              border: '1px dashed rgba(95, 113, 134, 0.3)',
            }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginBottom: '0.5rem', fontWeight: 600 }}>
                總工時
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: '700', color: 'var(--color-secondary)' }}>
                {statsTotalHours.toFixed(2)}h
              </div>
            </div>

            <div className={styles.statCard} style={{
              padding: '1rem',
              borderRadius: '12px',
              background: 'rgba(120, 136, 155, 0.12)',
              border: '1px dashed rgba(120, 136, 155, 0.3)',
            }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginBottom: '0.5rem', fontWeight: 600 }}>
                平均時薪
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: '700', color: 'var(--color-secondary)' }}>
                ${statsAvgHourlyRate}
              </div>
            </div>

            <div className={styles.statCard} style={{
              padding: '1rem',
              borderRadius: '12px',
              background: 'rgba(217, 119, 6, 0.12)',
              border: '1px dashed rgba(217, 119, 6, 0.3)',
            }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--muted)', marginBottom: '0.5rem', fontWeight: 600 }}>
                工作天數
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: '700', color: 'var(--color-highlight)' }}>
                {statsWorkDays} 天
              </div>
            </div>
          </div>

          {/* 月度趨勢長條圖 */}
          <div>
            <h4 style={{ 
              fontSize: '1rem', 
              fontWeight: '600', 
              marginBottom: 'var(--spacing-md)',
              color: 'var(--foreground)'
            }}>
              月度收入趨勢（最近 6 個月）
            </h4>
            <div className={styles.chartContainer}>
              {monthlyStats.map((stat) => {
                const heightPercent = (stat.totalPay / maxMonthlyPay) * 100;
                const barHeight = Math.max(heightPercent, 8);
                const [, month] = stat.month.split('-');
                
                return (
                  <div
                    key={stat.month}
                    className={styles.chartColumn}
                    onClick={() => setActiveMonth((current) => (current === stat.month ? null : stat.month))}
                  >
                    <div className={styles.chartPlot}>
                      <div className={styles.chartBarArea}>
                        {/* 數值標記與長條共用同一個定位基準，確保間距固定。 */}
                        <div className={styles.chartValue} style={{
                          bottom: `calc(${barHeight}% + 0.5rem)`,
                          color: stat.totalPay === 0 ? 'var(--muted)' : 'var(--color-primary)',
                          opacity: stat.totalPay === 0 ? 0.6 : 1,
                        }}>
                          ${(stat.totalPay / 1000).toFixed(1)}k
                        </div>

                        {/* 長條本體 */}
                        <div
                          className={`${styles.chartBar} ${activeMonth === stat.month ? styles.chartBarActive : ''}`}
                          style={{ height: `${barHeight}%` }}
                          title={`${stat.month}: $${stat.totalPay.toLocaleString()} (${stat.totalHours.toFixed(2)}h, ${stat.recordCount}天)`}
                        />
                      </div>
                    </div>
                    {/* 月份標籤 */}
                    <div className={styles.chartMonth}>
                      {month}月
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{
              marginTop: '1rem',
              padding: '0.75rem',
              background: 'rgba(255, 255, 255, 0.03)',
              borderRadius: '8px',
              fontSize: '0.85rem',
              color: 'var(--text-secondary)',
            }}>
              {activeStat ? (
                <strong key={activeStat.month} className={styles.chartDetail}>
                  {Number(activeStat.month.split('-')[1])} 月：${activeStat.totalPay.toLocaleString()} · {Number(activeStat.totalHours.toFixed(2))} 小時 · {activeStat.recordCount} 班
                </strong>
              ) : (
                <>
                  <span className={styles.hintHover}>提示：將游標移動至長條圖上方可查看該月詳細數據。</span>
                  <span className={styles.hintTouch}>點一下長條，可以看那個月的詳細數據</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

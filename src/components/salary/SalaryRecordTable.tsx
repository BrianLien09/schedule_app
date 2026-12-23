'use client';

import { useMemo, useState } from 'react';
import type { SalaryRecord } from '@/hooks/useSalaryData';
import { getWorkRoleLabel, type WorkRole } from '@/data/workRoles';
import ActionSheet from '@/components/shared/ActionSheet';
import { CopyIcon, PencilIcon, TrashIcon } from '@/components/shared/Icons';
import styles from './SalaryRecordList.module.css';

const WEEKDAY_SHORT_LABELS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'] as const;

interface SalaryRecordTableProps {
  records: SalaryRecord[];
  filteredRecords: SalaryRecord[];
  roles: WorkRole[];
  selectedRecordIds: Set<string>;
  toggleRecordSelection: (id: string) => void;
  toggleSelectAll: () => void;
  onEditRecord: (record: SalaryRecord) => void;
  onCopyRecord: (record: SalaryRecord) => void;
  onDeleteRecord: (id: string) => void;
  getDisplayShiftName: (record: SalaryRecord) => string;
  calculatePay: (record: Omit<SalaryRecord, 'id'>) => number;
  calculateHours: (record: Omit<SalaryRecord, 'id'>) => number;
}

/** 薪資記錄的桌面表格與行動卡片，集中處理排序、合計與單筆操作呈現。 */
export default function SalaryRecordTable({
  records,
  filteredRecords,
  roles,
  selectedRecordIds,
  toggleRecordSelection,
  toggleSelectAll,
  onEditRecord,
  onCopyRecord,
  onDeleteRecord,
  getDisplayShiftName,
  calculatePay,
  calculateHours,
}: SalaryRecordTableProps) {
  const [activeRecord, setActiveRecord] = useState<SalaryRecord | null>(null);
  const sortedRecords = useMemo(
    () => [...filteredRecords].sort((a, b) => {
      const dateCompare = a.date.localeCompare(b.date);
      return dateCompare !== 0 ? dateCompare : a.startTime.localeCompare(b.startTime);
    }),
    [filteredRecords]
  );
  const roleColors = useMemo(() => {
    const colors: Record<string, string> = {
      assistant: 'var(--color-secondary)',
      instructor: '#c88d55',
      admin: '#637c58',
    };
    // 使用完整職位清單配置顏色，切換月份不會改變同一職位的色調。
    const customRoleIds = [...new Set([
      ...roles.map((role) => role.id),
      ...records.map((record) => record.role),
    ])].filter((id) => !Object.hasOwn(colors, id)).sort();
    customRoleIds.forEach((id, index) => {
      const hue = 280 + (70 * index) / Math.max(customRoleIds.length - 1, 1);
      colors[id] = `hsl(${hue} 30% 45%)`;
    });
    return colors;
  }, [roles, records]);
  const totalWorkHours = useMemo(
    () => filteredRecords.reduce((sum, record) => sum + calculateHours(record), 0),
    [filteredRecords, calculateHours]
  );
  const totalSalary = useMemo(
    () => filteredRecords.reduce((sum, record) => sum + calculatePay(record), 0),
    [filteredRecords, calculatePay]
  );

  const getWeekdayLabel = (dateStr: string): string => {
    if (!dateStr) return '--';
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return '--';
    return WEEKDAY_SHORT_LABELS[date.getDay()] ?? '--';
  };

  return (
    <>
      <div className={`${styles.tableWrapper} ${styles.desktopView}`}>
        <table className={styles.desktopTable}>
          <thead>
            <tr>
              <th style={{ textAlign: 'center', width: '50px' }}>
                <input
                  type="checkbox"
                  checked={selectedRecordIds.size === filteredRecords.length && filteredRecords.length > 0}
                  onChange={toggleSelectAll}
                  style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  title="全選/取消全選"
                />
              </th>
              <th style={{ textAlign: 'left' }}>日期</th>
              <th style={{ textAlign: 'left' }}>職稱／職位</th>
              <th style={{ textAlign: 'left' }}>班別</th>
              <th style={{ textAlign: 'left' }}>時間</th>
              <th style={{ textAlign: 'center' }}>工時</th>
              <th style={{ textAlign: 'right' }}>時薪</th>
              <th style={{ textAlign: 'right' }}>薪資</th>
              <th style={{ textAlign: 'center' }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {sortedRecords.map((record) => {
              const displayShiftName = getDisplayShiftName(record);
              const isSelected = selectedRecordIds.has(record.id);
              const roleLabel = getWorkRoleLabel(record.role, roles, record.roleName);
              return (
                <tr key={record.id} className={isSelected ? styles.trSelected : ''}>
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleRecordSelection(record.id)}
                      style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                    />
                  </td>
                  <td>
                    {record.date} <span style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>({getWeekdayLabel(record.date)})</span>
                  </td>
                  <td>
                    <span className={`${styles.roleBadge} ${styles.desktopRoleBadge}`} style={{ color: roleColors[record.role] }}>
                      {roleLabel}
                    </span>
                  </td>
                  <td>{displayShiftName}</td>
                  <td>{record.startTime} - {record.endTime}</td>
                  <td style={{ textAlign: 'center' }}>{calculateHours(record).toFixed(2)}h</td>
                  <td style={{ textAlign: 'right' }}>${record.hourlyRate}</td>
                  <td style={{ textAlign: 'right', fontWeight: 'bold', color: 'var(--color-primary)' }}>
                    ${calculatePay(record).toLocaleString()}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center' }}>
                      <button type="button" onClick={() => onEditRecord(record)} style={{
                        padding: '0.25rem 0.6rem', borderRadius: '6px', border: '1px solid rgba(95, 113, 134, 0.4)',
                        background: 'rgba(95, 113, 134, 0.12)', color: 'var(--color-secondary)', fontSize: '0.8rem', cursor: 'pointer',
                      }}>編輯</button>
                      <button type="button" onClick={() => onCopyRecord(record)} style={{
                        padding: '0.25rem 0.6rem', borderRadius: '6px', border: '1px solid rgba(184, 126, 107, 0.4)',
                        background: 'rgba(184, 126, 107, 0.12)', color: 'var(--color-primary)', fontSize: '0.8rem', cursor: 'pointer',
                      }}>複製</button>
                      <button type="button" onClick={() => onDeleteRecord(record.id)} style={{
                        padding: '0.25rem 0.6rem', borderRadius: '6px', border: '1px solid rgba(239, 68, 68, 0.3)',
                        background: 'rgba(239, 68, 68, 0.1)', color: '#dc2626', fontSize: '0.8rem', cursor: 'pointer',
                      }}>刪除</button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: '2px dashed rgba(220, 208, 194, 0.8)', background: 'rgba(220, 208, 194, 0.3)', fontWeight: 'bold' }}>
              <td colSpan={5} style={{ padding: '0.85rem 0.75rem', textAlign: 'right' }}>合計 ({filteredRecords.length} 筆記錄)：</td>
              <td style={{ padding: '0.85rem 0.75rem', textAlign: 'center', color: 'var(--color-secondary)' }}>{totalWorkHours.toFixed(2)}h</td>
              <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right' }}>--</td>
              <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right', color: 'var(--color-primary)', fontSize: '1.1rem' }}>${totalSalary.toLocaleString()}</td>
              <td style={{ padding: '0.85rem 0.75rem' }}></td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* 手機清單：一筆兩行，點一下從底部叫出編輯、複製、刪除 */}
      <div className={styles.mobileView}>
        <ul className={styles.mobileList}>
          {sortedRecords.map((record) => {
            const isSelected = selectedRecordIds.has(record.id);
            const [, month, day] = record.date.split('-');
            return (
              <li key={record.id} className={`${styles.mobileRow} ${isSelected ? styles.mobileRowSelected : ''}`}>
                <label className={styles.mobileCheck}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    aria-label={`選取 ${record.date} ${getDisplayShiftName(record)}`}
                    onChange={() => toggleRecordSelection(record.id)}
                  />
                </label>

                <button type="button" className={styles.mobileMain} onClick={() => setActiveRecord(record)}>
                  <span className={styles.mobileDate}>
                    <strong>{Number(month)}/{Number(day)}</strong>
                    <small>{getWeekdayLabel(record.date)}</small>
                  </span>
                  <span className={styles.mobileText}>
                    <strong>{getDisplayShiftName(record)}</strong>
                    <small>
                      {record.startTime}–{record.endTime}
                      <span style={{ color: roleColors[record.role] }}>{getWorkRoleLabel(record.role, roles, record.roleName)}</span>
                    </small>
                  </span>
                  <span className={styles.mobilePay}>
                    <strong>${calculatePay(record).toLocaleString()}</strong>
                    <small>{Number(calculateHours(record).toFixed(2))} 小時</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className={styles.mobileTotalCard}>
          <span>合計 ({filteredRecords.length} 筆記錄)</span>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <span style={{ color: 'var(--color-secondary)' }}>{totalWorkHours.toFixed(2)}h</span>
            <span style={{ color: 'var(--color-primary)', fontSize: '1.15rem', fontWeight: '800' }}>${totalSalary.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {activeRecord && (
        <ActionSheet
          title={getDisplayShiftName(activeRecord)}
          onClose={() => setActiveRecord(null)}
          actions={[
            { id: 'edit', label: '編輯', Icon: PencilIcon, onSelect: () => onEditRecord(activeRecord) },
            { id: 'copy', label: '複製到新增表單', Icon: CopyIcon, onSelect: () => onCopyRecord(activeRecord) },
            { id: 'delete', label: '刪除', Icon: TrashIcon, danger: true, onSelect: () => onDeleteRecord(activeRecord.id) },
          ]}
        >
          <dl className={styles.sheetSummary}>
            <div><dt>日期</dt><dd>{activeRecord.date}（{getWeekdayLabel(activeRecord.date)}）</dd></div>
            <div><dt>時間</dt><dd>{activeRecord.startTime}–{activeRecord.endTime}</dd></div>
            <div><dt>職稱</dt><dd>{getWorkRoleLabel(activeRecord.role, roles, activeRecord.roleName)} · ${activeRecord.hourlyRate}/小時</dd></div>
            <div><dt>薪資</dt><dd>${calculatePay(activeRecord).toLocaleString()}（{Number(calculateHours(activeRecord).toFixed(2))} 小時）</dd></div>
          </dl>
        </ActionSheet>
      )}
    </>
  );
}

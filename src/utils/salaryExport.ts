import * as XLSX from 'xlsx';
import type { SalaryRecord } from '@/hooks/useSalaryData';
import { convertToExportFormat } from '@/utils/excelParser';
import { todayString } from '@/utils/exportDate';

/** 匯出薪資明細為 Excel，最後一列附上總工時與總薪資 */
export function exportSalaryExcel(records: SalaryRecord[], monthLabel: string): void {
  const exportData = records.map((record) => convertToExportFormat(record));
  const totalWorkHours = exportData.reduce((sum, row) => sum + row['工作時長 (時)'], 0);
  const totalPaySum = exportData.reduce((sum, row) => sum + row['應得薪資($)'], 0);

  exportData.push({
    '打工日期': '',
    '工作內容': '',
    '工作時長 (時)': totalWorkHours,
    '時薪($)': 0,
    '應得薪資($)': totalPaySum,
  });

  const worksheet = XLSX.utils.json_to_sheet(exportData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '薪資明細');
  XLSX.writeFile(workbook, `薪資表_${monthLabel}_${todayString()}.xlsx`);
}

import {
  CASH_ACCOUNT_LABEL,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseCategory,
  type ExpenseRecord,
} from '@/data/expenses';
import { categoryBreakdown, summarizeRecords } from '@/utils/expenses';

/** 明細表的一列；欄名直接當 Excel 表頭，打開就看得懂 */
export interface ExpenseExportRow {
  日期: string;
  收支: string;
  分類: string;
  金額: number;
  付款方式: string;
  備註: string;
}

export interface CategoryExportRow {
  分類: string;
  金額: number;
  佔比: string;
}

/**
 * 把紀錄轉成 Excel 用的列（舊到新排，跟對帳單的順序一樣）
 *
 * 跟寫檔分開，才能在單元測試裡檢查內容，不必真的產生檔案。
 */
export function buildExpenseRows(
  records: ExpenseRecord[],
  categories: ExpenseCategory[],
  accounts: ExpenseAccount[],
): ExpenseExportRow[] {
  return [...records]
    .sort((a, b) => (a.date === b.date ? a.timestamp - b.timestamp : a.date.localeCompare(b.date)))
    .map((record) => ({
      日期: record.date,
      收支: record.kind === 'expense' ? '支出' : '收入',
      分類: findExpenseCategory(record.categoryId, categories).name,
      // 支出存成負數，在 Excel 直接加總就是結餘
      金額: record.kind === 'expense' ? -record.amount : record.amount,
      付款方式: record.accountId
        ? accounts.find((account) => account.id === record.accountId)?.name ?? '已刪除的帳戶'
        : CASH_ACCOUNT_LABEL,
      備註: record.note,
    }));
}

export function buildCategoryRows(records: ExpenseRecord[], categories: ExpenseCategory[]): CategoryExportRow[] {
  const summary = summarizeRecords(records);
  return [
    ...categoryBreakdown(records, categories).map(({ category, amount, ratio }) => ({
      分類: category.name,
      金額: amount,
      佔比: `${(ratio * 100).toFixed(1)}%`,
    })),
    { 分類: '支出合計', 金額: summary.expense, 佔比: '' },
    { 分類: '收入合計', 金額: summary.income, 佔比: '' },
    { 分類: '結餘', 金額: summary.income - summary.expense, 佔比: '' },
  ];
}

/**
 * 匯出 Excel：「明細」與「分類統計」兩個工作表
 *
 * xlsx 套件很大，用動態 import 等按下匯出才下載，記帳頁平常開啟不用多載這包。
 */
export async function exportExpenseExcel(
  records: ExpenseRecord[],
  categories: ExpenseCategory[],
  accounts: ExpenseAccount[],
  label: string,
): Promise<void> {
  const XLSX = await import('xlsx');

  const detail = XLSX.utils.json_to_sheet(buildExpenseRows(records, categories, accounts));
  // 欄寬設一下，日期與備註才不會擠成一團
  detail['!cols'] = [{ wch: 12 }, { wch: 6 }, { wch: 12 }, { wch: 10 }, { wch: 16 }, { wch: 28 }];
  const byCategory = XLSX.utils.json_to_sheet(buildCategoryRows(records, categories));
  byCategory['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 8 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, detail, '明細');
  XLSX.utils.book_append_sheet(workbook, byCategory, '分類統計');
  XLSX.writeFile(workbook, `記帳_${label}.xlsx`);
}

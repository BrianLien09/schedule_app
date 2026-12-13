import {
  EXPENSE_CATEGORIES,
  findExpenseCategory,
  type ExpenseAccount,
  type ExpenseAccountInput,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseKind,
  type ExpenseRecordInput,
  type ExpenseSettings,
} from '@/data/expenses';
import { localDateKey } from '@/utils/agenda';
import { parseDateKey } from '@/utils/pickerDateTime';

// ========== 表單驗證 ==========

/** 回傳錯誤訊息；null 代表可以存。快速記帳只檢查最容易手滑的金額與日期 */
export function validateExpenseRecord(
  input: ExpenseRecordInput,
  categories: ExpenseCategory[] = EXPENSE_CATEGORIES,
): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return '請輸入大於 0 的金額';
  if (!Number.isInteger(input.amount)) return '金額請輸入整數';
  if (input.amount > 10_000_000) return '金額太大了，確認一下有沒有多按幾個 0';
  if (!parseDateKey(input.date)) return '請選擇日期';
  if (findExpenseCategory(input.categoryId, categories).kind !== input.kind) return '請選擇分類';
  return null;
}

export function validateExpenseAccount(input: ExpenseAccountInput): string | null {
  if (!input.name.trim()) return '請輸入名稱';
  if (input.type !== 'credit') return null;
  // 信用卡兩個日期都要有，提醒繳款才算得出來
  if (!isValidDay(input.statementDay)) return '請選擇結帳日（1～31）';
  if (!isValidDay(input.dueDay)) return '請選擇繳款截止日（1～31）';
  return null;
}

function isValidDay(day: number | null): boolean {
  return day !== null && Number.isInteger(day) && day >= 1 && day <= 31;
}

// ========== 金額統計 ==========

export interface ExpenseSummary {
  expense: number;
  income: number;
  count: number;
}

export function summarizeRecords(records: ExpenseRecord[]): ExpenseSummary {
  return records.reduce<ExpenseSummary>(
    (summary, record) => ({
      expense: summary.expense + (record.kind === 'expense' ? record.amount : 0),
      income: summary.income + (record.kind === 'income' ? record.amount : 0),
      count: summary.count + 1,
    }),
    { expense: 0, income: 0, count: 0 },
  );
}

/** monthKey 為 YYYY-MM；字串前綴比對就夠，不用每筆都轉 Date */
export function recordsInMonth(records: ExpenseRecord[], monthKey: string): ExpenseRecord[] {
  return records.filter((record) => record.date.startsWith(`${monthKey}-`));
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  amount: number;
  /** 佔當月支出的比例，0～1 */
  ratio: number;
}

/** 只算支出，由大到小排，畫長條圖時最常花的在最上面 */
export function categoryBreakdown(
  records: ExpenseRecord[],
  categories: ExpenseCategory[] = EXPENSE_CATEGORIES,
): CategoryBreakdownItem[] {
  const totals = new Map<string, number>();
  for (const record of records) {
    if (record.kind !== 'expense') continue;
    const category = findExpenseCategory(record.categoryId, categories);
    totals.set(category.id, (totals.get(category.id) ?? 0) + record.amount);
  }

  const total = [...totals.values()].reduce((sum, amount) => sum + amount, 0);
  return [...totals.entries()]
    .map(([id, amount]) => ({
      category: findExpenseCategory(id, categories),
      amount,
      ratio: total > 0 ? amount / total : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export interface RecordDayGroup {
  date: string;
  records: ExpenseRecord[];
  expense: number;
  income: number;
}

/** 依日期分組（新到舊），同一天內較晚記的排上面，跟記帳 App 的習慣一致 */
export function groupRecordsByDate(records: ExpenseRecord[]): RecordDayGroup[] {
  const sorted = [...records].sort((a, b) => (
    a.date === b.date ? b.timestamp - a.timestamp : b.date.localeCompare(a.date)
  ));

  const groups: RecordDayGroup[] = [];
  for (const record of sorted) {
    let group = groups[groups.length - 1];
    if (!group || group.date !== record.date) {
      group = { date: record.date, records: [], expense: 0, income: 0 };
      groups.push(group);
    }
    group.records.push(record);
    if (record.kind === 'expense') group.expense += record.amount;
    else group.income += record.amount;
  }
  return groups;
}

/**
 * 某個分類最近一次記的金額，沒記過回傳 null
 *
 * 用「最後記下的那筆」（timestamp 最大）而不是日期最新的：補記上個月的帳不該蓋掉最近的習慣金額，
 * 早餐最近都吃 65 就帶 65。
 */
export function lastAmountForCategory(records: ExpenseRecord[], categoryId: string): number | null {
  let latest: ExpenseRecord | null = null;
  for (const record of records) {
    if (record.categoryId !== categoryId) continue;
    if (!latest || record.timestamp > latest.timestamp) latest = record;
  }
  return latest ? latest.amount : null;
}

/** 點分類時建議帶入的金額，以及它是從哪來的（畫面上的小標要寫「預設」或「上次」） */
export interface AmountSuggestion {
  amount: number;
  source: 'default' | 'last';
}

/** 預設金額優先；沒設定才看這個分類上一筆記了多少；兩個都沒有就不帶 */
export function suggestedAmount(
  categoryId: string,
  defaultAmounts: Record<string, number>,
  records: ExpenseRecord[],
): AmountSuggestion | null {
  const preset = defaultAmounts[categoryId];
  if (preset && preset > 0) return { amount: preset, source: 'default' };
  const last = lastAmountForCategory(records, categoryId);
  return last === null ? null : { amount: last, source: 'last' };
}

/** 預設金額欄位的檢查：空白代表不設定，其餘要是 1 ～ 8 位數的正整數 */
export function validateDefaultAmount(text: string): string | null {
  if (text.trim() === '') return null;
  if (!/^\d{1,8}$/.test(text.trim())) return '請輸入 8 位數以內的整數';
  if (Number(text) <= 0) return '金額要大於 0，不設定就留空';
  return null;
}

// ========== 分類管理 ==========

/**
 * 表單上要顯示的分類：同一種收支、沒被隱藏的
 *
 * keepId 是正在編輯的紀錄原本的分類，就算後來被隱藏也要留著，不然一打開編輯就被換掉。
 */
export function visibleCategories(
  settings: ExpenseSettings,
  kind: ExpenseKind,
  keepId?: string,
): ExpenseCategory[] {
  return [...EXPENSE_CATEGORIES, ...settings.customCategories].filter((category) => (
    category.kind === kind
    && (!settings.hiddenCategoryIds.includes(category.id) || category.id === keepId)
  ));
}

/** 隱藏前檢查：每種收支至少要留一個分類，不然快速記帳就沒得選 */
export function canHideCategory(settings: ExpenseSettings, category: ExpenseCategory): boolean {
  return visibleCategories(settings, category.kind).filter((item) => item.id !== category.id).length > 0;
}

export function validateCustomCategoryName(name: string, settings: ExpenseSettings, kind: ExpenseKind): string | null {
  const trimmed = name.trim();
  if (!trimmed) return '請輸入分類名稱';
  if (trimmed.length > 6) return '名稱最多 6 個字，按鈕上才放得下';
  const duplicated = [...EXPENSE_CATEGORIES, ...settings.customCategories]
    .some((category) => category.kind === kind && category.name === trimmed);
  return duplicated ? '已經有同名的分類了' : null;
}

// ========== 每月預算 ==========

export interface BudgetStatus {
  budget: number;
  spent: number;
  /** 已用比例，可能超過 1 */
  ratio: number;
  /** 剩餘金額，超支時為負數 */
  remaining: number;
  /** 本月剩下幾天（含今天）；不是當月時為 null */
  daysLeft: number | null;
  /** 剩餘金額平均分到剩下每一天；超支或非當月為 null */
  dailyAllowance: number | null;
  level: 'ok' | 'warn' | 'over';
}

/**
 * 預算狀態：用到 80% 開始提醒，超過 100% 算超支
 *
 * 只有看「這個月」時才算每日可花，過去的月份已經結束，算平均沒有意義。
 */
export function budgetStatus(budget: number, spent: number, monthKey: string, today: Date): BudgetStatus | null {
  if (budget <= 0) return null;

  const ratio = spent / budget;
  const remaining = budget - spent;
  const isCurrentMonth = localDateKey(today).startsWith(`${monthKey}-`);
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const daysLeft = isCurrentMonth ? lastDay - today.getDate() + 1 : null;

  return {
    budget,
    spent,
    ratio,
    remaining,
    daysLeft,
    dailyAllowance: daysLeft && remaining > 0 ? Math.floor(remaining / daysLeft) : null,
    level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok',
  };
}

// ========== 信用卡帳單週期 ==========

/** 小月沒有 31 號，結帳日設 31 時取當月最後一天，銀行實務也是這樣處理 */
function clampedDate(year: number, monthIndex: number, day: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(day, lastDay));
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** 今天（含）以前最近的一次結帳日 */
function latestStatementDate(today: Date, statementDay: number): Date {
  const thisMonth = clampedDate(today.getFullYear(), today.getMonth(), statementDay);
  if (thisMonth.getTime() <= today.getTime()) return thisMonth;
  return clampedDate(today.getFullYear(), today.getMonth() - 1, statementDay);
}

/** 結帳日之後第一個「繳款日」：繳款日數字比結帳日大就在同月，否則落在下個月 */
export function dueDateAfter(statementDate: Date, dueDay: number): Date {
  const sameMonth = clampedDate(statementDate.getFullYear(), statementDate.getMonth(), dueDay);
  if (sameMonth.getTime() > statementDate.getTime()) return sameMonth;
  return clampedDate(statementDate.getFullYear(), statementDate.getMonth() + 1, dueDay);
}

export interface BillingCycle {
  /** 週期第一天 YYYY-MM-DD（上次結帳日隔天） */
  start: string;
  /** 結帳日 YYYY-MM-DD，週期最後一天 */
  statementDate: string;
  /** 繳款截止日 YYYY-MM-DD */
  dueDate: string;
  /** 這期刷卡金額（支出減掉退款入帳） */
  amount: number;
}

export interface CreditCardStatus {
  /** 還沒結帳、正在累積中的這一期 */
  current: BillingCycle;
  /** 已經結帳的上一期 */
  previous: BillingCycle;
  /** 上一期是否已標記繳清 */
  previousPaid: boolean;
  /** 距離上一期繳款截止日的天數；負數代表已過期 */
  daysUntilDue: number;
  /** 距離這一期結帳日的天數 */
  daysUntilStatement: number;
}

function cycleAmount(records: ExpenseRecord[], accountId: string, start: string, end: string): number {
  return records.reduce((sum, record) => {
    if (record.accountId !== accountId || record.date < start || record.date > end) return sum;
    // 刷退記成收入，會從當期金額扣掉
    return sum + (record.kind === 'expense' ? record.amount : -record.amount);
  }, 0);
}

function daysBetween(from: Date, to: Date): number {
  // 用 UTC 換算日數，避開日光節約時間造成的 23／25 小時
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/**
 * 算出信用卡目前這期與上一期的帳單狀態
 *
 * 只用結帳日與繳款日推算，不需要使用者每個月輸入帳單；
 * 金額是 App 內記在這張卡上的消費加總，沒記到的消費不會出現，所以畫面上寫「已記錄」。
 */
export function creditCardStatus(
  account: ExpenseAccount,
  records: ExpenseRecord[],
  today: Date,
): CreditCardStatus | null {
  if (account.type !== 'credit' || !account.statementDay || !account.dueDay) return null;

  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const lastStatement = latestStatementDate(todayStart, account.statementDay);
  const beforeLast = clampedDate(lastStatement.getFullYear(), lastStatement.getMonth() - 1, account.statementDay);
  const nextStatement = clampedDate(lastStatement.getFullYear(), lastStatement.getMonth() + 1, account.statementDay);

  const build = (previousStatement: Date, statement: Date): BillingCycle => {
    const start = localDateKey(addDays(previousStatement, 1));
    const statementDate = localDateKey(statement);
    return {
      start,
      statementDate,
      dueDate: localDateKey(dueDateAfter(statement, account.dueDay ?? 1)),
      amount: cycleAmount(records, account.id, start, statementDate),
    };
  };

  const previous = build(beforeLast, lastStatement);
  const current = build(lastStatement, nextStatement);

  return {
    current,
    previous,
    previousPaid: account.paidStatements.includes(previous.statementDate),
    daysUntilDue: daysBetween(todayStart, dueDateAfter(lastStatement, account.dueDay)),
    daysUntilStatement: daysBetween(todayStart, nextStatement),
  };
}

/** 需要提醒的條件：上期有金額、還沒標記繳清、截止日在 7 天內或已過期 */
export function needsPaymentReminder(status: CreditCardStatus): boolean {
  return status.previous.amount > 0 && !status.previousPaid && status.daysUntilDue <= 7;
}

/** 「12/5（四）」這種短日期，列表與卡片都用同一種寫法 */
export function shortDateLabel(key: string): string {
  const date = parseDateKey(key);
  if (!date) return key;
  const weekday = ['日', '一', '二', '三', '四', '五', '六'][date.getDay()];
  return `${date.getMonth() + 1}/${date.getDate()}（${weekday}）`;
}

/** 「12/5」不含星期，給區間與括號內這種空間很窄的地方用 */
export function monthDayLabel(key: string): string {
  const date = parseDateKey(key);
  return date ? `${date.getMonth() + 1}/${date.getDate()}` : key;
}

export function formatMoney(amount: number): string {
  return `$${amount.toLocaleString('zh-TW')}`;
}

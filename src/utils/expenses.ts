import {
  EXPENSE_CATEGORIES,
  findExpenseCategory,
  type AccountTransfer,
  type AccountTransferInput,
  type ExpenseAccount,
  type ExpenseAccountInput,
  type ExpenseCategory,
  type ExpenseRecord,
  type ExpenseKind,
  type ExpenseRecordInput,
  type ExpenseSettings,
  type StockHolding,
  type StockHoldingInput,
  CASH_ACCOUNT_ID,
  CASH_ACCOUNT_LABEL,
  STOCK_ACCOUNT_ID,
  DEFAULT_EXTERNAL_NAMES,
  EXTERNAL_ID_PREFIX,
  STOCK_ACCOUNT_LABEL,
} from '@/data/expenses';
import { localDateKey } from '@/utils/agenda';
import { parseDateKey, shiftMonthKey } from '@/utils/pickerDateTime';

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
  if (input.type !== 'credit') {
    // 餘額允許負數（透支、儲值卡欠款），只擋掉不是整數或大到不合理的值
    if (input.currentBalance === null) return null;
    if (!Number.isInteger(input.currentBalance)) return '餘額請輸入整數';
    if (Math.abs(input.currentBalance) > 1_000_000_000) return '餘額太大了，確認一下有沒有多按幾個 0';
    return null;
  }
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
  /** 上一期是否已繳清（手動標記，或自動扣繳已過扣款日） */
  previousPaid: boolean;
  /** 有設定自動扣繳帳戶 */
  autopay: boolean;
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
    previousPaid: isStatementSettled(account, previous.statementDate, previous.dueDate, localDateKey(todayStart)),
    autopay: Boolean(account.autopayAccountId),
    daysUntilDue: daysBetween(todayStart, dueDateAfter(lastStatement, account.dueDay)),
    daysUntilStatement: daysBetween(todayStart, nextStatement),
  };
}

/**
 * 某一期帳單算不算已繳
 *
 * 手動標記一定算；有自動扣繳時，到了扣款日（含當天）就當作銀行已經扣走。
 * 開始自動扣繳那天（含）之前到期的帳單不算，避免一設定就把過去的卡費全部從銀行扣掉。
 */
export function isStatementSettled(
  account: ExpenseAccount,
  statementDate: string,
  dueDate: string,
  todayKey: string,
): boolean {
  if (account.paidStatements.includes(statementDate)) return true;
  if (!account.autopayAccountId || !account.autopaySince) return false;
  return dueDate > account.autopaySince && dueDate <= todayKey;
}

/** 需要提醒的條件：手動繳的卡、上期有金額、還沒標記繳清、截止日在 7 天內或已過期 */
export function needsPaymentReminder(status: CreditCardStatus): boolean {
  return !status.autopay && status.previous.amount > 0 && !status.previousPaid && status.daysUntilDue <= 7;
}

// ========== 帳戶餘額 ==========

/** 記在這個帳戶的收支淨額：收入加、支出減 */
export function accountFlow(records: ExpenseRecord[], accountId: string): number {
  return records.reduce((sum, record) => {
    if (record.accountId !== accountId) return sum;
    return sum + (record.kind === 'income' ? record.amount : -record.amount);
  }, 0);
}

/**
 * 這張卡到今天為止，自動扣繳已經從銀行扣走的卡費總額
 *
 * 從「開始自動扣繳」的前兩期一路往後推每一期帳單（往前多看兩期，是因為結帳後下個月才扣款），
 * 只加總已經扣款的那幾期。刷退比消費多的帳單金額是負的，銀行不會倒匯錢回來，所以當 0 算。
 */
export function autopaidAmount(card: ExpenseAccount, records: ExpenseRecord[], today: Date): number {
  if (card.type !== 'credit' || !card.statementDay || !card.dueDay || !card.autopaySince) return 0;
  const since = parseDateKey(card.autopaySince);
  if (!since) return 0;

  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const todayKey = localDateKey(todayStart);
  let total = 0;

  for (let offset = -2; ; offset += 1) {
    const statement = clampedDate(since.getFullYear(), since.getMonth() + offset, card.statementDay);
    if (statement.getTime() > todayStart.getTime()) break;
    const previous = clampedDate(since.getFullYear(), since.getMonth() + offset - 1, card.statementDay);
    const statementKey = localDateKey(statement);
    const dueKey = localDateKey(dueDateAfter(statement, card.dueDay));
    if (!isStatementSettled(card, statementKey, dueKey, todayKey)) continue;
    total += Math.max(cycleAmount(records, card.id, localDateKey(addDays(previous, 1)), statementKey), 0);
  }
  return total;
}

/** 轉帳對這個帳戶的淨影響：轉入加、轉出減 */
export function transferFlow(transfers: AccountTransfer[], accountId: string): number {
  return transfers.reduce((sum, transfer) => {
    if (transfer.toAccountId === accountId) return sum + transfer.amount;
    if (transfer.fromAccountId === accountId) return sum - transfer.amount;
    return sum;
  }, 0);
}

/** 銀行或電子支付的目前餘額 = 基準 + 收支淨額 + 轉帳淨額 − 綁定這個帳戶自動扣繳的卡費 */
export function accountBalance(
  account: ExpenseAccount,
  accounts: ExpenseAccount[],
  records: ExpenseRecord[],
  transfers: AccountTransfer[],
  today: Date,
): number {
  const autopaid = accounts
    .filter((card) => card.autopayAccountId === account.id)
    .reduce((sum, card) => sum + autopaidAmount(card, records, today), 0);
  return account.openingBalance
    + accountFlow(records, account.id)
    + transferFlow(transfers, account.id)
    - autopaid;
}

/** 使用者輸入「目前餘額」時反推要存的基準值，讓畫面算出來剛好等於輸入的數字 */
export function openingBalanceFor(
  target: number,
  account: ExpenseAccount,
  accounts: ExpenseAccount[],
  records: ExpenseRecord[],
  transfers: AccountTransfer[],
  today: Date,
): number {
  return target - accountBalance({ ...account, openingBalance: 0 }, accounts, records, transfers, today);
}

/** 現金餘額：現金不是帳戶文件，基準存在記帳設定裡，id 固定是空字串 */
export function cashBalance(opening: number, records: ExpenseRecord[], transfers: AccountTransfer[]): number {
  return opening + accountFlow(records, CASH_ACCOUNT_ID) + transferFlow(transfers, CASH_ACCOUNT_ID);
}

export function cashOpeningFor(target: number, records: ExpenseRecord[], transfers: AccountTransfer[]): number {
  return target - cashBalance(0, records, transfers);
}

export interface BalancePoint {
  date: string;
  balance: number;
}

/**
 * 最近 days 天每天結束時的餘額，畫走勢線用
 *
 * 每一天都用「只看那天以前的紀錄」重新算一次，自動扣繳也用那天當作今天，
 * 卡費會在扣款日那天往下掉，跟存摺上看到的一樣。資料量是幾十天 × 幾百筆，直接算就夠快。
 */
export function balanceSeries(
  compute: (records: ExpenseRecord[], transfers: AccountTransfer[], day: Date) => number,
  records: ExpenseRecord[],
  transfers: AccountTransfer[],
  today: Date,
  days: number,
): BalancePoint[] {
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1 - index));
    const key = localDateKey(day);
    const balance = compute(
      records.filter((record) => record.date <= key),
      transfers.filter((transfer) => transfer.date <= key),
      day,
    );
    return { date: key, balance };
  });
}

// ========== 轉帳 ==========

/** in：別人轉給我；out：我轉給別人；own：自己的帳戶互轉 */
export type TransferDirection = 'in' | 'out' | 'own';

export function externalId(name: string): string {
  return `${EXTERNAL_ID_PREFIX}${name.trim()}`;
}

/** 外部對象的名稱；自己的帳戶回傳 null */
export function externalName(id: string): string | null {
  return id.startsWith(EXTERNAL_ID_PREFIX) ? id.slice(EXTERNAL_ID_PREFIX.length) : null;
}

export function transferDirection(transfer: Pick<AccountTransfer, 'fromAccountId' | 'toAccountId'>): TransferDirection {
  if (externalName(transfer.fromAccountId) !== null) return 'in';
  if (externalName(transfer.toAccountId) !== null) return 'out';
  return 'own';
}

/**
 * 可以快速點選的外部對象，最近用過的排前面
 *
 * 收錢與付錢的對象通常不同（公司只會付錢給我），所以同方向用過的優先，再接另一個方向與預設值。
 */
export function externalNames(transfers: AccountTransfer[], direction: 'in' | 'out'): string[] {
  const latestFirst = [...transfers].sort((a, b) => b.timestamp - a.timestamp);
  const namesOf = (side: 'in' | 'out'): string[] => latestFirst.flatMap((transfer) => {
    const name = externalName(side === 'in' ? transfer.fromAccountId : transfer.toAccountId);
    return name ? [name] : [];
  });
  return [...new Set([...namesOf(direction), ...namesOf(direction === 'in' ? 'out' : 'in'), ...DEFAULT_EXTERNAL_NAMES])];
}

export interface TransferTotal {
  amount: number;
  count: number;
}

/** 收到、轉給別人、自己互轉分開加總；混在一起會看不出錢是變多還是只是換位置 */
export function transferTotals(transfers: AccountTransfer[]): Record<TransferDirection, TransferTotal> {
  const totals: Record<TransferDirection, TransferTotal> = {
    in: { amount: 0, count: 0 },
    out: { amount: 0, count: 0 },
    own: { amount: 0, count: 0 },
  };
  for (const transfer of transfers) {
    const total = totals[transferDirection(transfer)];
    total.amount += transfer.amount;
    total.count += 1;
  }
  return totals;
}

export function validateTransfer(input: AccountTransferInput): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return '請輸入大於 0 的金額';
  if (!Number.isInteger(input.amount)) return '金額請輸入整數';
  if (input.amount > 100_000_000) return '金額太大了，確認一下有沒有多按幾個 0';
  const from = externalName(input.fromAccountId);
  const to = externalName(input.toAccountId);
  if (from === '' || to === '') return '請填寫對方是誰';
  if (from !== null && to !== null) return '至少要有一邊是自己的帳戶';
  if (input.fromAccountId === input.toAccountId) return '轉出和轉入不能是同一個帳戶';
  if (!parseDateKey(input.date)) return '請選擇日期';
  return null;
}

/** 轉帳兩端的顯示名稱：現金、股票交割是虛擬帳戶，外部對象直接用名稱，找不到的帳戶標示已刪除 */
export function endpointLabel(id: string, accounts: ExpenseAccount[]): string {
  if (id === CASH_ACCOUNT_ID) return CASH_ACCOUNT_LABEL;
  if (id === STOCK_ACCOUNT_ID) return STOCK_ACCOUNT_LABEL;
  const external = externalName(id);
  if (external !== null) return external || '對方';
  return accounts.find((account) => account.id === id)?.name ?? '已刪除的帳戶';
}

/** 某個月的轉帳，新到舊；同一天後記的在前 */
export function transfersInMonth(transfers: AccountTransfer[], monthKey: string): AccountTransfer[] {
  return transfers
    .filter((transfer) => transfer.date.startsWith(`${monthKey}-`))
    .sort((a, b) => (a.date === b.date ? b.timestamp - a.timestamp : b.date.localeCompare(a.date)));
}

/** 信用卡目前欠多少：上期沒繳的＋本期累積中的，負數（刷退較多）當 0 */
export function creditCardOutstanding(status: CreditCardStatus): number {
  const previous = status.previousPaid ? 0 : Math.max(status.previous.amount, 0);
  return previous + Math.max(status.current.amount, 0);
}

// ========== 股票庫存 ==========

export interface HoldingValuation {
  holding: StockHolding;
  /** 市值 = 股數 × 股價 */
  value: number;
  /** 成本 = 股數 × 平均成本 */
  cost: number;
  /** 未實現損益 */
  profit: number;
  /** 報酬率，成本為 0 時為 0 */
  profitRatio: number;
}

/** 金額四捨五入到整數元，股價有小數（例如 0050 的 189.35）乘出來會有一堆小數位 */
export function valuateHolding(holding: StockHolding): HoldingValuation {
  const value = Math.round(holding.shares * holding.price);
  const cost = Math.round(holding.shares * holding.avgCost);
  const profit = value - cost;
  return { holding, value, cost, profit, profitRatio: cost > 0 ? profit / cost : 0 };
}

export interface PortfolioSummary {
  value: number;
  cost: number;
  profit: number;
  profitRatio: number;
}

export function summarizePortfolio(valuations: HoldingValuation[]): PortfolioSummary {
  const value = valuations.reduce((sum, item) => sum + item.value, 0);
  const cost = valuations.reduce((sum, item) => sum + item.cost, 0);
  const profit = value - cost;
  return { value, cost, profit, profitRatio: cost > 0 ? profit / cost : 0 };
}

export function validateStockHolding(input: StockHoldingInput): string | null {
  if (!input.symbol.trim()) return '請輸入股票代號';
  if (!input.name.trim()) return '請輸入股票名稱';
  if (!Number.isInteger(input.shares) || input.shares <= 0) return '股數請輸入大於 0 的整數（一張 = 1000 股）';
  if (!Number.isFinite(input.avgCost) || input.avgCost <= 0) return '請輸入大於 0 的平均成本';
  if (!Number.isFinite(input.price) || input.price <= 0) return '請輸入大於 0 的目前股價';
  if (!parseDateKey(input.priceUpdatedAt)) return '請選擇股價日期';
  return null;
}

/** 股價超過 7 天沒更新就提醒，市值才不會跟實際差太多 */
export function isPriceStale(priceUpdatedAt: string, today: Date): boolean {
  const updated = parseDateKey(priceUpdatedAt);
  if (!updated) return true;
  return daysBetween(updated, today) > 7;
}

// ========== 每月分析 ==========

export interface MonthTrendItem {
  monthKey: string;
  expense: number;
  income: number;
}

/** 以 endMonthKey 為最後一個月，往前取 months 個月的收支，畫趨勢圖用（舊到新） */
export function monthlyTrend(records: ExpenseRecord[], endMonthKey: string, months: number): MonthTrendItem[] {
  return Array.from({ length: months }, (_, index) => {
    const monthKey = shiftMonthKey(endMonthKey, index - months + 1);
    const summary = summarizeRecords(recordsInMonth(records, monthKey));
    return { monthKey, expense: summary.expense, income: summary.income };
  });
}

export interface CategoryComparisonItem {
  category: ExpenseCategory;
  amount: number;
  previousAmount: number;
  /** 這個月減上個月，正數代表花更多 */
  delta: number;
  /** 佔這個月支出的比例 */
  ratio: number;
}

/**
 * 每個分類這個月和上個月的支出比較
 *
 * 上個月有、這個月沒有的分類也要列出來（金額 0），才看得出「這個月哪裡省下來了」。
 */
export function categoryComparison(
  current: ExpenseRecord[],
  previous: ExpenseRecord[],
  categories: ExpenseCategory[] = EXPENSE_CATEGORIES,
): CategoryComparisonItem[] {
  const now = new Map(categoryBreakdown(current, categories).map((item) => [item.category.id, item]));
  const before = new Map(categoryBreakdown(previous, categories).map((item) => [item.category.id, item.amount]));
  const ids = new Set([...now.keys(), ...before.keys()]);

  return [...ids]
    .map((id) => {
      const amount = now.get(id)?.amount ?? 0;
      const previousAmount = before.get(id) ?? 0;
      return {
        category: findExpenseCategory(id, categories),
        amount,
        previousAmount,
        delta: amount - previousAmount,
        ratio: now.get(id)?.ratio ?? 0,
      };
    })
    .sort((a, b) => b.amount - a.amount || b.previousAmount - a.previousAmount);
}

export interface AccountSpendItem {
  /** 空字串代表現金 */
  accountId: string;
  amount: number;
  ratio: number;
}

/** 這個月的支出各從哪個帳戶付的，看得出信用卡刷了多少比例 */
export function spendingByAccount(records: ExpenseRecord[]): AccountSpendItem[] {
  const totals = new Map<string, number>();
  for (const record of records) {
    if (record.kind !== 'expense') continue;
    totals.set(record.accountId, (totals.get(record.accountId) ?? 0) + record.amount);
  }
  const total = [...totals.values()].reduce((sum, amount) => sum + amount, 0);
  return [...totals.entries()]
    .map(([accountId, amount]) => ({ accountId, amount, ratio: total > 0 ? amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

/** 金額最大的幾筆支出，同金額時較新的排前面 */
export function topExpenses(records: ExpenseRecord[], count: number): ExpenseRecord[] {
  return records
    .filter((record) => record.kind === 'expense')
    .sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date))
    .slice(0, count);
}

/**
 * 日均支出：本月用「已經過了幾天」來除，過去的月份用整個月的天數
 *
 * 未來的月份還沒開始，回傳 null；本月第一天也算 1 天，不會除以 0。
 */
export function dailyAverage(expense: number, monthKey: string, today: Date): number | null {
  const [year, month] = monthKey.split('-').map(Number);
  const currentKey = localDateKey(today).slice(0, 7);
  if (monthKey > currentKey) return null;
  const days = monthKey === currentKey ? today.getDate() : new Date(year, month, 0).getDate();
  return Math.round(expense / days);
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
  // 負數把負號放在 $ 前面，-$1,200 比 $-1,200 好讀
  if (amount < 0) return `-$${(-amount).toLocaleString('zh-TW')}`;
  return `$${amount.toLocaleString('zh-TW')}`;
}

/** 百分比到小數點一位，正數加上「+」，損益與增減一眼看得出方向 */
export function formatSignedPercent(ratio: number): string {
  const percent = Math.round(ratio * 1000) / 10;
  return `${percent > 0 ? '+' : ''}${percent}%`;
}

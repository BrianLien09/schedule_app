import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_EXPENSE_SETTINGS, allCategories, findExpenseCategory, type ExpenseAccount, type ExpenseCategory, type ExpenseRecord, type ExpenseSettings } from '../src/data/expenses';
import {
  balanceSeries,
  cashBalance,
  cashOpeningFor,
  endpointLabel,
  externalId,
  externalNames,
  transferDirection,
  transferFlow,
  transferTotals,
  transfersInMonth,
  validateTransfer,
  accountBalance,
  autopaidAmount,
  categoryComparison,
  creditCardOutstanding,
  dailyAverage,
  formatMoney,
  monthlyTrend,
  openingBalanceFor,
  spendingByAccount,
  summarizePortfolio,
  topExpenses,
  valuateHolding,
  validateStockHolding,
  budgetStatus,
  canHideCategory,
  categoryBreakdown,
  creditCardStatus,
  dueDateAfter,
  groupRecordsByDate,
  lastAmountForCategory,
  suggestedAmount,
  validateDefaultAmount,
  needsPaymentReminder,
  recordsInMonth,
  summarizeRecords,
  validateCustomCategoryName,
  validateExpenseAccount,
  validateExpenseRecord,
  visibleCategories,
} from '../src/utils/expenses';
import { localDateKey } from '../src/utils/agenda';

const record = (overrides: Partial<ExpenseRecord>): ExpenseRecord => ({
  id: Math.random().toString(36),
  kind: 'expense',
  amount: 100,
  categoryId: 'lunch',
  accountId: '',
  date: '2026-12-06',
  note: '',
  timestamp: 0,
  ...overrides,
});

const card: ExpenseAccount = {
  id: 'card',
  name: '玉山 Pi 卡',
  type: 'credit',
  statementDay: 5,
  dueDay: 20,
  paidStatements: [],
  openingBalance: 0,
  autopayAccountId: null,
  autopaySince: null,
  note: '',
  createdAt: 0,
};

const bank: ExpenseAccount = {
  ...card,
  id: 'bank',
  name: '台新 Richart',
  type: 'bank',
  statementDay: null,
  dueDay: null,
  openingBalance: 10000,
};

test('記帳驗證：金額、日期與分類方向', () => {
  const base = { kind: 'expense' as const, amount: 80, categoryId: 'breakfast', accountId: '', date: '2026-12-06', note: '' };
  assert.equal(validateExpenseRecord(base), null);
  assert.ok(validateExpenseRecord({ ...base, amount: 0 }));
  assert.ok(validateExpenseRecord({ ...base, amount: 12.5 }));
  assert.ok(validateExpenseRecord({ ...base, date: '2026-02-30' }));
  // 收入不能掛支出分類
  assert.ok(validateExpenseRecord({ ...base, kind: 'income' }));
  assert.equal(validateExpenseRecord({ ...base, kind: 'income', categoryId: 'salary' }), null);
});

test('信用卡帳戶必須有結帳日與繳款日', () => {
  const input = {
    name: '卡',
    type: 'credit' as const,
    statementDay: 5,
    dueDay: 20,
    autopayAccountId: null,
    currentBalance: null,
    note: '',
  };
  assert.equal(validateExpenseAccount(input), null);
  assert.ok(validateExpenseAccount({ ...input, dueDay: null }));
  assert.ok(validateExpenseAccount({ ...input, statementDay: 32 }));
  assert.ok(validateExpenseAccount({ ...input, name: '  ' }));
  assert.equal(validateExpenseAccount({ ...input, type: 'bank', statementDay: null, dueDay: null }), null);
});

test('統計、月份篩選、分類排行與日期分組', () => {
  const records = [
    record({ amount: 60, categoryId: 'breakfast', date: '2026-12-01', timestamp: 1 }),
    record({ amount: 150, categoryId: 'lunch', date: '2026-12-01', timestamp: 2 }),
    record({ amount: 300, categoryId: 'lunch', date: '2026-12-03' }),
    record({ kind: 'income', amount: 5000, categoryId: 'salary', date: '2026-12-03' }),
    record({ amount: 999, date: '2026-11-30' }),
  ];
  const december = recordsInMonth(records, '2026-12');
  assert.equal(december.length, 4);
  assert.deepEqual(summarizeRecords(december), { expense: 510, income: 5000, count: 4 });

  const breakdown = categoryBreakdown(december);
  assert.equal(breakdown[0].category.id, 'lunch');
  assert.equal(breakdown[0].amount, 450);
  assert.equal(breakdown.length, 2);

  const groups = groupRecordsByDate(december);
  assert.deepEqual(groups.map((group) => group.date), ['2026-12-03', '2026-12-01']);
  // 同一天後記的排前面
  assert.equal(groups[1].records[0].amount, 150);
  assert.equal(groups[0].income, 5000);
});

test('繳款日落在結帳日同月或下個月，小月自動取月底', () => {
  assert.equal(localDateKey(dueDateAfter(new Date(2026, 11, 5), 20)), '2026-12-20');
  assert.equal(localDateKey(dueDateAfter(new Date(2026, 11, 25), 10)), '2027-01-10');
  assert.equal(localDateKey(dueDateAfter(new Date(2026, 0, 15), 31)), '2026-01-31');
  assert.equal(localDateKey(dueDateAfter(new Date(2026, 1, 15), 31)), '2026-02-28');
});

test('信用卡帳單週期：上期金額、本期累積與繳款倒數', () => {
  const records = [
    record({ accountId: 'card', amount: 500, date: '2026-11-06' }),
    record({ accountId: 'card', amount: 300, date: '2026-12-05' }),
    // 刷退記成收入，要從當期扣掉
    record({ accountId: 'card', kind: 'income', categoryId: 'income-other', amount: 100, date: '2026-11-20' }),
    record({ accountId: 'card', amount: 200, date: '2026-12-06' }),
    // 其他帳戶與上上期都不算
    record({ accountId: '', amount: 9999, date: '2026-11-20' }),
    record({ accountId: 'card', amount: 7777, date: '2026-11-05' }),
  ];

  const status = creditCardStatus(card, records, new Date(2026, 11, 6, 15, 30));
  assert.ok(status);
  assert.deepEqual(status.previous, {
    start: '2026-11-06',
    statementDate: '2026-12-05',
    dueDate: '2026-12-20',
    amount: 700,
  });
  assert.equal(status.current.start, '2026-12-06');
  assert.equal(status.current.statementDate, '2027-01-05');
  assert.equal(status.current.amount, 200);
  assert.equal(status.daysUntilDue, 14);
  assert.equal(status.daysUntilStatement, 30);
  assert.equal(needsPaymentReminder(status), false);

  const soon = creditCardStatus(card, records, new Date(2026, 11, 15));
  assert.ok(soon);
  assert.equal(soon.daysUntilDue, 5);
  assert.equal(needsPaymentReminder(soon), true);

  const paid = creditCardStatus({ ...card, paidStatements: ['2026-12-05'] }, records, new Date(2026, 11, 15));
  assert.ok(paid);
  assert.equal(paid.previousPaid, true);
  assert.equal(needsPaymentReminder(paid), false);
});

test('結帳日當天就算新帳單，結帳日 31 號遇到小月取月底', () => {
  const onStatementDay = creditCardStatus(card, [], new Date(2026, 11, 5));
  assert.ok(onStatementDay);
  assert.equal(onStatementDay.previous.statementDate, '2026-12-05');

  const endOfMonth = creditCardStatus({ ...card, statementDay: 31, dueDay: 15 }, [], new Date(2026, 2, 10));
  assert.ok(endOfMonth);
  assert.equal(endOfMonth.previous.statementDate, '2026-02-28');
  assert.equal(endOfMonth.previous.start, '2026-02-01');
  assert.equal(endOfMonth.previous.dueDate, '2026-03-15');
  assert.equal(endOfMonth.current.statementDate, '2026-03-31');
});

test('非信用卡不計算帳單', () => {
  assert.equal(creditCardStatus({ ...card, type: 'bank' }, [], new Date()), null);
});

const custom: ExpenseCategory = { id: 'custom-pet', name: '寵物', kind: 'expense', icon: 'other', color: '#5f7186' };
const settings: ExpenseSettings = { ...DEFAULT_EXPENSE_SETTINGS, customCategories: [custom], hiddenCategoryIds: ['rent'] };

test('自訂分類：查得到、可記帳、統計正確；被刪掉的退回其他', () => {
  const categories = allCategories(settings);
  assert.equal(findExpenseCategory('custom-pet', categories).name, '寵物');
  assert.equal(findExpenseCategory('custom-pet').id, 'other');
  const input = { kind: 'expense' as const, amount: 300, categoryId: 'custom-pet', accountId: '', date: '2026-12-06', note: '' };
  assert.equal(validateExpenseRecord(input, categories), null);
  assert.equal(categoryBreakdown([record({ categoryId: 'custom-pet' })], categories)[0].category.name, '寵物');
});

test('隱藏分類不出現在表單，但編輯舊紀錄時保留原分類', () => {
  const visible = visibleCategories(settings, 'expense').map((category) => category.id);
  assert.ok(!visible.includes('rent'));
  assert.ok(visible.includes('custom-pet'));
  assert.ok(visibleCategories(settings, 'expense', 'rent').some((category) => category.id === 'rent'));
  assert.ok(visibleCategories(settings, 'income').every((category) => category.kind === 'income'));
});

test('每種收支至少留一個分類；自訂分類名稱檢查', () => {
  const incomeIds = allCategories(settings).filter((category) => category.kind === 'income').map((category) => category.id);
  const almostAllHidden = { ...settings, hiddenCategoryIds: incomeIds.slice(1) };
  assert.equal(canHideCategory(almostAllHidden, findExpenseCategory(incomeIds[0])), false);
  assert.equal(canHideCategory(settings, findExpenseCategory('lunch')), true);

  assert.ok(validateCustomCategoryName(' ', settings, 'expense'));
  assert.ok(validateCustomCategoryName('寵物', settings, 'expense'));
  assert.ok(validateCustomCategoryName('午餐', settings, 'expense'));
  assert.equal(validateCustomCategoryName('午餐', settings, 'income'), null);
  assert.ok(validateCustomCategoryName('超級長的分類名稱', settings, 'expense'));
});

test('預算：每日可花、80% 提醒、超支，過去月份不算每日可花', () => {
  assert.equal(budgetStatus(0, 100, '2026-12', new Date(2026, 11, 6)), null);

  const ok = budgetStatus(10000, 2000, '2026-12', new Date(2026, 11, 6));
  assert.ok(ok);
  assert.equal(ok.daysLeft, 26);
  assert.equal(ok.dailyAllowance, Math.floor(8000 / 26));
  assert.equal(ok.level, 'ok');

  assert.equal(budgetStatus(10000, 8000, '2026-12', new Date(2026, 11, 6))?.level, 'warn');

  const over = budgetStatus(10000, 12000, '2026-12', new Date(2026, 11, 31));
  assert.ok(over);
  assert.equal(over.level, 'over');
  assert.equal(over.remaining, -2000);
  assert.equal(over.dailyAllowance, null);
  assert.equal(over.daysLeft, 1);

  const past = budgetStatus(10000, 3000, '2026-11', new Date(2026, 11, 6));
  assert.ok(past);
  assert.equal(past.daysLeft, null);
  assert.equal(past.dailyAllowance, null);
});

test('Excel 匯出內容：舊到新排序、支出為負數、分類合計', async () => {
  const { buildExpenseRows, buildCategoryRows } = await import('../src/utils/expenseExport');
  const categories = allCategories(settings);
  const rows = buildExpenseRows([
    record({ date: '2026-12-06', amount: 120, categoryId: 'lunch', accountId: 'card', timestamp: 2 }),
    record({ date: '2026-12-01', kind: 'income', amount: 500, categoryId: 'salary', note: '家教' }),
    record({ date: '2026-12-06', amount: 60, categoryId: 'custom-pet', accountId: 'gone', timestamp: 1 }),
  ], categories, [card]);
  assert.deepEqual(rows.map((row) => [row.日期, row.收支, row.分類, row.金額, row.付款方式]), [
    ['2026-12-01', '收入', '薪資', 500, '現金'],
    ['2026-12-06', '支出', '寵物', -60, '已刪除的帳戶'],
    ['2026-12-06', '支出', '午餐', -120, '玉山 Pi 卡'],
  ]);

  const summary = buildCategoryRows([record({ amount: 300 }), record({ amount: 100, categoryId: 'drink' })], categories);
  assert.deepEqual(summary[0], { 分類: '午餐', 金額: 300, 佔比: '75.0%' });
  assert.deepEqual(summary.at(-1), { 分類: '結餘', 金額: -400, 佔比: '' });
});

test('lastAmountForCategory 取最後記下的那筆，不看紀錄日期', () => {
  const records = [
    record({ categoryId: 'breakfast', amount: 60, date: '2026-12-10', timestamp: 1 }),
    record({ categoryId: 'breakfast', amount: 65, date: '2026-12-01', timestamp: 3 }),
    record({ categoryId: 'lunch', amount: 120, date: '2026-12-12', timestamp: 5 }),
  ];
  assert.equal(lastAmountForCategory(records, 'breakfast'), 65);
  assert.equal(lastAmountForCategory(records, 'lunch'), 120);
  assert.equal(lastAmountForCategory(records, 'dinner'), null);
});

test('suggestedAmount 預設金額優先，沒設定才用上一筆', () => {
  const records = [record({ categoryId: 'breakfast', amount: 65, timestamp: 2 })];
  assert.deepEqual(suggestedAmount('breakfast', { breakfast: 70 }, records), { amount: 70, source: 'default' });
  assert.deepEqual(suggestedAmount('breakfast', {}, records), { amount: 65, source: 'last' });
  // 預設存成 0 視同沒設定
  assert.deepEqual(suggestedAmount('breakfast', { breakfast: 0 }, records), { amount: 65, source: 'last' });
  assert.equal(suggestedAmount('dinner', {}, records), null);
});

test('validateDefaultAmount 空白可以、非整數或 0 不行', () => {
  assert.equal(validateDefaultAmount(''), null);
  assert.equal(validateDefaultAmount('120'), null);
  assert.ok(validateDefaultAmount('12.5'));
  assert.ok(validateDefaultAmount('0'));
  assert.ok(validateDefaultAmount('123456789'));
});

test('帳戶餘額：基準加收支，輸入目前餘額時反推基準', () => {
  const records = [
    record({ accountId: 'bank', amount: 300 }),
    record({ accountId: 'bank', kind: 'income', categoryId: 'salary', amount: 2000 }),
    record({ accountId: '', amount: 999 }),
  ];
  const today = new Date(2026, 11, 10);
  assert.equal(accountBalance(bank, [bank], records, [], today), 11700);

  const opening = openingBalanceFor(50000, bank, [bank], records, [], today);
  assert.equal(accountBalance({ ...bank, openingBalance: opening }, [bank], records, [], today), 50000);

  // 帳戶餘額驗證：允許負數，但要是整數
  const input = { name: '郵局', type: 'bank' as const, statementDay: null, dueDay: null, autopayAccountId: null, note: '' };
  assert.equal(validateExpenseAccount({ ...input, currentBalance: -500 }), null);
  assert.ok(validateExpenseAccount({ ...input, currentBalance: Number.NaN }));
});

test('自動扣繳：到了扣款日才從銀行扣，設定當天以前到期的帳單不回頭扣', () => {
  const autoCard: ExpenseAccount = { ...card, autopayAccountId: 'bank', autopaySince: '2026-11-25' };
  const records = [
    // 10/6～11/5 這期 11/20 到期，早於開始自動扣繳的日期，不扣
    record({ accountId: 'card', amount: 400, date: '2026-10-20' }),
    // 11/6～12/5 這期 12/20 到期
    record({ accountId: 'card', amount: 700, date: '2026-11-10' }),
    // 12/6 之後是本期，還沒結帳
    record({ accountId: 'card', amount: 250, date: '2026-12-08' }),
  ];

  // 扣款日前一天：還沒扣，卡片狀態也還沒繳
  const before = new Date(2026, 11, 19);
  assert.equal(autopaidAmount(autoCard, records, before), 0);
  assert.equal(accountBalance(bank, [bank, autoCard], records, [], before), 10000);
  const pending = creditCardStatus(autoCard, records, before);
  assert.ok(pending);
  assert.equal(pending.autopay, true);
  assert.equal(pending.previousPaid, false);
  // 自動扣繳的卡不跳「記得繳款」提醒
  assert.equal(needsPaymentReminder(pending), false);
  assert.equal(creditCardOutstanding(pending), 950);

  // 扣款日當天：銀行扣 700，帳單算已繳
  const due = new Date(2026, 11, 20);
  assert.equal(autopaidAmount(autoCard, records, due), 700);
  assert.equal(accountBalance(bank, [bank, autoCard], records, [], due), 9300);
  const settled = creditCardStatus(autoCard, records, due);
  assert.ok(settled);
  assert.equal(settled.previousPaid, true);
  assert.equal(creditCardOutstanding(settled), 250);

  // 沒設定自動扣繳的卡不影響銀行餘額
  assert.equal(accountBalance(bank, [bank, card], records, [], due), 10000);
});

test('股票庫存：市值、成本與損益，以及欄位驗證', () => {
  const holding = {
    id: 'tsmc',
    symbol: '2330',
    name: '台積電',
    shares: 30,
    avgCost: 580.5,
    price: 1050,
    priceUpdatedAt: '2026-12-18',
    note: '',
    createdAt: 0,
  };
  const valuation = valuateHolding(holding);
  assert.equal(valuation.value, 31500);
  assert.equal(valuation.cost, 17415);
  assert.equal(valuation.profit, 14085);

  const loss = valuateHolding({ ...holding, id: 'x', shares: 1000, avgCost: 50, price: 40 });
  const portfolio = summarizePortfolio([valuation, loss]);
  assert.equal(portfolio.value, 71500);
  assert.equal(portfolio.profit, 14085 - 10000);

  assert.equal(validateStockHolding(holding), null);
  assert.ok(validateStockHolding({ ...holding, shares: 1.5 }));
  assert.ok(validateStockHolding({ ...holding, price: 0 }));
  assert.ok(validateStockHolding({ ...holding, symbol: ' ' }));
});

test('每月分析：趨勢、分類比較、付款方式、最大筆與日均', () => {
  const records = [
    record({ amount: 100, categoryId: 'lunch', date: '2026-11-03' }),
    record({ amount: 500, categoryId: 'fun', date: '2026-11-04' }),
    record({ amount: 300, categoryId: 'lunch', date: '2026-12-01', accountId: 'card' }),
    record({ amount: 80, categoryId: 'drink', date: '2026-12-02' }),
    record({ kind: 'income', amount: 5000, categoryId: 'salary', date: '2026-12-05' }),
  ];

  const trend = monthlyTrend(records, '2026-12', 3);
  assert.deepEqual(trend.map((item) => item.monthKey), ['2026-10', '2026-11', '2026-12']);
  assert.deepEqual(trend.map((item) => item.expense), [0, 600, 380]);
  assert.equal(trend[2].income, 5000);

  const comparison = categoryComparison(recordsInMonth(records, '2026-12'), recordsInMonth(records, '2026-11'));
  const lunch = comparison.find((item) => item.category.id === 'lunch');
  const fun = comparison.find((item) => item.category.id === 'fun');
  assert.equal(comparison[0].category.id, 'lunch');
  assert.equal(lunch?.delta, 200);
  // 上個月有、這個月沒有的分類也要列出來
  assert.equal(fun?.amount, 0);
  assert.equal(fun?.delta, -500);

  const byAccount = spendingByAccount(recordsInMonth(records, '2026-12'));
  assert.equal(byAccount[0].accountId, 'card');
  assert.equal(byAccount[0].amount, 300);

  assert.equal(topExpenses(records, 1)[0].amount, 500);

  // 本月用已過天數算，過去月份用整月天數，未來月份沒有日均
  assert.equal(dailyAverage(380, '2026-12', new Date(2026, 11, 19)), 20);
  assert.equal(dailyAverage(600, '2026-11', new Date(2026, 11, 19)), 20);
  assert.equal(dailyAverage(0, '2027-01', new Date(2026, 11, 19)), null);

  assert.equal(formatMoney(-1200), '-$1,200');
});

test('帳戶轉帳：兩邊餘額一起變，現金也有餘額', () => {
  const transfers = [
    // 從銀行提款 3000 到現金
    { id: 't1', fromAccountId: 'bank', toAccountId: '', amount: 3000, date: '2026-12-02', note: '', timestamp: 1 },
    // 從銀行轉 5000 去買股票
    { id: 't2', fromAccountId: 'bank', toAccountId: 'stock', amount: 5000, date: '2026-12-10', note: '', timestamp: 2 },
  ];
  const records = [record({ accountId: '', amount: 120, date: '2026-12-03' })];
  const today = new Date(2026, 11, 19);

  assert.equal(transferFlow(transfers, 'bank'), -8000);
  assert.equal(transferFlow(transfers, 'stock'), 5000);
  assert.equal(accountBalance(bank, [bank], [], transfers, today), 2000);
  assert.equal(cashBalance(500, records, transfers), 3380);

  // 現金輸入目前金額時反推基準
  const opening = cashOpeningFor(1000, records, transfers);
  assert.equal(cashBalance(opening, records, transfers), 1000);

  assert.equal(endpointLabel('', [bank]), '現金');
  assert.equal(endpointLabel('stock', [bank]), '股票交割');
  assert.equal(endpointLabel('bank', [bank]), '台新 Richart');
  assert.equal(endpointLabel('gone', [bank]), '已刪除的帳戶');

  assert.deepEqual(transfersInMonth(transfers, '2026-12').map((item) => item.id), ['t2', 't1']);

  const base = { fromAccountId: 'bank', toAccountId: '', amount: 100, date: '2026-12-19', note: '' };
  assert.equal(validateTransfer(base), null);
  assert.ok(validateTransfer({ ...base, toAccountId: 'bank' }));
  assert.ok(validateTransfer({ ...base, amount: 0 }));
  assert.ok(validateTransfer({ ...base, amount: 10.5 }));
});

test('餘額走勢：每天只看當天以前的紀錄，自動扣繳在扣款日才往下掉', () => {
  const autoCard: ExpenseAccount = { ...card, autopayAccountId: 'bank', autopaySince: '2026-11-25' };
  const records = [record({ accountId: 'card', amount: 700, date: '2026-11-10' })];
  const transfers = [{ id: 't', fromAccountId: '', toAccountId: 'bank', amount: 500, date: '2026-12-18', note: '', timestamp: 0 }];
  const series = balanceSeries(
    (dayRecords, dayTransfers, day) => accountBalance(bank, [bank, autoCard], dayRecords, dayTransfers, day),
    records,
    transfers,
    new Date(2026, 11, 21),
    5,
  );
  assert.deepEqual(series.map((point) => point.date), ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21']);
  assert.deepEqual(series.map((point) => point.balance), [10000, 10500, 10500, 9800, 9800]);
});

test('外部轉帳：只動到自己那一邊的餘額，對方不用建帳戶', () => {
  const transfers = [
    { id: 't1', fromAccountId: externalId('公司'), toAccountId: 'bank', amount: 18000, date: '2026-12-05', note: '', timestamp: 1 },
    { id: 't2', fromAccountId: 'bank', toAccountId: externalId(' 房東 '), amount: 6000, date: '2026-12-06', note: '', timestamp: 2 },
    { id: 't3', fromAccountId: 'bank', toAccountId: '', amount: 1000, date: '2026-12-07', note: '', timestamp: 3 },
  ];
  assert.equal(accountBalance(bank, [bank], [], transfers, new Date(2026, 11, 19)), 21000);
  assert.deepEqual(transfers.map(transferDirection), ['in', 'out', 'own']);
  assert.equal(endpointLabel(transfers[1].toAccountId, [bank]), '房東');
  assert.deepEqual(transferTotals(transfers), {
    in: { amount: 18000, count: 1 },
    out: { amount: 6000, count: 1 },
    own: { amount: 1000, count: 1 },
  });

  // 同方向用過的排最前面，預設對象補在後面且不重複
  assert.deepEqual(externalNames(transfers, 'out'), ['房東', '公司', '爸媽']);
  assert.deepEqual(externalNames([], 'in'), ['公司', '爸媽']);

  const base = { fromAccountId: externalId('爸媽'), toAccountId: 'bank', amount: 100, date: '2026-12-19', note: '' };
  assert.equal(validateTransfer(base), null);
  assert.ok(validateTransfer({ ...base, fromAccountId: externalId(' ') }));
  assert.ok(validateTransfer({ ...base, toAccountId: externalId('公司') }));
});

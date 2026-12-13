import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_EXPENSE_SETTINGS, allCategories, findExpenseCategory, type ExpenseAccount, type ExpenseCategory, type ExpenseRecord, type ExpenseSettings } from '../src/data/expenses';
import {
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
  note: '',
  createdAt: 0,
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
  const input = { name: '卡', type: 'credit' as const, statementDay: 5, dueDay: 20, note: '' };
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

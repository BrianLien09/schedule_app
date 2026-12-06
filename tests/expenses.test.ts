import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExpenseAccount, ExpenseRecord } from '../src/data/expenses';
import {
  categoryBreakdown,
  creditCardStatus,
  dueDateAfter,
  groupRecordsByDate,
  needsPaymentReminder,
  recordsInMonth,
  summarizeRecords,
  validateExpenseAccount,
  validateExpenseRecord,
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

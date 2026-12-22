import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExpenseAccount, ExpenseRecord } from '../src/data/expenses';
import { creditCardStatus } from '../src/utils/expenses';
import {
  EMPTY_FILTER,
  compactAmount,
  filterRecords,
  projectBalance,
  spendingCalendar,
  sumSeries,
  upcomingPayments,
} from '../src/utils/ledger';

function record(date: string, amount: number, extra: Partial<ExpenseRecord> = {}): ExpenseRecord {
  return {
    id: `${date}-${amount}`,
    kind: 'expense',
    amount,
    categoryId: 'lunch',
    accountId: '',
    date,
    note: '',
    timestamp: 0,
    ...extra,
  };
}

function card(id: string, extra: Partial<ExpenseAccount> = {}): ExpenseAccount {
  return {
    id,
    name: id,
    type: 'credit',
    statementDay: 5,
    dueDay: 20,
    paidStatements: [],
    note: '',
    openingBalance: 0,
    autopayAccountId: 'bank',
    autopaySince: '2026-01-01',
    createdAt: 0,
    ...extra,
  } as ExpenseAccount;
}

test('月曆從週一排起，前後月份標成 outside', () => {
  const cells = spendingCalendar([], '2026-12');
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].date, '2026-11-30');
  assert.equal(cells[0].outside, true);
  assert.equal(cells.filter((cell) => !cell.outside).length, 31);
});

test('深淺依當月排名，一筆房租不會讓其他天都變最淡', () => {
  const cells = spendingCalendar([
    record('2026-12-01', 12000),
    record('2026-12-02', 100),
    record('2026-12-03', 200),
    record('2026-12-04', 300),
    record('2026-12-05', 500, { kind: 'income' }),
    record('2026-11-30', 999),
  ], '2026-12');
  const level = (date: string) => cells.find((cell) => cell.date === date)?.level;
  assert.deepEqual(
    ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-11-30'].map(level),
    [4, 1, 2, 3, 0, 0],
  );
});

test('月曆金額縮寫', () => {
  assert.equal(compactAmount(9999), '9,999');
  assert.equal(compactAmount(12345), '1.2萬');
  assert.equal(compactAmount(10000), '1萬');
});

test('篩選可以疊加，關鍵字比對文字與金額', () => {
  const records = [
    record('2026-12-01', 1200, { note: '聚餐' }),
    record('2026-12-01', 80, { categoryId: 'drink' }),
    record('2026-12-02', 90),
  ];
  const text = (item: ExpenseRecord) => item.note;
  assert.equal(filterRecords(records, EMPTY_FILTER, text).length, 3);
  assert.equal(filterRecords(records, { ...EMPTY_FILTER, date: '2026-12-01', categoryId: 'drink' }, text).length, 1);
  assert.equal(filterRecords(records, { ...EMPTY_FILTER, keyword: '聚餐' }, text).length, 1);
  assert.equal(filterRecords(records, { ...EMPTY_FILTER, keyword: '1,200' }, text).length, 1);
});

test('同一帳戶連扣兩張卡，第二張才顯示不足', () => {
  const today = new Date(2026, 11, 10);
  const cards = [card('a'), card('b', { dueDay: 22 })];
  const records = [
    record('2026-12-01', 600, { accountId: 'a' }),
    record('2026-12-01', 700, { accountId: 'b' }),
    record('2026-12-08', 50, { accountId: 'a' }),
  ];
  const entries = cards.flatMap((account) => {
    const status = creditCardStatus(account, records, today);
    return status ? [{ account, status }] : [];
  });
  const payments = upcomingPayments(entries, new Map([['bank', 1000]]), today);

  assert.deepEqual(payments.map((item) => [item.card.id, item.dueDate, item.daysUntil, item.shortage, item.accumulating]), [
    ['a', '2026-12-20', 10, 0, false],
    ['b', '2026-12-22', 12, 300, false],
    ['a', '2027-01-20', 41, 350, true],
  ]);

  const projected = projectBalance(1000, payments, today, 12);
  assert.equal(projected[9].balance, 1000);
  assert.equal(projected[10].balance, 400);
  assert.equal(projected[12].balance, -300);
});

test('總餘額把各帳戶同一天加起來', () => {
  const points = (values: number[]) => values.map((balance, index) => ({ date: `2026-12-0${index + 1}`, balance }));
  assert.deepEqual(sumSeries([points([1, 2]), points([10, 20])]).map((point) => point.balance), [11, 22]);
  assert.deepEqual(sumSeries([]), []);
});
